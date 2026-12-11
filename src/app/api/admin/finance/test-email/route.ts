import { NextResponse } from "next/server";
import { requireAdminSession, FINANCIAL_ACTION_ROLES } from "@/lib/adminAuth";
import { getEmailConfig } from "@/lib/env";
import { sendNotificationEmail } from "@/lib/notifications/mailer";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireAdminSession(FINANCIAL_ACTION_ROLES);
  if (!auth.ok) return auth.response;

  const emailCfg = getEmailConfig();
  const body = await request.json().catch(() => ({}));
  const requestedTo = typeof body?.to === "string" ? body.to.trim() : "";
  const recipient = requestedTo || emailCfg.adminAlertEmail || auth.user.email;

  if (!recipient || !recipient.includes("@")) {
    return NextResponse.json(
      { success: false, sent: false, error: "A valid recipient email address is required." },
      { status: 400 }
    );
  }

  const result = await sendNotificationEmail({
    recipientEmail: recipient,
    recipientType: "ADMIN",
    eventType: "ADMIN_TEST_EMAIL",
    subject: `Test Email (${emailCfg.provider.toUpperCase()}) | Guaranteed Tech`,
    text: `This is a test email from Guaranteed Tech sent via provider '${emailCfg.provider}' from ${emailCfg.fromEmail}.`,
    html: `<div style="font-family:sans-serif;max-width:560px;color:#1e293b;">
      <h2 style="font-weight:500;color:#0f172a;">Guaranteed Tech Email Test</h2>
      <p>Your transactional email integration is working cleanly.</p>
      <p><strong>Active Provider:</strong> <code>${emailCfg.provider}</code><br/><strong>From:</strong> ${emailCfg.fromEmail}<br/><strong>Triggered By:</strong> ${auth.user.email}</p>
    </div>`,
  });

  return NextResponse.json({
    success: result.sent,
    sent: result.sent,
    provider: emailCfg.provider,
    to: recipient,
    from: emailCfg.fromEmail,
    messageId: result.messageId || null,
    error: result.reason || null,
  });
}
