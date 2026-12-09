import prisma from "@/lib/prisma";
import { getPaystackMode } from "@/lib/env";
import { verifyPaystackTransaction } from "@/lib/paystack/client";
import { getPaystackOperationalSettings } from "@/lib/paystack/settings";
import { formatKoboAsNaira } from "@/lib/money";
import {
  notifyAdminAlert,
  notifyPaymentConfirmed,
  notifyPaymentFailedOrAbandoned,
  notifyRefundUpdate,
} from "@/lib/notifications/mailer";

export interface VerifiedPaymentResult {
  success: boolean;
  alreadyFulfilled: boolean;
  orderNumber: string;
  orderStatus: string;
  paymentStatus: string;
  reference: string;
  amountKobo: number;
  channel?: string | null;
  message: string;
  needsIntervention?: boolean;
}

/**
 * Releases expired ACTIVE stock reservations for unpaid/abandoned orders
 * so stock is not locked indefinitely by abandoned checkouts.
 */
export async function releaseExpiredInventoryReservations() {
  const now = new Date();
  try {
    const expired = await prisma.inventoryReservation.findMany({
      where: {
        status: "ACTIVE",
        expiresAt: { lt: now },
        order: {
          paymentStatus: { in: ["PENDING", "FAILED", "ABANDONED"] },
          inventoryCommittedAt: null,
        },
      },
      select: { id: true, orderId: true },
      take: 100,
    });

    if (expired.length === 0) return 0;

    const reservationIds = expired.map((r: any) => r.id);
    const orderIds = Array.from(new Set(expired.map((r: any) => r.orderId)));

    await prisma.$transaction([
      prisma.inventoryReservation.updateMany({
        where: { id: { in: reservationIds }, status: "ACTIVE" },
        data: { status: "EXPIRED", releasedAt: now },
      }),
      prisma.order.updateMany({
        where: {
          id: { in: orderIds },
          paymentStatus: "PENDING",
          inventoryCommittedAt: null,
        },
        data: {
          paymentStatus: "ABANDONED",
          inventoryReleasedAt: now,
        },
      }),
    ]);

    return expired.length;
  } catch (err) {
    console.error("Reservation cleanup warning:", err);
    return 0;
  }
}

/**
 * Single authoritative Paystack verification & fulfillment state machine.
 * Shared identically by `/api/payments/verify` callback and `/api/webhooks/paystack`.
 */
