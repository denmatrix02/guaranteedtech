"use client";

import React, { useState } from "react";
import { CreditCard, Loader2, AlertCircle } from "lucide-react";

export function PayNowRetryButton({
  orderNumber,
  token,
  amountFormatted,
}: {
  orderNumber: string;
  token?: string;
  amountFormatted: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handlePayNow = async () => {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/payments/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber, orderAccessToken: token || "" }),
      });
      const data = await res.json();
      if (!res.ok || !data.authorizationUrl) {
        throw new Error(data.error || "Unable to initialize Paystack payment.");
      }
      window.location.href = data.authorizationUrl;
    } catch (err: any) {
      setError(err.message || "Payment initialization failed.");
      setLoading(false);
    }
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handlePayNow}
        disabled={loading}
        className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FFB200] hover:bg-[#FFA500] disabled:opacity-60 text-slate-950 font-normal text-xs uppercase tracking-wider rounded transition-colors cursor-pointer"
      >
        {loading ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Redirecting to Paystack...</span>
          </>
        ) : (
          <>
            <CreditCard className="w-3.5 h-3.5" />
            <span>Pay {amountFormatted} Now via Paystack</span>
          </>
        )}
      </button>
      {error && (
        <div className="text-[11px] text-red-600 flex items-center gap-1.5 font-light">
          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
