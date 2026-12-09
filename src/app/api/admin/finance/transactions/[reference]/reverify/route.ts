import { NextResponse } from "next/server";
import { requireAdminSession, FINANCIAL_VIEW_ROLES } from "@/lib/adminAuth";
import { verifyAndFulfillPaystackPayment } from "@/lib/paystack/fulfillment";

export async function POST(
  _request: Request,
  context: { params: Promise<{ reference: string }> }
) {
  const auth = await requireAdminSession(FINANCIAL_VIEW_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { reference } = await context.params;
    const result = await verifyAndFulfillPaystackPayment({
      reference: decodeURIComponent(reference),
      source: "ADMIN_REVERIFY",
      actorUserId: auth.user.userId,
    });

    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to verify Paystack transaction." },
      { status: 400 }
    );
  }
}
