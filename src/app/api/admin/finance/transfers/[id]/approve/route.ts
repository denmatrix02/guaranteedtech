import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
  requireAdminSession,
  FINANCIAL_ACTION_ROLES,
  verifyOperatorReauth,
} from "@/lib/adminAuth";
import { getPaystackOperationalSettings } from "@/lib/paystack/settings";
import { initiatePaystackTransfer } from "@/lib/paystack/client";
import { toSafeJson, formatKoboAsNaira } from "@/lib/money";
import { notifyAdminAlert } from "@/lib/notifications/mailer";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(FINANCIAL_ACTION_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const body = await request.json();
    const decision = String(body.decision || "APPROVE").toUpperCase();
    const operatorPassword = String(body.operatorPassword || "");

    const ops = await getPaystackOperationalSettings();
    if (!ops.transfersEnabled) {
      return NextResponse.json(
        { success: false, error: "Outgoing transfers are currently disabled." },
        { status: 403 }
      );
    }

    const passwordOk = await verifyOperatorReauth(auth.user, operatorPassword);
    if (!passwordOk) {
      return NextResponse.json({ success: false, error: "Operator password verification failed." }, { status: 401 });
    }

    const transfer = await prisma.payoutTransfer.findUnique({
      where: { id },
      include: { recipient: true },
    });

    if (!transfer) {
      return NextResponse.json({ success: false, error: "Transfer record not found." }, { status: 404 });
    }

    if (transfer.status !== "AWAITING_APPROVAL") {
      return NextResponse.json(
        { success: false, error: `Transfer is already in state '${transfer.status}'.` },
        { status: 409 }
      );
    }

    // Enforce two-person separation of duties
    if (transfer.initiatedByUserId === auth.user.userId || transfer.initiatedByEmail === auth.user.email) {
      return NextResponse.json(
        {
          success: false,
          error: "Dual-approval policy requires a different authorized financial administrator to approve this transfer.",
        },
        { status: 403 }
      );
    }

    if (decision === "REJECT") {
      const rejected = await prisma.$transaction(async (tx: any) => {
        const up = await tx.payoutTransfer.update({
          where: { id: transfer.id },
          data: {
            status: "REJECTED",
            approvedByUserId: auth.user.userId,
            approvedByEmail: auth.user.email,
            approvedAt: new Date(),
            failureReason: String(body.rejectionReason || "Rejected by financial approver"),
          },
        });
        await tx.auditLog.create({
          data: {
            userId: auth.user.userId,
            action: "REJECT_PAYSTACK_TRANSFER",
            entity: "PayoutTransfer",
            entityId: transfer.id,
            details: JSON.stringify({ transferReference: transfer.transferReference, by: auth.user.email }),
          },
        });
        return up;
      });
      return NextResponse.json(toSafeJson({ success: true, transfer: rejected }));
    }

    const psRes = await initiatePaystackTransfer({
      amountKobo: transfer.amountKobo,
      recipientCode: transfer.recipient.recipientCode,
      reference: transfer.transferReference,
      reason: transfer.reason,
    });

    if (!psRes.ok || !psRes.payload?.data) {
      return NextResponse.json(
        { success: false, error: psRes.payload?.message || "Paystack transfer execution failed." },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(async (tx: any) => {
      const up = await tx.payoutTransfer.update({
        where: { id: transfer.id },
        data: {
          status: "PENDING",
          paystackTransferCode: psRes.payload.data.transfer_code || null,
          approvedByUserId: auth.user.userId,
          approvedByEmail: auth.user.email,
          approvedAt: new Date(),
        },
      });
      await tx.auditLog.create({
        data: {
          userId: auth.user.userId,
          action: "APPROVE_AND_EXECUTE_TRANSFER",
          entity: "PayoutTransfer",
          entityId: transfer.id,
          details: JSON.stringify({
            transferReference: transfer.transferReference,
            amountKobo: transfer.amountKobo.toString(),
            approvedBy: auth.user.email,
          }),
        },
      });
      return up;
    });

    await notifyAdminAlert({
      eventType: "TRANSFER_APPROVED",
      subject: `Transfer Approved & Dispatched (${transfer.transferReference})`,
      message: `${formatKoboAsNaira(transfer.amountKobo)} to ${transfer.recipient.accountName} approved by ${auth.user.email}. Status: PENDING.`,
    });

    return NextResponse.json(toSafeJson({ success: true, transfer: updated }));
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
