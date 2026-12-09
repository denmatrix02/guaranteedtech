import nodemailer from "nodemailer";
import prisma from "@/lib/prisma";
import { getSmtpConfig } from "@/lib/env";

interface SendNotificationParams {
  orderId?: string | null;
  recipientEmail: string;
  recipientType: "CUSTOMER" | "ADMIN";
  eventType: string;
  subject: string;
  html: string;
  text: string;
}

/**
 * Dispatches transactional emails via Zoho Mail / SMTP and persists every attempt
 * in NotificationLog. Never throws to interrupt payment/webhook execution and never
 * leaks sensitive payment credentials or full card/account identifiers.
 */
export async function sendNotificationEmail(params: SendNotificationParams) {
  const smtp = getSmtpConfig();

  if (!params.recipientEmail || !params.recipientEmail.includes("@")) {
    return { sent: false, reason: "Invalid recipient email" };
  }

  if (!smtp.configured) {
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
          errorMessage: "SMTP_HOST / SMTP_USER / SMTP_PASS not configured in environment.",
        },
      })
      .catch(() => {});
    return { sent: false, reason: "SMTP not configured" };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: {
        user: smtp.user,
        pass: smtp.pass,
      },
      connectionTimeout: 8000,
      socketTimeout: 10000,
    });

    const info = await transporter.sendMail({
      from: `"Guaranteed Tech" <${smtp.fromEmail}>`,
      to: params.recipientEmail,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });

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
          providerMessageId: info.messageId || null,
        },
      })
      .catch(() => {});

    return { sent: true, messageId: info.messageId };
  } catch (err: any) {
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
          errorMessage: (err?.message || "SMTP send error").slice(0, 300),
        },
      })
      .catch(() => {});

    return { sent: false, reason: err?.message };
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
