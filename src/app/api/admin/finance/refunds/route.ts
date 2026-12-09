import crypto from "crypto";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdminSession, FINANCIAL_ACTION_ROLES, FINANCIAL_VIEW_ROLES } from "@/lib/adminAuth";
import { createPaystackRefund, fetchPaystackRefund } from "@/lib/paystack/client";
import { getPaystackOperationalSettings } from "@/lib/paystack/settings";
import { nairaToKobo, toSafeJson, formatKoboAsNaira } from "@/lib/money";
import { notifyRefundUpdate } from "@/lib/notifications/mailer";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminSession(FINANCIAL_VIEW_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const refunds = await prisma.refundTransaction.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        order: { select: { orderNumber: true, customerName: true, customerEmail: true, paymentStatus: true } },
        paymentTransaction: { select: { reference: true, amountKobo: true, status: true } },
      },
    });
    return NextResponse.json(toSafeJson({ success: true, refunds }));
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAdminSession(FINANCIAL_ACTION_ROLES);
  if (!auth.ok) return auth.response;

  const ip = getClientIp(request);
  const rate = checkRateLimit("admin-refund", `${auth.user.userId}:${ip}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ success: false, error: "Too many refund requests." }, { status: 429 });
  }

  try {
    const body = await request.json();

    // Safe sync action for uncertain refund statuses without creating duplicates
    if (body.action === "SYNC_STATUS" && body.refundId) {
      const existing = await prisma.refundTransaction.findUnique({ where: { id: String(body.refundId) } });
      if (!existing || !existing.paystackRefundId) {
        return NextResponse.json({ success: false, error: "Paystack refund ID not available to sync." }, { status: 400 });
      }
      const syncRes = await fetchPaystackRefund(existing.paystackRefundId);
      const rawStatus = String(syncRes.payload?.data?.status || "").toLowerCase();
      const mapped =
        rawStatus === "processed"
          ? "PROCESSED"
          : rawStatus === "processing"
          ? "PROCESSING"
          : rawStatus === "failed"
          ? "FAILED"
          : rawStatus === "needs-attention"
          ? "NEEDS_ATTENTION"
          : "PENDING";

      const updated = await prisma.refundTransaction.update({
        where: { id: existing.id },
        data: { status: mapped, processedAt: mapped === "PROCESSED" ? new Date() : existing.processedAt },
      });
      return NextResponse.json(toSafeJson({ success: true, refund: updated }));
    }

    const ops = await getPaystackOperationalSettings();
    if (!ops.refundsEnabled) {
      return NextResponse.json({ success: false, error: "Refund initiation is disabled in Finance Settings." }, { status: 403 });
    }

    const {
      orderId,
      paymentTransactionId,
      refundType, // "FULL" | "PARTIAL"
      amountNaira,
      reason,
      customerNote,
      adminNote,
      confirmRefund,
      refundReference: clientRef,
    } = body;

    if (confirmRefund !== true) {
      return NextResponse.json({ success: false, error: "Administrator confirmation is required." }, { status: 400 });
    }

    const cleanReason = String(reason || "").trim();
    if (cleanReason.length < 5) {
      return NextResponse.json({ success: false, error: "Please provide a clear refund reason (min 5 chars)." }, { status: 400 });
    }

    const payment = await prisma.paymentTransaction.findUnique({
      where: { id: String(paymentTransactionId || "") },
      include: {
        order: true,
        refunds: true,
      },
    });

    if (!payment || payment.orderId !== orderId) {
      return NextResponse.json(
        { success: false, error: "Original Paystack transaction not found for this order." },
        { status: 404 }
      );
    }

    if (payment.gateway !== "PAYSTACK" || !["SUCCESSFUL", "PARTIALLY_REFUNDED"].includes(payment.status)) {
      return NextResponse.json(
        { success: false, error: "Only verified successful Paystack transactions can be refunded." },
        { status: 400 }
      );
    }

    // Duplicate-request guard by client refundReference
    if (clientRef) {
      const dup = await prisma.refundTransaction.findUnique({
        where: { refundReference: String(clientRef).trim() },
      });
      if (dup) {
        return NextResponse.json(toSafeJson({ success: true, duplicate: true, refund: dup }));
      }
    }

    // Compute remaining refundable amount in integer kobo
    const alreadyCommittedKobo = payment.refunds
      .filter((r: any) => ["PENDING", "PROCESSING", "PROCESSED", "NEEDS_ATTENTION"].includes(r.status))
      .reduce((acc: bigint, r: any) => acc + r.amountKobo, BigInt(0));

    const remainingKobo = payment.amountKobo - alreadyCommittedKobo;
    if (remainingKobo <= BigInt(0)) {
      return NextResponse.json(
        { success: false, error: "This transaction has no remaining refundable balance." },
        { status: 400 }
      );
    }

    const requestedKobo =
      refundType === "FULL"
        ? remainingKobo
        : nairaToKobo(Number(amountNaira));

    if (requestedKobo <= BigInt(0) || requestedKobo > remainingKobo) {
      return NextResponse.json(
        {
          success: false,
          error: `Refund amount exceeds remaining refundable balance (${formatKoboAsNaira(remainingKobo)}).`,
        },
        { status: 400 }
      );
    }

    const refundRef =
      typeof clientRef === "string" && clientRef.trim().length >= 8
        ? clientRef.trim()
        : `RF-${payment.order.orderNumber}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    const psRes = await createPaystackRefund({
      transactionReference: payment.reference,
      amountKobo: requestedKobo,
      customerNote: customerNote || cleanReason,
      merchantNote: adminNote || `${cleanReason} (by ${auth.user.email})`,
    });

    if (!psRes.ok || !psRes.payload?.data) {
      return NextResponse.json(
        { success: false, error: psRes.payload?.message || "Paystack rejected refund request." },
        { status: 400 }
      );
    }

    const psStatus = String(psRes.payload.data.status || "pending").toLowerCase();
    const mappedStatus =
      psStatus === "processed"
        ? "PROCESSED"
        : psStatus === "processing"
        ? "PROCESSING"
        : psStatus === "needs-attention"
        ? "NEEDS_ATTENTION"
        : psStatus === "failed"
        ? "FAILED"
        : "PENDING";

    const createdRefund = await prisma.$transaction(async (tx: any) => {
      const rf = await tx.refundTransaction.create({
        data: {
          orderId: payment.orderId,
          paymentTransactionId: payment.id,
          refundReference: refundRef,
          paystackRefundId: psRes.payload.data.id ? String(psRes.payload.data.id) : null,
          amountKobo: requestedKobo,
          currency: "NGN",
          status: mappedStatus,
          reason: cleanReason,
          customerNote: customerNote ? String(customerNote).trim() : null,
          adminNote: adminNote ? String(adminNote).trim() : null,
          initiatedByUserId: auth.user.userId,
          initiatedByEmail: auth.user.email,
          gatewayResponse: psRes.payload.message || psStatus,
          confirmedAt: new Date(),
          processedAt: mappedStatus === "PROCESSED" ? new Date() : null,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: auth.user.userId,
          action: "INITIATE_PAYSTACK_REFUND",
          entity: "RefundTransaction",
          entityId: rf.id,
          details: JSON.stringify({
            refundReference: rf.refundReference,
            orderNumber: payment.order.orderNumber,
            transactionReference: payment.reference,
            amountKobo: requestedKobo.toString(),
            status: mappedStatus,
            reason: cleanReason,
            adminEmail: auth.user.email,
          }),
        },
      });

      return rf;
    });

    await notifyRefundUpdate({
      orderId: payment.orderId,
      orderNumber: payment.order.orderNumber,
      customerName: payment.order.customerName,
      customerEmail: payment.order.customerEmail,
      amountFormatted: formatKoboAsNaira(requestedKobo),
      refundReference: createdRefund.refundReference,
      status: mappedStatus,
    });

    return NextResponse.json(toSafeJson({ success: true, refund: createdRefund }));
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || "Refund error." }, { status: 400 });
  }
}
