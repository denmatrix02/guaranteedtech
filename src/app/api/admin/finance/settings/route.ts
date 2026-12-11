import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
  requireAdminSession,
  FINANCIAL_ACTION_ROLES,
  FINANCIAL_VIEW_ROLES,
} from "@/lib/adminAuth";
import { getEmailConfig, getPaystackMode, maskSecretStatus } from "@/lib/env";
import { getPaystackOperationalSettings } from "@/lib/paystack/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminSession(FINANCIAL_VIEW_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const [ops, auditLogs, webhookLogs] = await Promise.all([
      getPaystackOperationalSettings(),
      prisma.auditLog.findMany({
        where: {
          entity: { in: ["Order", "PaymentTransaction", "RefundTransaction", "BankRecipient", "PayoutTransfer", "BusinessSetting"] },
        },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.paystackWebhookEvent.findMany({
        orderBy: { receivedAt: "desc" },
        take: 40,
      }),
    ]);

    const emailCfg = getEmailConfig();

    return NextResponse.json({
      success: true,
      operations: ops,
      environmentStatus: {
        mode: getPaystackMode(),
        publicKeyStatus: maskSecretStatus(process.env.PAYSTACK_PUBLIC_KEY || process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY),
        secretKeyStatus: maskSecretStatus(process.env.PAYSTACK_SECRET_KEY),
        webhookSecretStatus: maskSecretStatus(process.env.PAYSTACK_WEBHOOK_SECRET || process.env.PAYMENT_WEBHOOK_SECRET),
        smtpConfigured: emailCfg.configured,
        emailProvider: emailCfg.provider,
        emailFrom: emailCfg.fromEmail,
        adminAlertEmail: emailCfg.adminAlertEmail,
      },
      auditLogs,
      webhookLogs,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const auth = await requireAdminSession(FINANCIAL_ACTION_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();

    // Never accept secret credentials through admin UI configuration
    if (body.secretKey || body.webhookSecret || body.PAYSTACK_SECRET_KEY || body.PAYSTACK_WEBHOOK_SECRET) {
      return NextResponse.json(
        {
          success: false,
          error: "API secret keys cannot be configured or stored through the dashboard. Set them in environment variables.",
        },
        { status: 400 }
      );
    }

    const current = await getPaystackOperationalSettings();
    const nextConfig = {
      checkoutEnabled: body.checkoutEnabled !== undefined ? Boolean(body.checkoutEnabled) : current.checkoutEnabled,
      allowedChannels: Array.isArray(body.allowedChannels) && body.allowedChannels.length > 0
        ? body.allowedChannels.filter((c: string) => ["card", "bank_transfer", "ussd", "qr", "mobile_money"].includes(c))
        : current.allowedChannels,
      allowSavedCards: body.allowSavedCards !== undefined ? Boolean(body.allowSavedCards) : current.allowSavedCards,
      transfersEnabled: body.transfersEnabled !== undefined ? Boolean(body.transfersEnabled) : current.transfersEnabled,
      refundsEnabled: body.refundsEnabled !== undefined ? Boolean(body.refundsEnabled) : current.refundsEnabled,
      singleTransferLimitKobo: Number.isFinite(Number(body.singleTransferLimitKobo)) && Number(body.singleTransferLimitKobo) > 0
        ? Math.round(Number(body.singleTransferLimitKobo))
        : current.singleTransferLimitKobo,
      dualApprovalThresholdKobo: Number.isFinite(Number(body.dualApprovalThresholdKobo)) && Number(body.dualApprovalThresholdKobo) > 0
        ? Math.round(Number(body.dualApprovalThresholdKobo))
        : current.dualApprovalThresholdKobo,
      notifyCustomerEmails: body.notifyCustomerEmails !== undefined ? Boolean(body.notifyCustomerEmails) : current.notifyCustomerEmails,
      notifyAdminEmails: body.notifyAdminEmails !== undefined ? Boolean(body.notifyAdminEmails) : current.notifyAdminEmails,
    };

    await prisma.$transaction([
      prisma.businessSetting.upsert({
        where: { key: "paystack_operations" },
        update: { valueJson: JSON.stringify(nextConfig) },
        create: { key: "paystack_operations", valueJson: JSON.stringify(nextConfig) },
      }),
      prisma.auditLog.create({
        data: {
          userId: auth.user.userId,
          action: "UPDATE_FINANCE_CONFIGURATION",
          entity: "BusinessSetting",
          entityId: "paystack_operations",
          details: JSON.stringify({ updatedBy: auth.user.email, nextConfig }),
        },
      }),
    ]);

    return NextResponse.json({ success: true, operations: nextConfig });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
