import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdminSession, FINANCIAL_VIEW_ROLES } from "@/lib/adminAuth";
import { getPaystackMode, getPublicPaystackConfig } from "@/lib/env";
import { getPaystackOperationalSettings } from "@/lib/paystack/settings";
import { koboToNaira, toSafeJson } from "@/lib/money";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminSession(FINANCIAL_VIEW_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const [
      transactions,
      refunds,
      transfers,
      webhookEvents,
      opsConfig,
    ] = await Promise.all([
      prisma.paymentTransaction.findMany({
        orderBy: { createdAt: "desc" },
        take: 250,
        include: {
          order: {
            select: { orderNumber: true, customerName: true, customerEmail: true, status: true, deliveryMode: true },
          },
        },
      }),
      prisma.refundTransaction.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.payoutTransfer.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.paystackWebhookEvent.findMany({
        orderBy: { receivedAt: "desc" },
        take: 25,
      }),
      getPaystackOperationalSettings(),
    ]);

    let grossConfirmedKobo = BigInt(0);
    let pendingPaymentsKobo = BigInt(0);
    let failedPaymentsKobo = BigInt(0);
    let confirmedCount = 0;
    let pendingCount = 0;
    let failedCount = 0;

    const channelMap = new Map<string, { channel: string; count: number; amountKobo: bigint }>();

    for (const tx of transactions) {
      const kobo = tx.amountKobo > BigInt(0) ? tx.amountKobo : BigInt(Math.round(tx.amount * 100));
      if (
        tx.status === "SUCCESSFUL" ||
        tx.status === "REFUNDED" ||
        tx.status === "PARTIALLY_REFUNDED"
      ) {
        grossConfirmedKobo += kobo;
        confirmedCount += 1;

        const ch = (tx.channel || "unknown").toLowerCase();
        const prev = channelMap.get(ch) || { channel: ch, count: 0, amountKobo: BigInt(0) };
        prev.count += 1;
        prev.amountKobo += kobo;
        channelMap.set(ch, prev);
      } else if (tx.status === "PENDING" || tx.status === "PROCESSING") {
        pendingPaymentsKobo += kobo;
        pendingCount += 1;
      } else if (tx.status === "FAILED" || tx.status === "ABANDONED" || tx.status === "REVERSED") {
        failedPaymentsKobo += kobo;
        failedCount += 1;
      }
    }

    let totalRefundedKobo = BigInt(0);
    let pendingRefundsKobo = BigInt(0);
    for (const rf of refunds) {
      if (rf.status === "PROCESSED") {
        totalRefundedKobo += rf.amountKobo;
      } else if (rf.status === "PENDING" || rf.status === "PROCESSING") {
        pendingRefundsKobo += rf.amountKobo;
      }
    }

    let successfulTransfersKobo = BigInt(0);
    let pendingTransfersKobo = BigInt(0);
    for (const tr of transfers) {
      if (tr.status === "SUCCESS") {
        successfulTransfersKobo += tr.amountKobo;
      } else if (tr.status === "PENDING" || tr.status === "AWAITING_APPROVAL") {
        pendingTransfersKobo += tr.amountKobo;
      }
    }

    const netVerifiedRevenueKobo = grossConfirmedKobo - totalRefundedKobo;
    const publicCfg = getPublicPaystackConfig();

    return NextResponse.json(
      toSafeJson({
        success: true,
        environment: {
          mode: getPaystackMode(),
          publicKeyConfigured: publicCfg.configured,
          checkoutEnabled: opsConfig.checkoutEnabled,
          transfersEnabled: opsConfig.transfersEnabled,
        },
        summary: {
          grossConfirmedKobo,
          grossConfirmedNaira: koboToNaira(grossConfirmedKobo),
          netVerifiedRevenueKobo,
          netVerifiedRevenueNaira: koboToNaira(netVerifiedRevenueKobo),
          confirmedCount,
          pendingPaymentsKobo,
          pendingPaymentsNaira: koboToNaira(pendingPaymentsKobo),
          pendingCount,
          failedPaymentsKobo,
          failedPaymentsNaira: koboToNaira(failedPaymentsKobo),
          failedCount,
          totalRefundedKobo,
          totalRefundedNaira: koboToNaira(totalRefundedKobo),
          pendingRefundsKobo,
          pendingRefundsNaira: koboToNaira(pendingRefundsKobo),
          successfulTransfersKobo,
          successfulTransfersNaira: koboToNaira(successfulTransfersKobo),
          pendingTransfersKobo,
          pendingTransfersNaira: koboToNaira(pendingTransfersKobo),
        },
        channelBreakdown: Array.from(channelMap.values()).map((c) => ({
          channel: c.channel,
          count: c.count,
          amountKobo: c.amountKobo,
          amountNaira: koboToNaira(c.amountKobo),
        })),
        recentTransactions: transactions.slice(0, 15),
        recentWebhooks: webhookEvents.slice(0, 10),
      })
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
