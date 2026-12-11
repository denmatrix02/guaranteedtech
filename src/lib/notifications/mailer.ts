import nodemailer from "nodemailer";
import prisma from "@/lib/prisma";
import { getEmailConfig, getSmtpConfig, type EmailProvider } from "@/lib/env";

interface SendNotificationParams {
  orderId?: string | null;
  recipientEmail: string;
  recipientType: "CUSTOMER" | "ADMIN";
  eventType: string;
  subject: string;
  html: string;
  text: string;
}

export interface SendNotificationResult {
  sent: boolean;
  provider: EmailProvider;
  messageId?: string | null;
  reason?: string;
}

/**
 * Dispatches transactional emails via Zoho ZeptoMail HTTP API (preferred on Cloudflare Workers),
 * Resend HTTP API, or Zoho Mail SMTP, and persists every attempt in NotificationLog.
 * Never throws to interrupt payment/webhook execution and never leaks sensitive credentials.
 */
export async function sendNotificationEmail(
  params: SendNotificationParams
): Promise<SendNotificationResult> {
  const cfg = getEmailConfig();

  if (!params.recipientEmail || !params.recipientEmail.includes("@")) {
    return { sent: false, provider: cfg.provider, reason: "Invalid recipient email" };
  }

  if (!cfg.configured) {
    await prisma.notificationLog
      .create({
        data: {
          orderId: params.orderId || null,
          recipientEmail: params.recipientEmail,
          recipientType: params.recipientType,
          channel: "EMAIL",
          eventType: params.eventType,
          subject: params.subject,
          status: "SKIPPED_UNCONFIGURED",
          errorMessage:
            "Configure ZEPTOMAIL_TOKEN (recommended for Cloudflare Workers), RESEND_API_KEY, or SMTP_PASS in Cloudflare Worker Secrets.",
        },
      })
      .catch(() => {});
    return {
      sent: false,
      provider: "none",
      reason: "Email transport not configured (set ZEPTOMAIL_TOKEN or SMTP_PASS).",
    };
  }

  try {
    let messageId: string | null = null;

    if (cfg.provider === "zeptomail") {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const res = await fetch(cfg.zeptoMailApiUrl, {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Zoho-enczapikey ${cfg.zeptoMailToken}`,
          },
          body: JSON.stringify({
            from: {
              address: cfg.fromEmail,
              name: "Guaranteed Tech",
            },
            to: [
              {
                email_address: {
                  address: params.recipientEmail,
                },
              },
            ],
            subject: params.subject,
            htmlbody: params.html,
            textbody: params.text,
          }),
          signal: controller.signal,
        });
        const data: any = await res.json().catch(() => null);
        if (!res.ok) {
          const detail =
            data?.error?.details?.[0]?.message ||
            data?.error?.message ||
            data?.message ||
            `HTTP ${res.status}`;
          throw new Error(`ZeptoMail error: ${detail}`);
        }
        messageId = data?.data?.[0]?.message_id || data?.request_id || null;
      } finally {
        clearTimeout(timer);
      }
    } else if (cfg.provider === "resend") {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${cfg.resendApiKey}`,
          },
          body: JSON.stringify({
            from: `Guaranteed Tech <${cfg.fromEmail}>`,
            to: [params.recipientEmail],
            subject: params.subject,
            html: params.html,
            text: params.text,
          }),
          signal: controller.signal,
        });
        const data: any = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(`Resend error: ${data?.message || `HTTP ${res.status}`}`);
        }
        messageId = data?.id || null;
      } finally {
        clearTimeout(timer);
      }
    } else {
      const transporter = nodemailer.createTransport({
        host: cfg.smtp.host,
        port: cfg.smtp.port,
        secure: cfg.smtp.secure,
        auth: {
          user: cfg.smtp.user,
          pass: cfg.smtp.pass,
        },
        connectionTimeout: 8000,
        socketTimeout: 10000,
      });

      const info = await transporter.sendMail({
        from: `"Guaranteed Tech" <${cfg.fromEmail}>`,
        to: params.recipientEmail,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });
      messageId = info.messageId || null;
    }

    await prisma.notificationLog
      .create({
        data: {
          orderId: params.orderId || null,
          recipientEmail: params.recipientEmail,
          recipientType: params.recipientType,
          channel: "EMAIL",
          eventType: params.eventType,
          subject: params.subject,
          status: "SENT",
          providerMessageId: messageId,
        },
      })
      .catch(() => {});

    return { sent: true, provider: cfg.provider, messageId };
  } catch (err: any) {
    const baseReason = err?.message || "Email delivery failed";
    const reason =
      cfg.provider === "smtp" && cfg.smtp.port === 587
        ? `${baseReason} (Hint: On Cloudflare Workers use SMTP_PORT=465 or Zoho ZeptoMail ZEPTOMAIL_TOKEN.)`
        : baseReason;

    await prisma.notificationLog
      .create({
        data: {
          orderId: params.orderId || null,
          recipientEmail: params.recipientEmail,
          recipientType: params.recipientType,
          channel: "EMAIL",
          eventType: params.eventType,
          subject: params.subject,
          status: "FAILED",
          errorMessage: reason.slice(0, 300),
        },
      })
      .catch(() => {});

    return { sent: false, provider: cfg.provider, reason };
  }
}

