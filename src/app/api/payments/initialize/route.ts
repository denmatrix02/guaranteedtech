import crypto from "crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import prisma from "@/lib/prisma";
import { koboToNaira } from "@/lib/money";
import { getPaystackMode } from "@/lib/env";
import { initializePaystackTransaction } from "@/lib/paystack/client";
import { getPaystackOperationalSettings } from "@/lib/paystack/settings";
import { releaseExpiredInventoryReservations } from "@/lib/paystack/fulfillment";
import { verifyOrderAccessToken } from "@/lib/orderToken";
import { getAdminSession } from "@/lib/adminAuth";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

/**
 * Retries or initializes a Paystack transaction for an existing unpaid website order.
 * Validates order ownership (via order access token or admin session) and verifies
 * server-side kobo totals + live stock before issuing a new Paystack reference.
 */
export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit("pay-init", ip, 10, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many payment attempts. Please wait a moment." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    const body = await request.json();
    const orderNumber = String(body.orderNumber || "").trim();
    const providedToken = String(body.orderAccessToken || "").trim();
    const saveAuthorizationConsent = Boolean(body.saveAuthorizationConsent);

    if (!orderNumber) {
      return NextResponse.json({ success: false, error: "Order number is required." }, { status: 400 });
    }

    const ops = await getPaystackOperationalSettings();
    if (!ops.checkoutEnabled) {
      return NextResponse.json(
        { success: false, error: "Online Paystack checkout is currently paused." },
        { status: 503 }
      );
    }

    await releaseExpiredInventoryReservations();

    const order = await prisma.order.findUnique({
      where: { orderNumber },
      include: { items: true, payments: true },
    });

    if (!order) {
      return NextResponse.json({ success: false, error: "Order not found." }, { status: 404 });
    }

    // Enforce authorization (scoped order token cookie, request token, or admin session)
    const cookieStore = await cookies();
    const cookieToken = cookieStore.get(`gt_order_${order.orderNumber}`)?.value;
    const adminSession = await getAdminSession();
    const isAuthorized =
      Boolean(adminSession) ||
      verifyOrderAccessToken(providedToken, order.accessTokenHash) ||
      verifyOrderAccessToken(cookieToken, order.accessTokenHash);

    if (!isAuthorized) {
      return NextResponse.json(
        { success: false, error: "Unauthorized order payment initialization." },
        { status: 403 }
      );
    }

    if (order.paymentStatus === "SUCCESSFUL" || order.paymentStatus === "PAID") {
      return NextResponse.json(
        { success: false, error: "This order has already been paid." },
        { status: 409 }
      );
    }

    // Re-check stock availability
    const now = new Date();
    for (const item of order.items) {
      const prod = await prisma.product.findUnique({
        where: { id: item.productId },
        select: { stockQuantity: true, name: true, isPublished: true, isArchived: true },
      });
      if (!prod || !prod.isPublished || prod.isArchived) {
        return NextResponse.json(
          { success: false, error: `${item.productName} is no longer available.` },
          { status: 400 }
        );
      }
      const otherReserved = await prisma.inventoryReservation.aggregate({
        where: {
          productId: item.productId,
          orderId: { not: order.id },
          status: "ACTIVE",
          expiresAt: { gt: now },
        },
        _sum: { quantity: true },
      });
      const available = prod.stockQuantity - (otherReserved._sum.quantity || 0);
      if (available < item.quantity) {
        return NextResponse.json(
          { success: false, error: `Insufficient stock for ${prod.name} (${available} available).` },
          { status: 400 }
        );
      }
    }

    const totalAmountKobo = order.totalAmountKobo > BigInt(0)
      ? order.totalAmountKobo
      : BigInt(Math.round(order.totalAmount * 100));

    const paystackEnv = getPaystackMode();
    const txReference = `GTC-${order.orderNumber}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    const siteUrl = (
      process.env.NEXT_PUBLIC_SITE_URL ||
      process.env.NEXTAUTH_URL ||
      "https://www.guaranteedtech.org"
    ).replace(/\/+$/, "");

    const initRes = await initializePaystackTransaction({
      email: order.customerEmail,
      amountKobo: totalAmountKobo,
      reference: txReference,
      callbackUrl: `${siteUrl}/checkout/callback`,
      channels: ops.allowedChannels,
      metadata: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        deliveryMode: order.deliveryMode,
        environment: paystackEnv,
      },
    });

    if (!initRes.ok || !initRes.payload?.data?.authorization_url) {
      throw new Error(initRes.payload?.message || "Failed to initialize Paystack transaction.");
    }

    const reservationExpiresAt = new Date(now.getTime() + 15 * 60 * 1000);

    await prisma.$transaction(async (tx: any) => {
      await tx.inventoryReservation.updateMany({
        where: { orderId: order.id, status: { in: ["EXPIRED", "RELEASED"] } },
        data: { status: "ACTIVE", expiresAt: reservationExpiresAt, releasedAt: null },
      });

      await tx.order.update({
        where: { id: order.id },
        data: {
          paymentMethod: "PAYSTACK",
          paymentStatus: "PENDING",
          status: "PENDING_PAYMENT",
          stockReservationExpiresAt: reservationExpiresAt,
        },
      });

      await tx.paymentTransaction.create({
        data: {
          orderId: order.id,
          reference: txReference,
          gateway: "PAYSTACK",
          amount: koboToNaira(totalAmountKobo),
          amountKobo: totalAmountKobo,
          currency: "NGN",
          environment: paystackEnv,
          status: "PENDING",
          authorizationUrl: initRes.payload.data.authorization_url,
          accessCode: initRes.payload.data.access_code,
          gatewayMetadataJson: JSON.stringify({
            saveAuthorizationConsent: Boolean(ops.allowSavedCards && saveAuthorizationConsent),
            deliveryMode: order.deliveryMode,
          }),
        },
      });
    });

    return NextResponse.json({
      success: true,
      orderNumber: order.orderNumber,
      reference: txReference,
      authorizationUrl: initRes.payload.data.authorization_url,
      accessCode: initRes.payload.data.access_code,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to initialize payment." },
      { status: 400 }
    );
  }
}
