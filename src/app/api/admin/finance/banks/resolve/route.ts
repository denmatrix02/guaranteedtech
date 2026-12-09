import { NextResponse } from "next/server";
import { requireAdminSession, FINANCIAL_VIEW_ROLES } from "@/lib/adminAuth";
import { resolveBankAccount } from "@/lib/paystack/client";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export async function POST(request: Request) {
  const auth = await requireAdminSession(FINANCIAL_VIEW_ROLES);
  if (!auth.ok) return auth.response;

  const ip = getClientIp(request);
  const rate = checkRateLimit("bank-resolve", `${auth.user.userId}:${ip}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { success: false, error: "Too many bank resolution requests. Please pause briefly." },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const accountNumber = String(body.accountNumber || "").replace(/\D/g, "");
    const bankCode = String(body.bankCode || "").trim();

    if (accountNumber.length !== 10 || !bankCode) {
      return NextResponse.json(
        { success: false, error: "Please select a bank and enter a valid 10-digit NUBAN account number." },
        { status: 400 }
      );
    }

    const res = await resolveBankAccount(accountNumber, bankCode);
    if (!res.ok || !res.payload?.data?.account_name) {
      return NextResponse.json(
        {
          success: false,
          error: res.payload?.message || "Account number could not be resolved for the selected bank.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      verified: true,
      accountName: res.payload.data.account_name,
      bankCode,
      maskedAccountNumber: `******${accountNumber.slice(-4)}`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Bank account resolution failed." },
      { status: 400 }
    );
  }
}