export async function notifyPaymentConfirmed(params: {
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  amountFormatted: string;
  reference: string;
  channel?: string | null;
}) {
  const smtp = getSmtpConfig();

  await sendNotificationEmail({
    orderId: params.orderId,
    recipientEmail: params.customerEmail,
    recipientType: "CUSTOMER",
    eventType: "PAYMENT_CONFIRMED",
    subject: `Payment Confirmed — Order ${params.orderNumber} | Guaranteed Tech`,
    text: `Hello ${params.customerName},\n\nWe have verified your payment of ${params.amountFormatted} (Ref: ${params.reference}) for order ${params.orderNumber}.\nYour hardware order is now queued for fulfillment and GIG Logistics dispatch.\n\nTrack your order at https://www.guaranteedtech.org/track-order\n\nGuaranteed Tech Support (support@guaranteedtech.org)`,
    html: `<div style="font-family:sans-serif;max-width:560px;margin:auto;color:#1e293b;">
      <h2 style="font-weight:500;color:#0f172a;">Payment Confirmed</h2>
      <p>Hello ${params.customerName},</p>
      <p>Your Paystack payment of <strong>${params.amountFormatted}</strong> has been verified for order <strong>${params.orderNumber}</strong>.</p>
      <p><strong>Payment Reference:</strong> ${params.reference}<br/><strong>Channel:</strong> ${params.channel || "Online"}</p>
      <p>Your order is now in processing for GIG Logistics fulfillment.</p>
      <p style="font-size:12px;color:#64748b;">Questions? Contact <a href="mailto:support@guaranteedtech.org">support@guaranteedtech.org</a>.</p>
    </div>`,
  });

  await sendNotificationEmail({
    orderId: params.orderId,
    recipientEmail: smtp.adminAlertEmail,
    recipientType: "ADMIN",
    eventType: "ADMIN_PAYMENT_CONFIRMED",
    subject: `[Paid Order] ${params.orderNumber} — ${params.amountFormatted}`,
    text: `Verified Paystack payment received.\nOrder: ${params.orderNumber}\nAmount: ${params.amountFormatted}\nRef: ${params.reference}\nChannel: ${params.channel || "N/A"}`,
    html: `<p>Verified Paystack payment received for <strong>${params.orderNumber}</strong> (${params.amountFormatted}). Reference: <code>${params.reference}</code>.</p>`,
  });
}

export async function notifyPaymentFailedOrAbandoned(params: {
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  amountFormatted: string;
  reference: string;
  statusLabel: string;
}) {
  await sendNotificationEmail({
    orderId: params.orderId,
    recipientEmail: params.customerEmail,
    recipientType: "CUSTOMER",
    eventType: "PAYMENT_UNSUCCESSFUL",
    subject: `Payment ${params.statusLabel} — Order ${params.orderNumber} | Guaranteed Tech`,
    text: `Hello ${params.customerName},\n\nYour payment attempt of ${params.amountFormatted} (Ref: ${params.reference}) for order ${params.orderNumber} was marked as ${params.statusLabel}.\nNo funds have been captured as confirmed. You can safely retry payment from your order page or contact support@guaranteedtech.org.`,
    html: `<p>Hello ${params.customerName},</p><p>Your payment attempt of <strong>${params.amountFormatted}</strong> for order <strong>${params.orderNumber}</strong> is currently <strong>${params.statusLabel}</strong> (Ref: <code>${params.reference}</code>).</p><p>Please contact <a href="mailto:support@guaranteedtech.org">support@guaranteedtech.org</a> if you need assistance.</p>`,
  });
}

export async function notifyAdminAlert(params: {
  orderId?: string | null;
  eventType: string;
  subject: string;
  message: string;
}) {
  const smtp = getSmtpConfig();
  await sendNotificationEmail({
    orderId: params.orderId || null,
    recipientEmail: smtp.adminAlertEmail,
    recipientType: "ADMIN",
    eventType: params.eventType,
    subject: `[GTC Finance Alert] ${params.subject}`,
    text: params.message,
    html: `<p>${params.message}</p>`,
  });
}

