"use client";

import React, { useState } from "react";
import { Send, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";

export function SourcingRequestForm({ requestedProduct }: { requestedProduct: string }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    setStatus("submitting");
    setMessage("");

    try {
      const res = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enquiryType: "PRODUCT_SOURCING",
          requestedProduct,
          name: name.trim(),
          phone: phone.trim(),
          message: notes.trim() || `Sourcing request for "${requestedProduct}" submitted from search page.`,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success === false) {
        throw new Error(data?.error || "Could not submit your request. Please try WhatsApp instead.");
      }
      setStatus("success");
      setMessage("Request received! Our procurement team will contact you within 2 business hours.");
      setName("");
      setPhone("");
      setNotes("");
    } catch (err: any) {
      setStatus("error");
      setMessage(err?.message || "Submission failed. Please try again.");
    }
  };

  if (status === "success") {
    return (
      <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-2.5 text-left">
        <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" />
        <div className="text-xs leading-relaxed">
          <p className="font-medium">Sourcing Request Submitted</p>
          <p className="font-light text-emerald-800 mt-0.5">{message}</p>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 pt-2">
      {status === "error" && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{message}</span>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <input
          type="text"
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your Full Name"
          required
          autoComplete="name"
          className="min-h-[44px] px-3.5 py-2.5 bg-white border border-[#EBEBEB] rounded-lg text-base sm:text-xs font-light text-slate-800 focus:outline-none focus:border-[#FFB200]"
        />
        <input
          type="tel"
          name="phone"
          inputMode="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="WhatsApp Phone Number"
          required
          autoComplete="tel"
          className="min-h-[44px] px-3.5 py-2.5 bg-white border border-[#EBEBEB] rounded-lg text-base sm:text-xs font-light text-slate-800 focus:outline-none focus:border-[#FFB200]"
        />
      </div>
      <input
        type="text"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Preferred specs or budget (optional)"
        className="w-full min-h-[44px] px-3.5 py-2.5 bg-white border border-[#EBEBEB] rounded-lg text-base sm:text-xs font-light text-slate-800 focus:outline-none focus:border-[#FFB200]"
      />
      <button
        type="submit"
        disabled={status === "submitting"}
        className="w-full min-h-[44px] bg-[#FFB200] hover:bg-[#E6A100] disabled:opacity-60 text-slate-950 font-semibold text-xs uppercase tracking-wider rounded-lg transition-colors flex items-center justify-center gap-1.5"
      >
        {status === "submitting" ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Submitting...
          </>
        ) : (
          <>
            <Send className="w-3.5 h-3.5" /> Submit Sourcing Request
          </>
        )}
      </button>
    </form>
  );
}
