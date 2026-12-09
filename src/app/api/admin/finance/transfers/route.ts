import crypto from "crypto";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
  requireAdminSession,
  FINANCIAL_ACTION_ROLES,
  verifyOperatorReauth,
} from "@/lib/adminAuth";
import { getPaystackMode } from "@/lib/env";
import { getPaystackOperationalSettings } from "@/lib/paystack/settings";
import { initiatePaystackTransfer, fetchPaystackTransfer } from "@/lib/paystack/client";
import { nairaToKobo, toSafeJson, formatKoboAsNaira } from "@/lib/money";
import { notifyAdminAlert } from "@/lib/notifications/mailer";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminSession(FINANCIAL_ACTION_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const transfers = await prisma.payoutTransfer.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        recipient: {
          select: {
            bankName: true,
            accountNumberLast4: true,
            accountName: true,
            recipientCode: true,
          },
        },
      },
    });

    return NextResponse.json(toSafeJson({ success: true, transfers }));
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAdminSession(FINANCIAL_ACTION_ROLES);
  if (!auth.ok) return auth.response;

  const ip = getClientIp(request);
  const rate = checkRateLimit("admin-transfer", `${auth.user.userId}:${ip}`, 6, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ success: false, error: "Too many transfer attempts." }, { status: 429 });
  }

  try {
    const body = await request.json();

    // Safe status synchronization without blind retries
    if (body.action === "SYNC_STATUS" && body.transferId) {
      const tr = await prisma.payoutTransfer.findUnique({ where: { id: String(body.transferId) } });
      if (!tr) {
        return NextResponse.json({ success: false, error: "Transfer not found." }, { status: 404 });
      }
      const res = await fetchPaystackTransfer(tr.paystackTransferCode || tr.transferReference);
      if (!res.ok || !res.payload?.data) {
        return NextResponse.json({ success: false, error: "Unable to fetch transfer status from Paystack." }, { status: 400 });
      }
      const rawStatus = String(res.payload.data.status || "").toLowerCase();
      const mapped =
        rawStatus === "success"
          ? "SUCCESS"
          : rawStatus === "failed"
          ? "FAILED"
          : rawStatus === "reversed"
          ? "REVERSED"
          : "PENDING";

      const updated = await prisma.payoutTransfer.update({
        where: { id: tr.id },
        data: {
          status: mapped,
          completedAt: mapped === "SUCCESS" ? new Date() : tr.completedAt,
          feeKobo: res.payload.data.fee_charged ? BigInt(res.payload.data.fee_charged) : tr.feeKobo,
        },
      });
      return NextResponse.json(toSafeJson({ success: true, transfer: updated }));
    }

    const ops = await getPaystackOperationalSettings();
    if (!ops.transfersEnabled) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Outgoing transfers are disabled for safety. Enable only after explicit merchant review and Paystack transfer verification.",
        },
        { status: 403 }
      );
    }

    const {
      recipientId,
      amountNaira,
      reason,
      confirmDetailsReviewed,
      operatorPassword,
      idempotencyKey,
    } = body;

    if (confirmDetailsReviewed !== true) {
      return NextResponse.json(
        { success: false, error: "Explicit review confirmation of recipient and amount is required." },
        { status: 400 }
      );
    }

    // Require operator password re-authentication for outgoing payouts
    const passwordOk = await verifyOperatorReauth(auth.user, String(operatorPassword || ""));
    if (!passwordOk) {
      return NextResponse.json(
        { success: false, error: "Re-authentication failed. Valid operator account password required." },
        { status: 401 }
      );
    }

    const cleanReason = String(reason || "").trim();
    if (cleanReason.length < 5) {
      return NextResponse.json(
        { success: false, error: "Please enter a clear transfer reason (minimum 5 characters)." },
        { status: 400 }
      );
    }

    const amountKobo = nairaToKobo(Number(amountNaira));
    if (amountKobo <= BigInt(0)) {
      return NextResponse.json({ success: false, error: "Transfer amount must be greater than zero." }, { status: 400 });
    }

    if (amountKobo > BigInt(ops.singleTransferLimitKobo)) {
      return NextResponse.json(
        {
          success: false,
          error: `Amount exceeds configured single transfer limit (${formatKoboAsNaira(
            ops.singleTransferLimitKobo
          )}).`,
        },
        { status: 400 }
      );
    }

    const cleanIdempotency =
      typeof idempotencyKey === "string" && idempotencyKey.trim().length >= 8
        ? idempotencyKey.trim()
        : `TR-IDEM-${crypto.randomBytes(8).toString("hex")}`;

    const existingTransfer = await prisma.payoutTransfer.findUnique({
      where: { idempotencyKey: cleanIdempotency },
    });
    if (existingTransfer) {
      return NextResponse.json(toSafeJson({ success: true, duplicate: true, transfer: existingTransfer }));
    }

    const recipient = await prisma.bankRecipient.findUnique({
      where: { id: String(recipientId || "") },
    });
    if (!recipient || !recipient.isActive) {
      return NextResponse.json({ success: false, error: "Active bank recipient not found." }, { status: 404 });
    }

    const paystackEnv = getPaystackMode();
    const transferRef = `GTC-TR-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
    const requiresApproval = amountKobo >= BigInt(ops.dualApprovalThresholdKobo);

    if (requiresApproval) {
      const queued = await prisma.$transaction(async (tx: any) => {
        const created = await tx.payoutTransfer.create({
          data: {
            recipientId: recipient.id,
            transferReference: transferRef,
            amountKobo,
            currency: "NGN",
            reason: cleanReason,
            status: "AWAITING_APPROVAL",
            requiresApproval: true,
            initiatedByUserId: auth.user.userId,
            initiatedByEmail: auth.user.email,
            idempotencyKey: cleanIdempotency,
            environment: paystackEnv,
          },
        });

        await tx.auditLog.create({
          data: {
            userId: auth.user.userId,
            action: "QUEUE_TRANSFER_FOR_APPROVAL",
            entity: "PayoutTransfer",
            entityId: created.id,
            details: JSON.stringify({
              transferReference: created.transferReference,
              amountKobo: amountKobo.toString(),
              recipientCode: recipient.recipientCode,
              accountNumberLast4: recipient.accountNumberLast4,
              initiatedBy: auth.user.email,
            }),
          },
        });

        return created;
      });

      await notifyAdminAlert({
        eventType: "TRANSFER_AWAITING_APPROVAL",
        subject: `Transfer Approval Required (${transferRef})`,
        message: `Transfer of ${formatKoboAsNaira(amountKobo)} to ${recipient.accountName} (****${recipient.accountNumberLast4}) initiated by ${auth.user.email} awaits second-person approval.`,
      });

      return NextResponse.json(toSafeJson({ success: true, awaitingApproval: true, transfer: queued }));
    }

    // Immediate execution below dual-approval threshold — remains PENDING until webhook confirms
    const psRes = await initiatePaystackTransfer({
      amountKobo,
      recipientCode: recipient.recipientCode,
      reference: transferRef,
      reason: cleanReason,
    });

    if (!psRes.ok || !psRes.payload?.data) {
      return NextResponse.json(
        { success: false, error: psRes.payload?.message || "Paystack rejected transfer initiation." },
        { status: 400 }
      );
    }

    const created = await prisma.$transaction(async (tx: any) => {
      const tr = await tx.payoutTransfer.create({
        data: {
          recipientId: recipient.id,
          transferReference: transferRef,
          paystackTransferCode: psRes.payload.data.transfer_code || null,
          amountKobo,
          currency: "NGN",
          reason: cleanReason,
          status: "PENDING", // Always pending until transfer.success webhook confirms!
          requiresApproval: false,
          initiatedByUserId: auth.user.userId,
          initiatedByEmail: auth.user.email,
          idempotencyKey: cleanIdempotency,
          environment: paystackEnv,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: auth.user.userId,
          action: "INITIATE_PAYSTACK_TRANSFER",
          entity: "PayoutTransfer",
          entityId: tr.id,
          details: JSON.stringify({
            transferReference: tr.transferReference,
            amountKobo: amountKobo.toString(),
            recipientLast4: recipient.accountNumberLast4,
            initiatedBy: auth.user.email,
          }),
        },
      });

      return tr;
    });

    await notifyAdminAlert({
      eventType: "TRANSFER_INITIATED",
      subject: `Outgoing Transfer Initiated (${transferRef})`,
      message: `Transfer of ${formatKoboAsNaira(amountKobo)} to ${recipient.accountName} (****${recipient.accountNumberLast4}) initiated by ${auth.user.email}. Status: PENDING.`,
    });

    return NextResponse.json(toSafeJson({ success: true, transfer: created }));
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
