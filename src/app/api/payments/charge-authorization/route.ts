import crypto from "crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import prisma from "@/lib/prisma";
import { koboToNaira } from "@/lib/money";
import { getPaystackMode } from "@/lib/env";
import { chargePaystackAuthorization } from "@/lib/paystack/client";
import { getPaystackOperationalSettings } from "@/lib/paystack/settings";
import { verifyAndFulfillPaystackPayment } from "@/lib/paystack/fulfillment";
import { verifyOrderAccessToken } from "@/lib/orderToken";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

/**
 * Optional, separately controlled Charge Authorization endpoint (Phase 3.D).
 * Disabled unless `paystack_operations.allowSavedCards === true`.
 * Only charges a stored authorization when explicitly consented, not revoked,
 * email-matched, and tied to a legitimate unpaid order.
 */
export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit("charge-auth", ip, 5, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many authorization charge attempts." },
        { status: 429 }
      );
    }

    const ops = await getPaystackOperationalSettings();
    if (!ops.checkoutEnabled || !ops.allowSavedCards) {
      return NextResponse.json(
        { success: false, error: "Saved-card authorization charging is currently disabled." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const orderNumber = String(body.orderNumber || "").trim();
    const authorizationId = String(body.authorizationId || "").trim();
    const providedToken = String(body.orderAccessToken || "").trim();

    if (!orderNumber || !authorizationId) {
      return NextResponse.json(
        { success: false, error: "orderNumber and authorizationId are required." },
        { status: 400 }
      );
    }

    const order = await prisma.order.findUnique({ where: { orderNumber } });
    if (!order) {
      return NextResponse.json({ success: false, error: "Order not found." }, { status: 404 });
    }

    const cookieStore = await cookies();
    const cookieToken = cookieStore.get(`gt_order_${order.orderNumber}`)?.value;
    if (
      !verifyOrderAccessToken(providedToken, order.accessTokenHash) &&
      !verifyOrderAccessToken(cookieToken, order.accessTokenHash)
    ) {
      return NextResponse.json({ success: false, error: "Unauthorized order access." }, { status: 403 });
    }

    if (order.paymentStatus === "SUCCESSFUL" || order.paymentStatus === "PAID") {
      return NextResponse.json({ success: false, error: "Order is already paid." }, { status: 409 });
    }

    const savedAuth = await prisma.paymentAuthorization.findUnique({
      where: { id: authorizationId },
    });

    if (
      !savedAuth ||
      savedAuth.revokedAt ||
      !savedAuth.reusable ||
      savedAuth.customerEmail.toLowerCase() !== order.customerEmail.toLowerCase()
    ) {
      return NextResponse.json(
        { success: false, error: "Saved payment authorization is invalid, revoked, or does not match order email." },
        { status: 403 }
      );
    }

    const paystackEnv = getPaystackMode();
    if (savedAuth.environment !== paystackEnv) {
      return NextResponse.json(
        { success: false, error: "Authorization belongs to a different Paystack environment." },
        { status: 403 }
      );
    }

    const amountKobo =
      order.totalAmountKobo > BigInt(0) ? order.totalAmountKobo : BigInt(Math.round(order.totalAmount * 100));
    const txReference = `GTC-AUTH-${order.orderNumber}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    await prisma.paymentTransaction.create({
      data: {
        orderId: order.id,
        reference: txReference,
        gateway: "PAYSTACK",
        amount: koboToNaira(amountKobo),
        amountKobo,
        currency: "NGN",
        environment: paystackEnv,
        status: "PROCESSING",
        channel: "card",
      },
    });

    const chargeRes = await chargePaystackAuthorization({
      email: order.customerEmail,
      amountKobo,
      authorizationCode: savedAuth.authorizationCode,
      reference: txReference,
      metadata: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        chargeType: "reusable_authorization",
      },
    });

    if (!chargeRes.ok) {
      return NextResponse.json(
        { success: false, error: chargeRes.payload?.message || "Card authorization charge failed." },
        { status: 400 }
      );
    }

    // Verify with Paystack before fulfilling
    const verified = await verifyAndFulfillPaystackPayment({
      reference: txReference,
      source: "CALLBACK",
    });

    return NextResponse.json(verified);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Authorization charge failed." },
      { status: 400 }
    );
  }
}
