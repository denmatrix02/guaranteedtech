import crypto from "crypto";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
  verifyPaystackWebhookSignature,
  sanitizeWebhookPayload,
} from "@/lib/paystack/webhook";
import {
  verifyAndFulfillPaystackPayment,
  applyWebhookRefundEvent,
  applyWebhookTransferEvent,
} from "@/lib/paystack/fulfillment";
import { notifyAdminAlert } from "@/lib/notifications/mailer";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let rawBody = "";
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json({ success: false, error: "Unable to read webhook body." }, { status: 400 });
  }

  // 1. Mandatory Paystack-Signature verification on exact raw body
  const sigCheck = verifyPaystackWebhookSignature(rawBody, request.headers);
  const signatureHeader =
    request.headers.get("paystack-signature") || request.headers.get("x-paystack-signature") || null;

  let parsedPayload: any = null;
  try {
    parsedPayload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ success: false, error: "Malformed JSON payload." }, { status: 400 });
  }

  const eventType = String(parsedPayload?.event || "unknown");
  const data = parsedPayload?.data || {};
  const reference =
    String(
      data?.reference ||
        data?.transaction_reference ||
        data?.transaction?.reference ||
        data?.transfer_code ||
        ""
    ).trim() || null;

  const bodyDigest = crypto.createHash("sha256").update(rawBody).digest("hex").slice(0, 16);
  const eventKey = `${eventType}:${String(data?.id || reference || bodyDigest)}:${sigCheck.timestamp || bodyDigest}`;
  const sanitizedPayload = sanitizeWebhookPayload(parsedPayload);

  if (!sigCheck.valid) {
    // Log unverified webhook rejection securely without processing order state
    try {
      await prisma.paystackWebhookEvent.create({
        data: {
          eventKey: `invalid:${Date.now()}:${bodyDigest}`,
          eventType,
          reference,
          signatureValid: false,
          signatureHeader: signatureHeader ? signatureHeader.slice(0, 64) : null,
          processingStatus: "FAILED",
          lastError: sigCheck.reason || "Invalid Paystack-Signature",
          payloadJson: sanitizedPayload,
        },
      });
    } catch {
      // Do not turn an invalid-signature 401 into a 500 if webhook logging fails
    }

    return NextResponse.json(
      { success: false, error: sigCheck.reason || "Invalid webhook signature." },
      { status: 401 }
    );
  }

  // 2. Deduplicate event reliably using unique eventKey
  const existingEvent = await prisma.paystackWebhookEvent.findUnique({
    where: { eventKey },
  });

  if (existingEvent && existingEvent.processingStatus === "PROCESSED") {
    return NextResponse.json({
      success: true,
      status: "IGNORED_DUPLICATE",
      eventType,
    });
  }

  const webhookRow = existingEvent
    ? await prisma.paystackWebhookEvent.update({
        where: { id: existingEvent.id },
        data: {
          processingStatus: "PROCESSING",
          attempts: { increment: 1 },
          lastError: null,
        },
      })
    : await prisma.paystackWebhookEvent.create({
        data: {
          eventKey,
          eventType,
          reference,
          signatureValid: true,
          signatureHeader: signatureHeader ? signatureHeader.slice(0, 64) : null,
          processingStatus: "PROCESSING",
          payloadJson: sanitizedPayload,
        },
      });

  try {
    // 3. Dispatch event to unified idempotent state machine
    if (eventType === "charge.success") {
      if (!reference) {
        throw new Error("charge.success webhook missing transaction reference.");
      }
      await verifyAndFulfillPaystackPayment({
        reference,
        source: "WEBHOOK",
      });
    } else if (
      eventType === "refund.pending" ||
      eventType === "refund.processing" ||
      eventType === "refund.processed" ||
      eventType === "refund.failed" ||
      eventType === "refund.needs-attention"
    ) {
      await applyWebhookRefundEvent(eventType, data);
    } else if (
      eventType === "transfer.success" ||
      eventType === "transfer.failed" ||
      eventType === "transfer.reversed"
    ) {
      await applyWebhookTransferEvent(eventType, data);
    }

    await prisma.paystackWebhookEvent.update({
      where: { id: webhookRow.id },
      data: {
        processingStatus: "PROCESSED",
        processedAt: new Date(),
      },
    });

    return NextResponse.json({ success: true, received: true, eventType });
  } catch (err: any) {
    const errMsg = String(err?.message || "Webhook processing failure").slice(0, 400);
    await prisma.paystackWebhookEvent
      .update({
        where: { id: webhookRow.id },
        data: {
          processingStatus: "FAILED",
          lastError: errMsg,
        },
      })
      .catch(() => {});

    await notifyAdminAlert({
      eventType: "WEBHOOK_PROCESSING_FAILED",
      subject: `Webhook Processing Failed (${eventType})`,
      message: `Ref: ${reference || "N/A"} — Error: ${errMsg}`,
    });

    // Return 500 so Paystack retries transient infrastructure errors automatically
    return NextResponse.json({ success: false, error: "Webhook processing deferred for retry." }, { status: 500 });
  }
}
