"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCart } from "@/context/CartContext";
import { formatNaira } from "@/lib/currency";
import {
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  ArrowRight,
  RefreshCw,
} from "lucide-react";

function CallbackVerifierContent() {
  const searchParams = useSearchParams();
  const { clearCart } = useCart();

  const refFromUrl = searchParams.get("reference") || searchParams.get("trxref") || "";

  const [state, setState] = useState<"verifying" | "success" | "pending" | "failed">("verifying");
  const [result, setResult] = useState<any>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [isRetrying, setIsRetrying] = useState(false);

  const verifyReference = useCallback(
    async (reference: string) => {
      if (!reference) {
        setState("failed");
        setErrorMessage("Missing Paystack transaction reference in callback URL.");
        return;
      }

      setState("verifying");
      setErrorMessage("");

      try {
        const res = await fetch(`/api/payments/verify?reference=${encodeURIComponent(reference)}`, {
          cache: "no-store",
        });
        const data = await res.json();

        if (!res.ok) {
          setState("failed");
          setErrorMessage(data.error || "Unable to verify payment with Paystack.");
          return;
        }

        setResult(data);

        if (data.success && data.paymentStatus === "SUCCESSFUL") {
          setState("success");
          clearCart();
          try {
            sessionStorage.removeItem("gt_pending_paystack_order");
          } catch {}
        } else if (data.paymentStatus === "PROCESSING" || data.paymentStatus === "PENDING") {
          setState("pending");
        } else {
          setState("failed");
          setErrorMessage(data.message || `Payment status: ${data.paymentStatus}`);
        }
      } catch (err: any) {
        setState("failed");
        setErrorMessage(err.message || "Network error while verifying payment.");
      }
    },
    [clearCart]
  );

  useEffect(() => {
    let targetRef = refFromUrl;
    if (!targetRef) {
      try {
        const saved = sessionStorage.getItem("gt_pending_paystack_order");
        if (saved) targetRef = JSON.parse(saved).reference || "";
      } catch {}
    }
    verifyReference(targetRef);
  }, [refFromUrl, verifyReference]);

  const handleRetryPaystack = async () => {
    if (!result?.orderNumber || isRetrying) return;
    setIsRetrying(true);
    try {
      let token = "";
      try {
        const saved = sessionStorage.getItem("gt_pending_paystack_order");
        if (saved) token = JSON.parse(saved).orderAccessToken || "";
      } catch {}

      const res = await fetch("/api/payments/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber: result.orderNumber, orderAccessToken: token }),
      });
      const data = await res.json();
      if (res.ok && data.authorizationUrl) {
        window.location.href = data.authorizationUrl;
        return;
      }
      setErrorMessage(data.error || "Could not restart Paystack session.");
    } catch (err: any) {
      setErrorMessage(err.message || "Retry failed.");
    } finally {
      setIsRetrying(false);
    }
  };

  return (
    <div className="bg-white min-h-[70vh] py-16 border-t border-slate-100 flex items-center justify-center px-4">
      <div className="max-w-lg w-full bg-white rounded border border-[#EBEBEB] p-8 text-center space-y-5">
        {state === "verifying" && (
          <>
            <Loader2 className="w-10 h-10 text-[#FFB200] animate-spin mx-auto stroke-[1.5]" />
            <h1 className="text-xl font-light text-slate-800 uppercase tracking-wide">
              Verifying Your Payment
            </h1>
            <p className="text-xs font-extralight text-slate-500 leading-relaxed">
              Confirming settlement directly with Paystack servers. Please do not close this window.
            </p>
          </>
        )}

        {state === "success" && (
          <>
            <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8 stroke-[1.5]" />
            </div>
            <div>
              <span className="text-[11px] font-light uppercase tracking-[0.18em] text-[#FFB200]">
                Paystack Payment Verified
              </span>
              <h1 className="text-2xl font-light text-slate-800 uppercase tracking-wide mt-1">
                Payment Successful
              </h1>
              <p className="text-xs font-extralight text-slate-500 mt-2 leading-relaxed">
                Order <strong className="font-mono text-slate-800">{result?.orderNumber}</strong> is confirmed
                {result?.amountKobo ? ` for ${formatNaira(result.amountKobo / 100)}` : ""}.
              </p>
              {result?.needsIntervention && (
                <p className="mt-3 p-3 rounded bg-amber-50 border border-amber-200 text-[11px] text-amber-900 font-light">
                  Your payment succeeded and is protected. Our stock desk is reviewing item allocation and will reach out
                  promptly.
                </p>
              )}
            </div>

            <div className="bg-slate-50 border border-slate-100 rounded p-4 text-xs text-left space-y-1.5 text-slate-600">
              <div className="flex justify-between gap-2">
                <span className="font-extralight shrink-0">Paystack Reference:</span>
                <span className="font-mono text-slate-800 break-all text-right">{result?.reference}</span>
              </div>
              {result?.channel && (
                <div className="flex justify-between gap-2">
                  <span className="font-extralight shrink-0">Payment Channel:</span>
                  <span className="uppercase text-slate-800 text-right">{result.channel}</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="font-extralight shrink-0">Order Status:</span>
                <span className="text-emerald-700 font-normal text-right">{result?.orderStatus}</span>
              </div>
            </div>

            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Link
                href={`/orders/${result?.orderNumber}`}
                className="px-6 py-2.5 bg-[#FFB200] hover:bg-[#FFA500] text-slate-950 text-xs font-normal uppercase tracking-wider rounded inline-flex items-center gap-2 transition-colors"
              >
                <span>View Order Receipt</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                href="/shop"
                className="px-5 py-2.5 border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-light uppercase tracking-wider rounded transition-colors"
              >
                Continue Shopping
              </Link>
            </div>
          </>
        )}

        {state === "pending" && (
          <>
            <div className="w-14 h-14 rounded-full bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
              <Clock className="w-8 h-8 stroke-[1.5]" />
            </div>
            <h1 className="text-xl font-light text-slate-800 uppercase tracking-wide">
              Payment Processing
            </h1>
            <p className="text-xs font-extralight text-slate-500 leading-relaxed">
              Your transaction (<span className="font-mono break-all">{result?.reference || refFromUrl}</span>) is still awaiting
              final bank/gateway confirmation. Once Paystack confirms, your order updates automatically.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => verifyReference(result?.reference || refFromUrl)}
                className="px-5 py-2.5 bg-slate-900 text-white text-xs font-light uppercase tracking-wider rounded inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Re-Check Status
              </button>
              {result?.orderNumber && (
                <Link
                  href={`/orders/${result.orderNumber}`}
                  className="px-5 py-2.5 border border-slate-200 text-slate-700 text-xs font-light uppercase tracking-wider rounded"
                >
                  Open Order Page
                </Link>
              )}
            </div>
          </>
        )}

        {state === "failed" && (
          <>
            <div className="w-14 h-14 rounded-full bg-red-50 border border-red-200 text-red-600 flex items-center justify-center mx-auto">
              <XCircle className="w-8 h-8 stroke-[1.5]" />
            </div>
            <h1 className="text-xl font-light text-slate-800 uppercase tracking-wide">
              Payment Not Confirmed
            </h1>
            <p className="text-xs font-light text-red-600 leading-relaxed">
              {errorMessage || "The payment could not be verified as successful."}
            </p>
            <p className="text-[11px] font-extralight text-slate-400">
              Your cart has been preserved. No order will be dispatched unless payment is verified.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              {result?.orderNumber && (
                <button
                  type="button"
                  onClick={handleRetryPaystack}
                  disabled={isRetrying}
                  className="px-5 py-2.5 bg-[#FFB200] hover:bg-[#FFA500] text-slate-950 text-xs font-normal uppercase tracking-wider rounded cursor-pointer"
                >
                  {isRetrying ? "Initializing..." : "Retry Paystack Payment"}
                </button>
              )}
              <Link
                href="/checkout"
                className="px-5 py-2.5 border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-light uppercase tracking-wider rounded"
              >
                Return to Checkout
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function CheckoutCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-[#FFB200] animate-spin" />
        </div>
      }
    >
      <CallbackVerifierContent />
    </Suspense>
  );
}
