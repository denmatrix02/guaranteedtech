import { NextResponse } from "next/server";
import { verifyAndFulfillPaystackPayment } from "@/lib/paystack/fulfillment";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

async function handleVerify(request: Request, rawReference: string | null) {
  const ip = getClientIp(request);
  const rate = checkRateLimit("pay-verify", ip, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { success: false, error: "Too many verification attempts. Please wait briefly." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const reference = (rawReference || "").trim();
  if (!reference || reference.length < 6) {
    return NextResponse.json(
      { success: false, error: "A valid payment transaction reference is required." },
      { status: 400 }
    );
  }

  try {
    const result = await verifyAndFulfillPaystackPayment({
      reference,
      source: "CALLBACK",
    });

    return NextResponse.json(result, {
      status: 200,
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        error: err.message || "Payment verification could not be completed.",
      },
      { status: 400 }
    );
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const reference = searchParams.get("reference") || searchParams.get("trxref");
  return handleVerify(request, reference);
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    return handleVerify(request, body.reference || body.trxref || null);
  } catch {
    return NextResponse.json({ success: false, error: "Invalid verification request." }, { status: 400 });
  }
}
