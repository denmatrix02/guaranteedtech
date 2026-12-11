import crypto from "crypto";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { nairaToKobo, koboToNaira, formatKoboAsNaira } from "@/lib/money";
import { getPaystackMode } from "@/lib/env";
import { initializePaystackTransaction } from "@/lib/paystack/client";
import { releaseExpiredInventoryReservations } from "@/lib/paystack/fulfillment";
import { getDeliveryPricingRules, getPaystackOperationalSettings } from "@/lib/paystack/settings";
import { notifyCodOrderConfirmed } from "@/lib/notifications/mailer";
import { createOrderAccessToken } from "@/lib/orderToken";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

const RESERVATION_TTL_MS = 15 * 60 * 1000; // 15 minutes stock hold during payment

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit("checkout", ip, 12, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many checkout requests. Please wait a moment and try again." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    const body = await request.json();
    const {
      customerName,
      customerEmail,
      customerPhone,
      deliveryState,
      deliveryCity,
      deliveryAddress,
      deliveryInstructions,
      deliveryType,
      paymentMethod,
      items,
      idempotencyKey,
      saveAuthorizationConsent,
    } = body;

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ success: false, error: "Your cart is empty." }, { status: 400 });
    }

    const cleanName = String(customerName || "").trim();
    const cleanEmail = String(customerEmail || "").trim().toLowerCase();
    const cleanPhone = String(customerPhone || "").trim();
    const cleanState = String(deliveryState || "").trim();
    const cleanCity = String(deliveryCity || "").trim();
    const cleanAddress = String(deliveryAddress || "").trim();

    if (!cleanName || !cleanPhone || !cleanEmail || !cleanState || !cleanCity || !cleanAddress) {
      return NextResponse.json(
        { success: false, error: "Please provide all required contact and delivery details." },
        { status: 400 }
      );
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json({ success: false, error: "Please provide a valid email address." }, { status: 400 });
    }

    // Duplicate-submission protection via idempotency key
    const cleanIdempotencyKey =
      typeof idempotencyKey === "string" && idempotencyKey.trim().length >= 8
        ? idempotencyKey.trim()
        : null;

    if (cleanIdempotencyKey) {
      const existingTx = await prisma.paymentTransaction.findUnique({
        where: { idempotencyKey: cleanIdempotencyKey },
        include: { order: true },
      });
      if (existingTx?.order) {
        return NextResponse.json({
          success: true,
          reused: true,
          orderId: existingTx.order.id,
          orderNumber: existingTx.order.orderNumber,
          totalAmount: existingTx.order.totalAmount,
          totalAmountKobo: Number(existingTx.order.totalAmountKobo),
          paymentMethod: existingTx.order.paymentMethod,
          deliveryMode: existingTx.order.deliveryMode,
          reference: existingTx.reference,
          authorizationUrl: existingTx.authorizationUrl,
          accessCode: existingTx.accessCode,
        });
      }
    }

    // Release expired reservations before validating available stock
    await releaseExpiredInventoryReservations();

    // Determine authoritative delivery & payment rules
    const chosenDeliveryMode =
      deliveryType === "DOORSTEP_DELIVERY" ? "DOORSTEP_DELIVERY" : "GIG_PICKUP";

    // Rule: Home Delivery MUST use upfront Paystack online payment.
    // GIG Pickup defaults to Pay on Collection (CASH_ON_DELIVERY), or optional PAYSTACK if explicitly requested.
    const chosenPaymentMethod =
      chosenDeliveryMode === "DOORSTEP_DELIVERY"
        ? "PAYSTACK"
        : paymentMethod === "PAYSTACK"
        ? "PAYSTACK"
        : "CASH_ON_DELIVERY";

    const ops = await getPaystackOperationalSettings();
    if (chosenPaymentMethod === "PAYSTACK" && !ops.checkoutEnabled) {
      return NextResponse.json(
        {
          success: false,
          error: "Online Paystack checkout is currently disabled. Please choose GIG Pickup Pay on Collection or contact support.",
        },
        { status: 503 }
      );
    }

    // 1. Server-side item validation & authoritative DB pricing in integer kobo
    let computedSubtotalKobo = BigInt(0);
    const verifiedOrderItems: {
      productId: string;
      variantId: string | null;
      productName: string;
      variantName: string | null;
      unitPrice: number;
      quantity: number;
      totalPrice: number;
      unitPriceKobo: bigint;
      totalPriceKobo: bigint;
    }[] = [];

    // Aggregate quantities per productId to validate combined stock accurately
    const productQtyTotals = new Map<string, number>();

    for (const rawItem of items) {
      const qty = Number(rawItem?.quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
        return NextResponse.json(
          { success: false, error: "Invalid product quantity. Quantities must be between 1 and 50." },
          { status: 400 }
        );
      }

      const productId = String(rawItem?.productId || "").trim();
      if (!productId) {
        return NextResponse.json({ success: false, error: "Invalid product item in cart." }, { status: 400 });
      }

      const dbProduct = await prisma.product.findUnique({
        where: { id: productId },
        include: { variants: true },
      });

      if (!dbProduct || !dbProduct.isPublished || dbProduct.isArchived) {
        return NextResponse.json(
          { success: false, error: "One or more selected products are no longer available." },
          { status: 400 }
        );
      }

      const prevTotal = productQtyTotals.get(dbProduct.id) || 0;
      const combinedQty = prevTotal + qty;
      productQtyTotals.set(dbProduct.id, combinedQty);

      // Subtract active non-expired stock reservations from available inventory
      const activeReservedAgg = await prisma.inventoryReservation.aggregate({
        where: {
          productId: dbProduct.id,
          status: "ACTIVE",
          expiresAt: { gt: new Date() },
        },
        _sum: { quantity: true },
      });
      const activeReserved = activeReservedAgg._sum.quantity || 0;
      const availableToSell = Math.max(0, dbProduct.stockQuantity - activeReserved);

      if (availableToSell < combinedQty) {
        return NextResponse.json(
          {
            success: false,
            error: `Insufficient available stock for ${dbProduct.name}. Available right now: ${availableToSell}.`,
          },
          { status: 400 }
        );
      }

      let unitPriceNaira = dbProduct.basePrice;
      let variantName: string | null = null;
      let validVariantId: string | null = null;

      if (rawItem.variantId) {
        const variant = dbProduct.variants.find((v: any) => v.id === rawItem.variantId);
        if (!variant) {
          return NextResponse.json(
            { success: false, error: `Selected configuration is invalid for ${dbProduct.name}.` },
            { status: 400 }
          );
        }
        if (variant.stockQuantity > 0 && variant.stockQuantity < qty) {
          return NextResponse.json(
            {
              success: false,
              error: `Insufficient stock for ${dbProduct.name} (${variant.name}).`,
            },
            { status: 400 }
          );
        }
        unitPriceNaira += variant.priceAdjustment;
        variantName = variant.name;
        validVariantId = variant.id;
      }

      if (unitPriceNaira <= 0) {
        return NextResponse.json(
          { success: false, error: `Product "${dbProduct.name}" does not have a valid checkout price.` },
          { status: 400 }
        );
      }

      const unitPriceKobo = nairaToKobo(unitPriceNaira);
      const totalPriceKobo = unitPriceKobo * BigInt(qty);
      computedSubtotalKobo += totalPriceKobo;

      verifiedOrderItems.push({
        productId: dbProduct.id,
        variantId: validVariantId,
        productName: dbProduct.name,
        variantName,
        unitPrice: koboToNaira(unitPriceKobo),
        quantity: qty,
        totalPrice: koboToNaira(totalPriceKobo),
        unitPriceKobo,
        totalPriceKobo,
      });
    }

    // 2. Server-side delivery fee calculation from BusinessSetting
    const deliveryRules = await getDeliveryPricingRules();
    const deliveryFeeKobo =
      computedSubtotalKobo >= deliveryRules.freeDeliveryThresholdKobo
        ? BigInt(0)
        : deliveryRules.deliveryFeeKobo;
    const discountTotalKobo = BigInt(0);
    const totalAmountKobo = computedSubtotalKobo + deliveryFeeKobo - discountTotalKobo;

    const orderNumber = `GT-${new Date().getFullYear()}-${crypto
      .randomBytes(3)
      .toString("hex")
      .toUpperCase()}`;
    const { rawToken, tokenHash } = createOrderAccessToken(orderNumber);

    const deliveryPrefix =
      chosenDeliveryMode === "GIG_PICKUP"
        ? chosenPaymentMethod === "PAYSTACK"
          ? "[GIG Station Pickup: Paystack Upfront]"
          : "[GIG Station: Pay on Collection]"
        : "[Home Delivery: Paystack Upfront Required]";

    const now = new Date();
    const reservationExpiresAt = new Date(now.getTime() + RESERVATION_TTL_MS);

    // 3A. GIG Pickup Pay on Collection (COD) flow — atomic stock check & manifest booking
    if (chosenPaymentMethod === "CASH_ON_DELIVERY") {
      const order = await prisma.$transaction(async (tx: any) => {
        for (const [prodId, qtyNeeded] of productQtyTotals.entries()) {
          const dec = await tx.product.updateMany({
            where: { id: prodId, stockQuantity: { gte: qtyNeeded } },
            data: {
              stockQuantity: { decrement: qtyNeeded },
              salesCount: { increment: qtyNeeded },
            },
          });
          if (dec.count === 0) {
            throw new Error("Stock changed while completing your order. Please review your cart.");
          }
        }

        const created = await tx.order.create({
          data: {
            orderNumber,
            customerName: cleanName,
            customerEmail: cleanEmail,
            customerPhone: cleanPhone,
            deliveryState: cleanState,
            deliveryCity: cleanCity,
            deliveryAddress: cleanAddress,
            deliveryInstructions: `${deliveryPrefix} ${deliveryInstructions || ""}`.trim(),
            deliveryMode: chosenDeliveryMode,
            channel: "WEBSITE",
            status: "PROCESSING",
            paymentStatus: "COD_PENDING",
            paymentMethod: "CASH_ON_DELIVERY",
            currency: "NGN",
            subtotal: koboToNaira(computedSubtotalKobo),
            deliveryFee: koboToNaira(deliveryFeeKobo),
            discountTotal: 0,
            totalAmount: koboToNaira(totalAmountKobo),
            subtotalKobo: computedSubtotalKobo,
            deliveryFeeKobo,
            discountTotalKobo,
            totalAmountKobo,
            accessTokenHash: tokenHash,
            inventoryCommittedAt: now,
            items: { create: verifiedOrderItems },
            shipment: {
              create: {
                carrier: "GIG_LOGISTICS",
                trackingNumber: `GIG-GT-${Math.floor(10000000 + Math.random() * 90000000)}`,
                status: "BOOKED",
                statusDescription: "GIG Station pickup manifest created - pay on collection",
                codAmount: koboToNaira(totalAmountKobo),
              },
            },
          },
        });

        await tx.auditLog.create({
          data: {
            action: "CREATE_COD_ORDER",
            entity: "Order",
            entityId: created.id,
            details: JSON.stringify({
              orderNumber: created.orderNumber,
              totalAmountKobo: totalAmountKobo.toString(),
              deliveryMode: chosenDeliveryMode,
            }),
          },
        });

        return created;
      }, { maxWait: 10000, timeout: 25000 });

      if (ops.notifyCustomerEmails || ops.notifyAdminEmails) {
        try {
          await notifyCodOrderConfirmed({
            orderId: order.id,
            orderNumber: order.orderNumber,
            customerName: cleanName,
            customerEmail: cleanEmail,
            amountFormatted: formatKoboAsNaira(totalAmountKobo),
            deliveryState: cleanState,
            deliveryCity: cleanCity,
          });
        } catch {
          // Never block checkout response if email dispatch fails
        }
      }

      const response = NextResponse.json({
        success: true,
        orderId: order.id,
        orderNumber: order.orderNumber,
        totalAmount: order.totalAmount,
        totalAmountKobo: Number(order.totalAmountKobo),
        paymentMethod: order.paymentMethod,
        deliveryMode: order.deliveryMode,
        orderAccessToken: rawToken,
      });

      response.cookies.set(`gt_order_${order.orderNumber}`, rawToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 30,
        path: "/",
      });

      return response;
    }

    // 3B. Paystack Online Payment flow — create PENDING_PAYMENT order + atomic stock reservation
    const paystackEnv = getPaystackMode();
    const txReference = `GTC-${orderNumber}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

    const pendingOrder = await prisma.$transaction(async (tx: any) => {
      // Re-verify live available stock inside transaction to avoid race condition overselling
      for (const [prodId, qtyNeeded] of productQtyTotals.entries()) {
        const prod = await tx.product.findUnique({
          where: { id: prodId },
          select: { stockQuantity: true, name: true },
        });
        const reservedAgg = await tx.inventoryReservation.aggregate({
          where: {
            productId: prodId,
            status: "ACTIVE",
            expiresAt: { gt: now },
          },
          _sum: { quantity: true },
        });
        const available = (prod?.stockQuantity || 0) - (reservedAgg._sum.quantity || 0);
        if (available < qtyNeeded) {
          throw new Error(`Insufficient stock for "${prod?.name || "item"}" (${available} left).`);
        }
      }

      const created = await tx.order.create({
        data: {
          orderNumber,
          customerName: cleanName,
          customerEmail: cleanEmail,
          customerPhone: cleanPhone,
          deliveryState: cleanState,
          deliveryCity: cleanCity,
          deliveryAddress: cleanAddress,
          deliveryInstructions: `${deliveryPrefix} ${deliveryInstructions || ""}`.trim(),
          deliveryMode: chosenDeliveryMode,
          channel: "WEBSITE",
          status: "PENDING_PAYMENT",
          paymentStatus: "PENDING",
          paymentMethod: "PAYSTACK",
          currency: "NGN",
          subtotal: koboToNaira(computedSubtotalKobo),
          deliveryFee: koboToNaira(deliveryFeeKobo),
          discountTotal: 0,
          totalAmount: koboToNaira(totalAmountKobo),
          subtotalKobo: computedSubtotalKobo,
          deliveryFeeKobo,
          discountTotalKobo,
          totalAmountKobo,
          accessTokenHash: tokenHash,
          stockReservationExpiresAt: reservationExpiresAt,
          items: { create: verifiedOrderItems },
        },
      });

      await tx.inventoryReservation.createMany({
        data: verifiedOrderItems.map((it) => ({
          orderId: created.id,
          productId: it.productId,
          variantId: it.variantId,
          quantity: it.quantity,
          status: "ACTIVE",
          expiresAt: reservationExpiresAt,
        })),
      });

      return created;
    }, { maxWait: 10000, timeout: 25000 });

    const siteUrl = (
      process.env.NEXT_PUBLIC_SITE_URL ||
      process.env.NEXTAUTH_URL ||
      "https://www.guaranteedtech.org"
    ).replace(/\/+$/, "");

    const callbackUrl = `${siteUrl}/checkout/callback`;
    const allowConsent = Boolean(ops.allowSavedCards && saveAuthorizationConsent);

    try {
      const initRes = await initializePaystackTransaction({
        email: cleanEmail,
        amountKobo: totalAmountKobo,
        reference: txReference,
        callbackUrl,
        channels: ops.allowedChannels,
        metadata: {
          orderId: pendingOrder.id,
          orderNumber: pendingOrder.orderNumber,
          deliveryMode: chosenDeliveryMode,
          environment: paystackEnv,
        },
      });

      if (!initRes.ok || !initRes.payload?.data?.authorization_url) {
        throw new Error(initRes.payload?.message || "Paystack failed to initialize checkout session.");
      }

      const paymentRecord = await prisma.paymentTransaction.create({
        data: {
          orderId: pendingOrder.id,
          reference: txReference,
          gateway: "PAYSTACK",
          amount: koboToNaira(totalAmountKobo),
          amountKobo: totalAmountKobo,
          currency: "NGN",
          environment: paystackEnv,
          status: "PENDING",
          authorizationUrl: initRes.payload.data.authorization_url,
          accessCode: initRes.payload.data.access_code,
          idempotencyKey: cleanIdempotencyKey || undefined,
          gatewayMetadataJson: JSON.stringify({
            saveAuthorizationConsent: allowConsent,
            deliveryMode: chosenDeliveryMode,
          }),
        },
      });

      const response = NextResponse.json({
        success: true,
        orderId: pendingOrder.id,
        orderNumber: pendingOrder.orderNumber,
        totalAmount: pendingOrder.totalAmount,
        totalAmountKobo: Number(pendingOrder.totalAmountKobo),
        paymentMethod: "PAYSTACK",
        deliveryMode: pendingOrder.deliveryMode,
        reference: paymentRecord.reference,
        authorizationUrl: paymentRecord.authorizationUrl,
        accessCode: paymentRecord.accessCode,
        orderAccessToken: rawToken,
      });

      response.cookies.set(`gt_order_${pendingOrder.orderNumber}`, rawToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 30,
        path: "/",
      });

      return response;
    } catch (gatewayErr: any) {
      // Gateway initialization failed — release stock reservation cleanly so stock is never trapped
      await prisma.$transaction([
        prisma.inventoryReservation.updateMany({
          where: { orderId: pendingOrder.id, status: "ACTIVE" },
          data: { status: "RELEASED", releasedAt: new Date() },
        }),
        prisma.order.update({
          where: { id: pendingOrder.id },
          data: {
            paymentStatus: "FAILED",
            inventoryReleasedAt: new Date(),
            internalNotes: `Paystack initialize failed: ${gatewayErr.message}`,
          },
        }),
      ]);

      return NextResponse.json(
        {
          success: false,
          error: gatewayErr.message || "Unable to start Paystack payment. Please try again.",
          orderNumber: pendingOrder.orderNumber,
        },
        { status: 502 }
      );
    }
  } catch (err: any) {
    console.error("Checkout submission error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Unable to process checkout." },
      { status: 400 }
    );
  }
}