export async function verifyAndFulfillPaystackPayment(params: {
  reference: string;
  source: "CALLBACK" | "WEBHOOK" | "ADMIN_REVERIFY";
  verifiedGatewayData?: any;
  actorUserId?: string;
}): Promise<VerifiedPaymentResult> {
  const cleanRef = params.reference.trim();
  const paymentTx = await prisma.paymentTransaction.findUnique({
    where: { reference: cleanRef },
    include: {
      order: {
        include: {
          items: true,
          shipment: true,
        },
      },
    },
  });

  if (!paymentTx || !paymentTx.order) {
    throw new Error(`Payment reference "${cleanRef}" does not belong to any internal order.`);
  }

  const order = paymentTx.order;

  // Idempotency shortcut: already verified & fulfilled
  if (paymentTx.status === "SUCCESSFUL" && order.paymentStatus === "SUCCESSFUL") {
    return {
      success: true,
      alreadyFulfilled: true,
      orderNumber: order.orderNumber,
      orderStatus: order.status,
      paymentStatus: order.paymentStatus,
      reference: paymentTx.reference,
      amountKobo: Number(paymentTx.amountKobo),
      channel: paymentTx.channel,
      message: "Payment already verified and fulfilled.",
      needsIntervention: order.needsIntervention,
    };
  }

  // Always verify directly with Paystack API unless an explicit verified gateway payload was supplied (e.g. test harness)
  let gatewayData = params.verifiedGatewayData;
  if (!gatewayData) {
    const verifyRes = await verifyPaystackTransaction(cleanRef);
    if (!verifyRes.ok || !verifyRes.payload?.data) {
      throw new Error(verifyRes.payload?.message || "Unable to verify transaction with Paystack.");
    }
    gatewayData = verifyRes.payload.data;
  }

  const returnedRef = String(gatewayData.reference || "").trim();
  const returnedCurrency = String(gatewayData.currency || "").toUpperCase();
  const returnedAmountKobo = BigInt(Math.round(Number(gatewayData.amount || 0)));
  const returnedDomain = String(gatewayData.domain || "").toLowerCase();
  const gatewayStatus = String(gatewayData.status || "").toLowerCase();
  const expectedEnv = paymentTx.environment || getPaystackMode();

  // Strict security validations
  if (returnedRef !== paymentTx.reference) {
    await prisma.auditLog.create({
      data: {
        userId: params.actorUserId || null,
        action: "PAYMENT_VERIFICATION_REF_MISMATCH",
        entity: "PaymentTransaction",
        entityId: paymentTx.id,
        details: JSON.stringify({ expectedRef: paymentTx.reference, returnedRef, source: params.source }),
      },
    });
    throw new Error("Transaction reference mismatch during gateway verification.");
  }

  if (returnedCurrency !== "NGN") {
    await prisma.auditLog.create({
      data: {
        action: "PAYMENT_CURRENCY_MISMATCH",
        entity: "PaymentTransaction",
        entityId: paymentTx.id,
        details: JSON.stringify({ expected: "NGN", returnedCurrency, reference: cleanRef }),
      },
    });
    await notifyAdminAlert({
      orderId: order.id,
      eventType: "VERIFICATION_CURRENCY_MISMATCH",
      subject: `Currency Mismatch on ${order.orderNumber}`,
      message: `Transaction ${cleanRef} returned currency ${returnedCurrency} instead of NGN.`,
    });
    throw new Error(`Invalid payment currency (${returnedCurrency}). Expected NGN.`);
  }

  if (returnedDomain && returnedDomain !== expectedEnv) {
    await notifyAdminAlert({
      orderId: order.id,
      eventType: "VERIFICATION_ENV_MISMATCH",
      subject: `Environment Mismatch on ${order.orderNumber}`,
      message: `Transaction ${cleanRef} returned domain '${returnedDomain}' while order expected '${expectedEnv}'.`,
    });
    throw new Error(`Gateway environment mismatch (${returnedDomain} vs ${expectedEnv}).`);
  }

  // Handle non-successful Paystack states cleanly without marking order as paid
  if (gatewayStatus !== "success") {
    const mappedStatus =
      gatewayStatus === "abandoned"
        ? "ABANDONED"
        : gatewayStatus === "failed"
        ? "FAILED"
        : gatewayStatus === "reversed"
        ? "REVERSED"
        : "PROCESSING";

    await prisma.$transaction(async (txDb: any) => {
      await txDb.paymentTransaction.updateMany({
        where: { id: paymentTx.id, status: { not: "SUCCESSFUL" } },
        data: {
          status: mappedStatus,
          paystackTransactionId: gatewayData.id ? String(gatewayData.id) : paymentTx.paystackTransactionId,
          channel: gatewayData.channel || paymentTx.channel,
          gatewayResponse: String(gatewayData.gateway_response || gatewayStatus).slice(0, 250),
          failureReason: mappedStatus === "FAILED" ? String(gatewayData.gateway_response || "Payment declined") : null,
        },
      });

      if (mappedStatus === "FAILED" || mappedStatus === "ABANDONED") {
        await txDb.inventoryReservation.updateMany({
          where: { orderId: order.id, status: "ACTIVE" },
          data: { status: "RELEASED", releasedAt: new Date() },
        });
      }

      if (order.paymentStatus !== "SUCCESSFUL") {
        await txDb.order.update({
          where: { id: order.id },
          data: {
            paymentStatus: mappedStatus,
            ...(mappedStatus === "FAILED" || mappedStatus === "ABANDONED"
              ? { inventoryReleasedAt: new Date() }
              : {}),
          },
        });
      }
    }, { maxWait: 10000, timeout: 25000 });

    if (mappedStatus === "FAILED") {
      const ops = await getPaystackOperationalSettings();
      if (ops.notifyCustomerEmails) {
        await notifyPaymentFailedOrAbandoned({
          orderId: order.id,
          orderNumber: order.orderNumber,
          customerName: order.customerName,
          customerEmail: order.customerEmail,
          amountFormatted: formatKoboAsNaira(paymentTx.amountKobo),
          reference: paymentTx.reference,
          statusLabel: "Failed",
        });
      }
    }

    return {
      success: false,
      alreadyFulfilled: false,
      orderNumber: order.orderNumber,
      orderStatus: order.status,
      paymentStatus: mappedStatus,
      reference: paymentTx.reference,
      amountKobo: Number(paymentTx.amountKobo),
      channel: gatewayData.channel,
      message: String(gatewayData.gateway_response || `Payment status is ${mappedStatus}.`),
    };
  }

  // Verify exact amount in kobo against authoritative server order amount
  if (returnedAmountKobo !== paymentTx.amountKobo || returnedAmountKobo !== order.totalAmountKobo) {
    await prisma.$transaction([
      prisma.paymentTransaction.update({
        where: { id: paymentTx.id },
        data: {
          status: "FAILED",
          failureReason: `Amount mismatch: expected ${paymentTx.amountKobo} kobo, verified ${returnedAmountKobo} kobo`,
          gatewayResponse: "Amount validation failed",
        },
      }),
      prisma.order.update({
        where: { id: order.id },
        data: {
          needsIntervention: true,
          interventionReason: `Paystack amount mismatch on ref ${cleanRef}: expected ${paymentTx.amountKobo}, paid ${returnedAmountKobo}`,
        },
      }),
      prisma.auditLog.create({
        data: {
          action: "PAYMENT_AMOUNT_MISMATCH",
          entity: "Order",
          entityId: order.id,
          details: JSON.stringify({
            reference: cleanRef,
            expectedKobo: paymentTx.amountKobo.toString(),
            verifiedKobo: returnedAmountKobo.toString(),
            source: params.source,
          }),
        },
      }),
    ]);

    await notifyAdminAlert({
      orderId: order.id,
      eventType: "VERIFICATION_AMOUNT_MISMATCH",
      subject: `CRITICAL: Amount Mismatch on ${order.orderNumber}`,
      message: `Ref ${cleanRef} returned ${returnedAmountKobo.toString()} kobo instead of expected ${paymentTx.amountKobo.toString()} kobo.`,
    });

    throw new Error("Payment amount mismatch detected. Order flagged for administrator review.");
  }

  const ops = await getPaystackOperationalSettings();
  const now = new Date();
  let stockConflictDetected = false;
  let stockConflictDetails = "";
  let newlyFulfilled = false;
  let finalOrderStatus = order.status;

  await prisma.$transaction(async (txDb: any) => {
    // 1. Atomic idempotency claim on PaymentTransaction
    const claim = await txDb.paymentTransaction.updateMany({
      where: {
        id: paymentTx.id,
        status: { not: "SUCCESSFUL" },
      },
      data: {
        status: "SUCCESSFUL",
        paystackTransactionId: gatewayData.id ? String(gatewayData.id) : undefined,
        channel: gatewayData.channel || undefined,
        gatewayResponse: String(gatewayData.gateway_response || "Approved").slice(0, 250),
        paidAt: gatewayData.paid_at ? new Date(gatewayData.paid_at) : now,
        verifiedAt: now,
        verifiedBy: params.source,
        failureReason: null,
      },
    });

    if (claim.count === 0) {
      // Already processed concurrently by another worker
      return;
    }

    newlyFulfilled = true;

    // 2. Atomic stock deduction (only if inventory hasn't been committed for this order)
    if (!order.inventoryCommittedAt) {
      // First check all items atomically; if any product ran out before confirmation, do NOT cancel a paid order—flag it!
      const deducted: { productId: string; quantity: number }[] = [];

      for (const item of order.items) {
        const res = await txDb.product.updateMany({
          where: {
            id: item.productId,
            stockQuantity: { gte: item.quantity },
          },
          data: {
            stockQuantity: { decrement: item.quantity },
            salesCount: { increment: item.quantity },
          },
        });

        if (res.count === 0) {
          stockConflictDetected = true;
          stockConflictDetails = `Insufficient live stock for "${item.productName}" (qty ${item.quantity}) after payment confirmation.`;
          break;
        }
        deducted.push({ productId: item.productId, quantity: item.quantity });
      }

      if (stockConflictDetected) {
        // Restore any partial item decrements within this order's fulfillment attempt
        for (const d of deducted) {
          await txDb.product.update({
            where: { id: d.productId },
            data: {
              stockQuantity: { increment: d.quantity },
              salesCount: { decrement: d.quantity },
            },
          });
        }

        await txDb.inventoryReservation.updateMany({
          where: { orderId: order.id, status: "ACTIVE" },
          data: { status: "RELEASED", releasedAt: now },
        });
      } else {
        // Sync ProductVariant stock & Product availabilityStatus cleanly
        for (const item of order.items) {
          if (item.variantId) {
            await txDb.productVariant.updateMany({
              where: { id: item.variantId, stockQuantity: { gte: item.quantity } },
              data: { stockQuantity: { decrement: item.quantity } },
            });
          }
          const updatedProd = await txDb.product.findUnique({
            where: { id: item.productId },
            select: { stockQuantity: true, lowStockThreshold: true },
          });
          if (updatedProd) {
            await txDb.product.update({
              where: { id: item.productId },
              data: {
                availabilityStatus:
                  updatedProd.stockQuantity <= 0
                    ? "OUT_OF_STOCK"
                    : updatedProd.stockQuantity <= updatedProd.lowStockThreshold
                    ? "LOW_STOCK"
                    : "IN_STOCK",
              },
            });
          }
        }

        await txDb.inventoryReservation.updateMany({
          where: { orderId: order.id, status: { in: ["ACTIVE", "EXPIRED", "RELEASED"] } },
          data: { status: "COMMITTED", committedAt: now },
        });
      }
    }

    // 3. Update Order status & create Shipment if missing and stock succeeded
    finalOrderStatus = stockConflictDetected ? "ON_HOLD_STOCK_CONFLICT" : "PAYMENT_CONFIRMED";

    await txDb.order.update({
      where: { id: order.id },
      data: {
        paymentStatus: "SUCCESSFUL",
        paymentMethod: "PAYSTACK",
        status: finalOrderStatus,
        paidAt: order.paidAt || now,
        ...(stockConflictDetected
          ? { needsIntervention: true, interventionReason: stockConflictDetails }
          : { inventoryCommittedAt: order.inventoryCommittedAt || now, needsIntervention: false }),
      },
    });

    // Only create GIG Shipment manifest once stock is confirmed and no shipment exists yet
    if (!stockConflictDetected && !order.shipment) {
      await txDb.shipment.create({
        data: {
          orderId: order.id,
          carrier: "GIG_LOGISTICS",
          trackingNumber: `GIG-GT-${Math.floor(10000000 + Math.random() * 90000000)}`,
          status: "BOOKED",
          statusDescription:
            order.deliveryMode === "GIG_PICKUP"
              ? "Paystack payment verified — queued for GIG Station dispatch"
              : "Paystack upfront payment verified — queued for GIG Doorstep dispatch",
          codAmount: 0,
        },
      });
    }

    // 4. Optional Consent-Gated Reusable Authorization Storage
    let localMeta: Record<string, any> = {};
    try {
      localMeta = paymentTx.gatewayMetadataJson ? JSON.parse(paymentTx.gatewayMetadataJson) : {};
    } catch {}

    const auth = gatewayData.authorization;
    if (
      ops.allowSavedCards &&
      localMeta.saveAuthorizationConsent === true &&
      auth?.reusable === true &&
      auth?.authorization_code
    ) {
      await txDb.paymentAuthorization.upsert({
        where: { authorizationCode: auth.authorization_code },
        update: {
          reusable: true,
          cardType: auth.card_type || auth.brand || null,
          last4: auth.last4 || null,
          expMonth: auth.exp_month || null,
          expYear: auth.exp_year || null,
          bank: auth.bank || null,
          signature: auth.signature || null,
          revokedAt: null,
        },
        create: {
          customerEmail: order.customerEmail.toLowerCase(),
          authorizationCode: auth.authorization_code,
          cardType: auth.card_type || auth.brand || null,
          last4: auth.last4 || null,
          expMonth: auth.exp_month || null,
          expYear: auth.exp_year || null,
          bank: auth.bank || null,
          signature: auth.signature || null,
          reusable: true,
          environment: expectedEnv,
          consentGrantedAt: now,
          consentPurpose: "Customer explicitly opted in during Guaranteed Tech checkout",
        },
      });
    }

    // 5. Append Financial Audit Log
    await txDb.auditLog.create({
      data: {
        userId: params.actorUserId || null,
        action: stockConflictDetected ? "PAYSTACK_PAID_STOCK_CONFLICT" : "PAYSTACK_PAYMENT_VERIFIED",
        entity: "Order",
        entityId: order.id,
        details: JSON.stringify({
          orderNumber: order.orderNumber,
          reference: paymentTx.reference,
          amountKobo: paymentTx.amountKobo.toString(),
          channel: gatewayData.channel,
          source: params.source,
          stockConflictDetected,
        }),
      },
    });
  }, { maxWait: 10000, timeout: 25000 });

  if (newlyFulfilled) {
    if (stockConflictDetected) {
      await notifyAdminAlert({
        orderId: order.id,
        eventType: "PAID_ORDER_STOCK_CONFLICT",
        subject: `ACTION REQUIRED: Paid Order Stock Conflict (${order.orderNumber})`,
        message: `${stockConflictDetails} Ref: ${paymentTx.reference}. Do not auto-cancel; review inventory or issue refund.`,
      });
    } else if (ops.notifyCustomerEmails || ops.notifyAdminEmails) {
      await notifyPaymentConfirmed({
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        customerEmail: order.customerEmail,
        amountFormatted: formatKoboAsNaira(paymentTx.amountKobo),
        reference: paymentTx.reference,
        channel: gatewayData.channel,
      });
    }
  }

  return {
    success: true,
    alreadyFulfilled: !newlyFulfilled,
    orderNumber: order.orderNumber,
    orderStatus: finalOrderStatus,
    paymentStatus: "SUCCESSFUL",
    reference: paymentTx.reference,
    amountKobo: Number(paymentTx.amountKobo),
    channel: gatewayData.channel,
    message: stockConflictDetected
      ? "Payment confirmed, order placed on priority inventory review."
      : "Payment verified successfully.",
    needsIntervention: stockConflictDetected,
  };
}

