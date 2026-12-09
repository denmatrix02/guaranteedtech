import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import prisma from "@/lib/prisma";
import { verifyOrderAccessToken, maskAddress, maskEmail, maskPhone } from "@/lib/orderToken";
import { getAdminSession } from "@/lib/adminAuth";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit("track-order", ip, 25, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many tracking requests. Please wait a moment." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || searchParams.get("waybill") || searchParams.get("orderNumber") || "").trim();
    const token = (searchParams.get("token") || "").trim();

    if (!q) {
      return NextResponse.json({ success: false, error: "Query is required" }, { status: 400 });
    }

    const order = await prisma.order.findFirst({
      where: {
        OR: [
          { orderNumber: { equals: q, mode: "insensitive" } },
          { shipment: { trackingNumber: { equals: q, mode: "insensitive" } } },
        ],
      },
      include: {
        items: true,
        shipment: true,
        payments: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            reference: true,
            status: true,
            channel: true,
            paidAt: true,
            currency: true,
          },
        },
      },
    });

    if (!order) {
      return NextResponse.json(
        { success: false, error: "No matching order found for this reference." },
        { status: 404 }
      );
    }

    const cookieStore = await cookies();
    const cookieToken = cookieStore.get(`gt_order_${order.orderNumber}`)?.value;
    const adminSession = await getAdminSession();
    const hasFullAccess =
      Boolean(adminSession) ||
      verifyOrderAccessToken(token, order.accessTokenHash) ||
      verifyOrderAccessToken(cookieToken, order.accessTokenHash);

    // Prevent IDOR PII leakage on public order lookups without a verified token
    const safeOrder = {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      paymentStatus: order.paymentStatus,
      paymentMethod: order.paymentMethod,
      deliveryMode: order.deliveryMode,
      subtotal: order.subtotal,
      deliveryFee: order.deliveryFee,
      totalAmount: order.totalAmount,
      currency: order.currency,
      deliveryState: order.deliveryState,
      deliveryCity: order.deliveryCity,
      customerName: hasFullAccess ? order.customerName : order.customerName.split(" ")[0],
      customerEmail: hasFullAccess ? order.customerEmail : maskEmail(order.customerEmail),
      customerPhone: hasFullAccess ? order.customerPhone : maskPhone(order.customerPhone),
      deliveryAddress: hasFullAccess ? order.deliveryAddress : maskAddress(order.deliveryAddress),
      createdAt: order.createdAt,
      items: order.items.map((it: any) => ({
        id: it.id,
        productName: it.productName,
        variantName: it.variantName,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        totalPrice: it.totalPrice,
      })),
      shipment: order.shipment,
      latestPayment: order.payments[0] || null,
      piiProtected: !hasFullAccess,
    };

    return NextResponse.json({ success: true, order: safeOrder });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
