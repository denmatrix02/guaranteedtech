import crypto from "crypto";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdminSession, FINANCIAL_ACTION_ROLES, FINANCIAL_VIEW_ROLES } from "@/lib/adminAuth";
import { getPaystackMode } from "@/lib/env";
import {
  resolveBankAccount,
  createPaystackTransferRecipient,
} from "@/lib/paystack/client";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminSession(FINANCIAL_VIEW_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const recipients = await prisma.bankRecipient.findMany({
      where: { isActive: true },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        recipientCode: true,
        bankCode: true,
        bankName: true,
        accountNumberLast4: true,
        accountName: true,
        currency: true,
        environment: true,
        confirmedAt: true,
        createdByEmail: true,
        createdAt: true,
      },
    });
    return NextResponse.json({ success: true, recipients });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAdminSession(FINANCIAL_ACTION_ROLES);
  if (!auth.ok) return auth.response;

  const ip = getClientIp(request);
  const rate = checkRateLimit("create-recipient", `${auth.user.userId}:${ip}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ success: false, error: "Too many recipient requests." }, { status: 429 });
  }

  try {
    const body = await request.json();
    const bankCode = String(body.bankCode || "").trim();
    const bankName = String(body.bankName || "").trim();
    const accountNumber = String(body.accountNumber || "").replace(/\D/g, "");
    const confirmDetails = Boolean(body.confirmAccountDetails);

    if (!confirmDetails) {
      return NextResponse.json(
        { success: false, error: "Administrator confirmation of resolved account name is required." },
        { status: 400 }
      );
    }

    if (accountNumber.length !== 10 || !bankCode || !bankName) {
      return NextResponse.json(
        { success: false, error: "Valid bank selection and 10-digit NUBAN account number are required." },
        { status: 400 }
      );
    }

    // Step 1: Mandatory server-side account resolution before creating recipient
    const resolved = await resolveBankAccount(accountNumber, bankCode);
    if (!resolved.ok || !resolved.payload?.data?.account_name) {
      return NextResponse.json(
        { success: false, error: resolved.payload?.message || "Account resolution failed. Cannot create recipient." },
        { status: 400 }
      );
    }

    const verifiedAccountName = resolved.payload.data.account_name;
    const accountHash = crypto
      .createHash("sha256")
      .update(`${getPaystackMode()}:${bankCode}:${accountNumber}`)
      .digest("hex");

    const existing = await prisma.bankRecipient.findUnique({
      where: { accountNumberHash: accountHash },
    });
    if (existing) {
      return NextResponse.json({
        success: true,
        existing: true,
        recipient: {
          id: existing.id,
          recipientCode: existing.recipientCode,
          bankName: existing.bankName,
          accountNumberLast4: existing.accountNumberLast4,
          accountName: existing.accountName,
        },
      });
    }

    // Step 2: Create Transfer Recipient via Paystack
    const psRecipient = await createPaystackTransferRecipient({
      name: verifiedAccountName,
      accountNumber,
      bankCode,
    });

    if (!psRecipient.ok || !psRecipient.payload?.data?.recipient_code) {
      return NextResponse.json(
        { success: false, error: psRecipient.payload?.message || "Paystack failed to create transfer recipient." },
        { status: 400 }
      );
    }

    const recipient = await prisma.$transaction(async (tx: any) => {
      const rec = await tx.bankRecipient.create({
        data: {
          recipientCode: psRecipient.payload.data.recipient_code,
          bankCode,
          bankName,
          accountNumberLast4: accountNumber.slice(-4),
          accountNumberHash: accountHash,
          accountName: verifiedAccountName,
          currency: "NGN",
          environment: getPaystackMode(),
          createdByUserId: auth.user.userId,
          createdByEmail: auth.user.email,
          confirmedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          userId: auth.user.userId,
          action: "CREATE_TRANSFER_RECIPIENT",
          entity: "BankRecipient",
          entityId: rec.id,
          details: JSON.stringify({
            recipientCode: rec.recipientCode,
            bankName: rec.bankName,
            accountNumberLast4: rec.accountNumberLast4,
            accountName: rec.accountName,
            adminEmail: auth.user.email,
          }),
        },
      });

      return rec;
    });

    return NextResponse.json({
      success: true,
      recipient: {
        id: recipient.id,
        recipientCode: recipient.recipientCode,
        bankName: recipient.bankName,
        accountNumberLast4: recipient.accountNumberLast4,
        accountName: recipient.accountName,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