/**
 * Processes Paystack refund webhook status transitions idempotently.
 */
export async function applyWebhookRefundEvent(eventType: string, data: any) {
  const statusMap: Record<string, string> = {
    "refund.pending": "PENDING",
    "refund.processing": "PROCESSING",
    "refund.processed": "PROCESSED",
    "refund.failed": "FAILED",
    "refund.needs-attention": "NEEDS_ATTENTION",
  };
  const nextStatus = statusMap[eventType];
  if (!nextStatus) return;

  const paystackRefundId = data?.id ? String(data.id) : null;
  const txReference = String(data?.transaction_reference || data?.transaction?.reference || "").trim();
  const refundRef = String(data?.reference || "").trim();

  let refund = await prisma.refundTransaction.findFirst({
    where: {
      OR: [
        ...(paystackRefundId ? [{ paystackRefundId }] : []),
        ...(refundRef ? [{ refundReference: refundRef }] : []),
      ],
    },
    include: { order: true, paymentTransaction: true },
  });

  if (!refund && txReference) {
    const payment = await prisma.paymentTransaction.findUnique({
      where: { reference: txReference },
      include: { order: true },
    });
    if (payment) {
      refund = await prisma.refundTransaction.create({
        data: {
          orderId: payment.orderId,
          paymentTransactionId: payment.id,
          refundReference: refundRef || `PS-RF-${paystackRefundId || Date.now()}`,
          paystackRefundId,
          amountKobo: BigInt(Math.round(Number(data?.amount || payment.amountKobo))),
          currency: "NGN",
          status: nextStatus,
          reason: data?.merchant_note || data?.customer_note || "Synced from Paystack webhook",
          gatewayResponse: eventType,
          processedAt: nextStatus === "PROCESSED" ? new Date() : null,
        },
        include: { order: true, paymentTransaction: true },
      });
    }
  }

  if (!refund) return;

  await prisma.$transaction(async (txDb: any) => {
    await txDb.refundTransaction.update({
      where: { id: refund!.id },
      data: {
        status: nextStatus,
        paystackRefundId: paystackRefundId || refund!.paystackRefundId,
        gatewayResponse: String(data?.status || eventType),
        processedAt: nextStatus === "PROCESSED" ? new Date() : refund!.processedAt,
      },
    });

    // Only transition Order/Payment paymentStatus when refund is actually PROCESSED
    if (nextStatus === "PROCESSED") {
      const allProcessed = await txDb.refundTransaction.findMany({
        where: { paymentTransactionId: refund!.paymentTransactionId, status: "PROCESSED" },
        select: { amountKobo: true },
      });
      const totalRefundedKobo = allProcessed.reduce((acc: bigint, r: any) => acc + r.amountKobo, BigInt(0));
      const isFullRefund = totalRefundedKobo >= refund!.paymentTransaction.amountKobo;
      const newPayStatus = isFullRefund ? "REFUNDED" : "PARTIALLY_REFUNDED";

      await txDb.paymentTransaction.update({
        where: { id: refund!.paymentTransactionId },
        data: { status: newPayStatus },
      });

      await txDb.order.update({
        where: { id: refund!.orderId },
        data: {
          paymentStatus: newPayStatus,
          ...(isFullRefund ? { status: "RETURNED" } : {}),
        },
      });
    }

    await txDb.auditLog.create({
      data: {
        action: `WEBHOOK_${eventType.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`,
        entity: "RefundTransaction",
        entityId: refund!.id,
        details: JSON.stringify({
          refundReference: refund!.refundReference,
          orderId: refund!.orderId,
          status: nextStatus,
        }),
      },
    });
  }, { maxWait: 10000, timeout: 25000 });

  await notifyRefundUpdate({
    orderId: refund.orderId,
    orderNumber: refund.order.orderNumber,
    customerName: refund.order.customerName,
    customerEmail: refund.order.customerEmail,
    amountFormatted: formatKoboAsNaira(refund.amountKobo),
    refundReference: refund.refundReference,
    status: nextStatus,
  });
}

