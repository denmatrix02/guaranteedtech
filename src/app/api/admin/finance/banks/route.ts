import { NextResponse } from "next/server";
import { requireAdminSession, FINANCIAL_VIEW_ROLES } from "@/lib/adminAuth";
import { listNigerianBanks } from "@/lib/paystack/client";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdminSession(FINANCIAL_VIEW_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const forceRefresh = searchParams.get("refresh") === "1";
    const result = await listNigerianBanks(forceRefresh);

    return NextResponse.json({
      success: true,
      banks: result.banks,
      cached: result.cached,
      mode: result.mode,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load Nigerian bank directory." },
      { status: 502 }
    );
  }
}