export async function notifyRefundUpdate(params: {
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  amountFormatted: string;
  refundReference: string;
  status: string;
}) {
  const smtp = getSmtpConfig();

  await sendNotificationEmail({
    orderId: params.orderId,
    recipientEmail: params.customerEmail,
    recipientType: "CUSTOMER",
    eventType: `REFUND_${params.status}`,
    subject: `Refund Update (${params.status}) — Order ${params.orderNumber}`,
    text: `Hello ${params.customerName},\n\nA refund of ${params.amountFormatted} (Ref: ${params.refundReference}) for order ${params.orderNumber} is currently ${params.status}.\nBank posting timelines depend on your receiving bank.\n\nGuaranteed Tech Support`,
    html: `<p>Hello ${params.customerName},</p><p>A refund of <strong>${params.amountFormatted}</strong> (Ref: <code>${params.refundReference}</code>) for order <strong>${params.orderNumber}</strong> is now <strong>${params.status}</strong>.</p>`,
  });

  await sendNotificationEmail({
    orderId: params.orderId,
    recipientEmail: smtp.adminAlertEmail,
    recipientType: "ADMIN",
    eventType: `ADMIN_REFUND_${params.status}`,
    subject: `[Refund ${params.status}] ${params.orderNumber} — ${params.amountFormatted}`,
    text: `Refund ${params.refundReference} for order ${params.orderNumber} (${params.amountFormatted}) is ${params.status}.`,
    html: `<p>Refund <code>${params.refundReference}</code> for order <strong>${params.orderNumber}</strong> (${params.amountFormatted}) is <strong>${params.status}</strong>.</p>`,
  });
}

export async function notifyCodOrderConfirmed(params: {
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  amountFormatted: string;
  deliveryState: string;
  deliveryCity: string;
}) {
  const cfg = getEmailConfig();

  await sendNotificationEmail({
    orderId: params.orderId,
    recipientEmail: params.customerEmail,
    recipientType: "CUSTOMER",
    eventType: "COD_ORDER_CONFIRMED",
    subject: `Order Confirmed (Pay on Collection) — ${params.orderNumber} | Guaranteed Tech`,
    text: `Hello ${params.customerName},\n\nYour GIG Station Pickup (Pay on Collection) order ${params.orderNumber} for ${params.amountFormatted} has been booked.\nDestination: ${params.deliveryCity}, ${params.deliveryState}.\n\nYou can inspect your items at the selected GIG Pickup Centre before completing payment.\nTrack your order at https://www.guaranteedtech.org/track-order\n\nGuaranteed Tech Support (support@guaranteedtech.org)`,
    html: `<div style="font-family:sans-serif;max-width:560px;margin:auto;color:#1e293b;">
      <h2 style="font-weight:500;color:#0f172a;">Order Confirmed &bull; Pay on Collection</h2>
      <p>Hello ${params.customerName},</p>
      <p>Your GIG Station Pickup order <strong>${params.orderNumber}</strong> totaling <strong>${params.amountFormatted}</strong> has been confirmed for <strong>${params.deliveryCity}, ${params.deliveryState}</strong>.</p>
      <p>You may inspect your items at your selected GIG Pickup Centre before completing payment upon collection.</p>
      <p style="font-size:12px;color:#64748b;">Track anytime at <a href="https://www.guaranteedtech.org/track-order">guaranteedtech.org/track-order</a> or contact <a href="mailto:support@guaranteedtech.org">support@guaranteedtech.org</a>.</p>
    </div>`,
  });

  await sendNotificationEmail({
    orderId: params.orderId,
    recipientEmail: cfg.adminAlertEmail,
    recipientType: "ADMIN",
    eventType: "ADMIN_COD_ORDER_CONFIRMED",
    subject: `[New COD Order] ${params.orderNumber} — ${params.amountFormatted}`,
    text: `New GIG Pickup (Pay on Collection) order received.\nOrder: ${params.orderNumber}\nCustomer: ${params.customerName} (${params.customerEmail})\nDestination: ${params.deliveryCity}, ${params.deliveryState}\nAmount: ${params.amountFormatted}`,
    html: `<p>New GIG Pickup (Pay on Collection) order <strong>${params.orderNumber}</strong> (${params.amountFormatted}) placed by ${params.customerName} for <strong>${params.deliveryCity}, ${params.deliveryState}</strong>.</p>`,
  });
}
