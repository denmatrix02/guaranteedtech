import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdminSession, FINANCIAL_VIEW_ROLES } from "@/lib/adminAuth";
import { toSafeJson } from "@/lib/money";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdminSession(FINANCIAL_VIEW_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const search = (searchParams.get("q") || "").trim();
    const status = (searchParams.get("status") || "ALL").trim().toUpperCase();
    const fromDate = searchParams.get("from");
    const toDate = searchParams.get("to");

    const where: any = {};
    if (status !== "ALL") {
      where.status = status;
    }

    if (fromDate || toDate) {
      where.createdAt = {};
      if (fromDate) where.createdAt.gte = new Date(fromDate);
      if (toDate) {
        const end = new Date(toDate);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    if (search) {
      where.OR = [
        { reference: { contains: search, mode: "insensitive" } },
        { paystackTransactionId: { contains: search, mode: "insensitive" } },
        { order: { orderNumber: { contains: search, mode: "insensitive" } } },
        { order: { customerEmail: { contains: search, mode: "insensitive" } } },
      ];
    }

    const transactions = await prisma.paymentTransaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 150,
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            customerName: true,
            customerEmail: true,
            status: true,
            paymentStatus: true,
            deliveryMode: true,
            totalAmount: true,
            totalAmountKobo: true,
            needsIntervention: true,
            interventionReason: true,
          },
        },
        refunds: {
          orderBy: { createdAt: "desc" },
        },
      },
    });

    // Attach latest webhook processing status per reference
    const refs = transactions.map((t: any) => t.reference).filter(Boolean);
    const webhooks =
      refs.length > 0
        ? await prisma.paystackWebhookEvent.findMany({
            where: { reference: { in: refs } },
            orderBy: { receivedAt: "desc" },
            select: {
              reference: true,
              eventType: true,
              signatureValid: true,
              processingStatus: true,
              receivedAt: true,
              processedAt: true,
            },
          })
        : [];

    const webhookMap = new Map<string, any>();
    for (const wh of webhooks) {
      if (wh.reference && !webhookMap.has(wh.reference)) {
        webhookMap.set(wh.reference, wh);
      }
    }

    const enriched = transactions.map((tx: any) => ({
      ...tx,
      latestWebhook: webhookMap.get(tx.reference) || null,
    }));

    return NextResponse.json(toSafeJson({ success: true, transactions: enriched }));
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
