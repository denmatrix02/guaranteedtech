import crypto from "crypto";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdminSession, ORDER_ADMIN_ROLES } from "@/lib/adminAuth";
import { nairaToKobo, koboToNaira, toSafeJson } from "@/lib/money";

export async function GET() {
  const auth = await requireAdminSession(ORDER_ADMIN_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const orders = await prisma.order.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        items: true,
        shipment: true,
        payments: { orderBy: { createdAt: "desc" } },
      },
    });
    return NextResponse.json(toSafeJson({ success: true, orders }));
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const auth = await requireAdminSession(ORDER_ADMIN_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const { action, orderId, newStatus, newPaymentStatus } = body;

    if (action === "UPDATE_STATUS") {
      const existingOrder = await prisma.order.findUnique({
        where: { id: orderId },
        include: { payments: true, shipment: true },
      });

      if (!existingOrder) {
        return NextResponse.json({ success: false, error: "Order not found." }, { status: 404 });
      }

      // Never allow manually manufacturing a Paystack-paid state
      if (
        existingOrder.paymentMethod === "PAYSTACK" &&
        newPaymentStatus &&
        ["PAID", "SUCCESSFUL"].includes(newPaymentStatus) &&
        !existingOrder.payments.some((p: any) => p.status === "SUCCESSFUL")
      ) {
        return NextResponse.json(
          {
            success: false,
            error: "Cannot manually mark a Paystack order as paid without verified gateway settlement.",
          },
          { status: 403 }
        );
      }

      const updated = await prisma.$transaction(async (tx: any) => {
        const ord = await tx.order.update({
          where: { id: orderId },
          data: {
            status: newStatus || existingOrder.status,
            ...(newPaymentStatus ? { paymentStatus: newPaymentStatus } : {}),
          },
        });

        await tx.auditLog.create({
          data: {
            userId: auth.user.userId,
            action: "ADMIN_UPDATE_ORDER_STATUS",
            entity: "Order",
            entityId: ord.id,
            details: JSON.stringify({
              orderNumber: ord.orderNumber,
              prevStatus: existingOrder.status,
              newStatus: ord.status,
              prevPaymentStatus: existingOrder.paymentStatus,
              newPaymentStatus: ord.paymentStatus,
              adminEmail: auth.user.email,
            }),
          },
        });

        return ord;
      });

      return NextResponse.json(toSafeJson({ success: true, order: updated }));
    }

    if (action === "CREATE_WHATSAPP_ORDER") {
      const {
        customerName,
        customerPhone,
        customerEmail,
        deliveryState,
        deliveryCity,
        deliveryAddress,
        items,
        paymentMethod,
        internalNotes,
      } = body;

      let subtotalKobo = BigInt(0);
      const orderItems: any[] = [];

      for (const it of items) {
        const qty = Number(it.quantity);
        if (!Number.isInteger(qty) || qty < 1) continue;
        const prod = await prisma.product.findUnique({ where: { id: it.productId } });
        if (prod) {
          const unitKobo = nairaToKobo(prod.basePrice);
          const itemTotalKobo = unitKobo * BigInt(qty);
          subtotalKobo += itemTotalKobo;
          orderItems.push({
            productId: prod.id,
            productName: prod.name,
            unitPrice: prod.basePrice,
            quantity: qty,
            totalPrice: koboToNaira(itemTotalKobo),
            unitPriceKobo: unitKobo,
            totalPriceKobo: itemTotalKobo,
          });
        }
      }

      if (orderItems.length === 0) {
        return NextResponse.json({ success: false, error: "At least one valid product is required." }, { status: 400 });
      }

      const deliveryFeeKobo = subtotalKobo >= nairaToKobo(1000000) ? BigInt(0) : nairaToKobo(5000);
      const totalAmountKobo = subtotalKobo + deliveryFeeKobo;
      const orderNumber = `GT-WA-${new Date().getFullYear()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

      const order = await prisma.order.create({
        data: {
          orderNumber,
          customerName,
          customerPhone,
          customerEmail: customerEmail || `${String(customerPhone).replace(/\D/g, "")}@whatsapp.customer`,
          deliveryState,
          deliveryCity,
          deliveryAddress,
          deliveryMode: "GIG_PICKUP",
          channel: "WHATSAPP", // Explicitly separated manual WhatsApp workflow
          status: "PROCESSING",
          paymentStatus: "COD_PENDING",
          paymentMethod: paymentMethod || "CASH_ON_DELIVERY",
          currency: "NGN",
          subtotal: koboToNaira(subtotalKobo),
          deliveryFee: koboToNaira(deliveryFeeKobo),
          totalAmount: koboToNaira(totalAmountKobo),
          subtotalKobo,
          deliveryFeeKobo,
          totalAmountKobo,
          internalNotes: internalNotes || "Direct WhatsApp manual order logged by store staff.",
          items: { create: orderItems },
          shipment: {
            create: {
              carrier: "GIG_LOGISTICS",
              trackingNumber: `GIG-WA-${Math.floor(10000000 + Math.random() * 90000000)}`,
              status: "BOOKED",
              statusDescription: "Shipment registered via GIG manual WhatsApp dispatch intake",
              codAmount: koboToNaira(totalAmountKobo),
            },
          },
        },
      });

      return NextResponse.json(toSafeJson({ success: true, order }));
    }

    return NextResponse.json({ success: false, error: "Invalid order action" }, { status: 400 });
  } catch (err: any) {
    console.error("Order update error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