/**
 * Processes Paystack outgoing transfer webhook notifications idempotently.
 */
export async function applyWebhookTransferEvent(eventType: string, data: any) {
  const statusMap: Record<string, string> = {
    "transfer.success": "SUCCESS",
    "transfer.failed": "FAILED",
    "transfer.reversed": "REVERSED",
  };
  const nextStatus = statusMap[eventType];
  if (!nextStatus) return;

  const ref = String(data?.reference || "").trim();
  const code = String(data?.transfer_code || "").trim();
  if (!ref && !code) return;

  const transfer = await prisma.payoutTransfer.findFirst({
    where: {
      OR: [
        ...(ref ? [{ transferReference: ref }] : []),
        ...(code ? [{ paystackTransferCode: code }] : []),
      ],
    },
  });

  if (!transfer) return;

  await prisma.$transaction([
    prisma.payoutTransfer.update({
      where: { id: transfer.id },
      data: {
        status: nextStatus,
        paystackTransferCode: code || transfer.paystackTransferCode,
        completedAt: nextStatus === "SUCCESS" ? new Date() : transfer.completedAt,
        failureReason:
          nextStatus === "FAILED" || nextStatus === "REVERSED"
            ? String(data?.reason || data?.gateway_response || eventType)
            : null,
      },
    }),
    prisma.auditLog.create({
      data: {
        action: `WEBHOOK_${eventType.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`,
        entity: "PayoutTransfer",
        entityId: transfer.id,
        details: JSON.stringify({
          transferReference: transfer.transferReference,
          status: nextStatus,
          amountKobo: transfer.amountKobo.toString(),
        }),
      },
    }),
  ]);

  if (nextStatus === "FAILED" || nextStatus === "REVERSED") {
    await notifyAdminAlert({
      eventType: `TRANSFER_${nextStatus}`,
      subject: `Transfer ${nextStatus}: ${transfer.transferReference}`,
      message: `Outgoing transfer ${transfer.transferReference} (${formatKoboAsNaira(
        transfer.amountKobo
      )}) transitioned to ${nextStatus}.`,
    });
  }
}
