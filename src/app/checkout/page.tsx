"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCart } from "@/context/CartContext";
import { formatNaira } from "@/lib/currency";
import {
  ShieldCheck,
  Truck,
  CheckCircle2,
  Lock,
  AlertCircle,
  CreditCard,
  Loader2,
} from "lucide-react";

export default function CheckoutPage() {
  const router = useRouter();
  const { items, subtotal, clearCart } = useCart();

  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryState, setDeliveryState] = useState("Lagos");
  const [deliveryCity, setDeliveryCity] = useState("Ikeja");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryInstructions, setDeliveryInstructions] = useState("");
  const [deliveryType, setDeliveryType] = useState<"GIG_PICKUP" | "DOORSTEP_DELIVERY">("GIG_PICKUP");
  const [paymentMethod, setPaymentMethod] = useState<"CASH_ON_DELIVERY" | "PAYSTACK">("CASH_ON_DELIVERY");
  const [saveCardConsent, setSaveCardConsent] = useState(false);

  const [deliveryFeeRule, setDeliveryFeeRule] = useState(5000);
  const [freeThresholdRule, setFreeThresholdRule] = useState(1000000);
  const [paystackConfig, setPaystackConfig] = useState<{
    configured: boolean;
    checkoutEnabled: boolean;
    mode: "test" | "live";
    allowedChannels: string[];
    allowSavedCards: boolean;
  }>({
    configured: false,
    checkoutEnabled: false,
    mode: "test",
    allowedChannels: ["card", "bank_transfer", "ussd"],
    allowSavedCards: false,
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isMobileSummaryOpen, setIsMobileSummaryOpen] = useState(false);
  const idempotencyKeyRef = useRef<string>("");

  useEffect(() => {
    idempotencyKeyRef.current = `CHK-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    fetch("/api/payments/config")
      .then((res) => res.json())
      .then((data) => {
        if (data?.success) {
          if (data.paystack) setPaystackConfig(data.paystack);
          if (data.delivery) {
            setDeliveryFeeRule(data.delivery.deliveryFeeNaira ?? 5000);
            setFreeThresholdRule(data.delivery.freeDeliveryThresholdNaira ?? 1000000);
          }
        }
      })
      .catch(() => {});
  }, []);

  const estimatedDelivery = subtotal >= freeThresholdRule ? 0 : deliveryFeeRule;
  const grandTotal = subtotal + estimatedDelivery;

  const nigerianStates = [
    "Abia", "Abuja FCT", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno",
    "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu", "Gombe", "Imo", "Jigawa", "Kaduna",
    "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger", "Ogun", "Ondo",
    "Osun", "Oyo", "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe", "Zamfara",
  ];

  const effectivePaymentMethod =
    deliveryType === "DOORSTEP_DELIVERY" ? "PAYSTACK" : paymentMethod;

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setErrorMessage("");
    setIsSubmitting(true);

    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          customerEmail,
          customerPhone,
          deliveryState,
          deliveryCity,
          deliveryAddress,
          deliveryInstructions,
          deliveryType,
          paymentMethod: effectivePaymentMethod,
          saveAuthorizationConsent: paystackConfig.allowSavedCards ? saveCardConsent : false,
          idempotencyKey: idempotencyKeyRef.current,
          items,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        // Generate fresh idempotency key after explicit validation failure so customer can adjust & resubmit
        idempotencyKeyRef.current = `CHK-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        throw new Error(data.error || "Failed to process checkout.");
      }

      if (data.paymentMethod === "PAYSTACK" && data.authorizationUrl) {
        // Store pending reference locally; cart clears only after server-verified success on /checkout/callback
        try {
          sessionStorage.setItem(
            "gt_pending_paystack_order",
            JSON.stringify({
              orderNumber: data.orderNumber,
              reference: data.reference,
              orderAccessToken: data.orderAccessToken,
            })
          );
        } catch {}
        window.location.href = data.authorizationUrl;
        return;
      }

      // GIG Pickup Pay on Collection created cleanly
      clearCart();
      const tokenQuery = data.orderAccessToken ? `?token=${encodeURIComponent(data.orderAccessToken)}` : "";
      router.push(`/orders/${data.orderNumber}${tokenQuery}`);
    } catch (err: any) {
      setErrorMessage(err.message || "An unexpected error occurred during checkout.");
      setIsSubmitting(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="bg-white min-h-screen py-16 text-center border-t border-slate-100">
        <h2 className="text-xl font-light text-slate-800 uppercase tracking-wide mb-2">
          No items to checkout
        </h2>
        <p className="text-xs font-extralight text-slate-400 mb-6">
          Please add hardware to your cart before proceeding.
        </p>
        <Link
          href="/shop"
          className="px-6 py-2.5 bg-[#FFB200] hover:bg-[#FFA500] text-white font-light text-xs uppercase tracking-wider rounded transition-colors shadow-xs"
        >
          Return to Shop
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-white min-h-screen py-10 border-t border-slate-100">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
        <div className="mb-8">
          <nav className="flex items-center gap-2 text-xs font-light text-slate-400 mb-2">
            <Link href="/" className="hover:text-slate-800 transition-colors">
              Home
            </Link>
            <span>/</span>
            <Link href="/cart" className="hover:text-slate-800 transition-colors">
              Cart
            </Link>
            <span>/</span>
            <span className="text-slate-800 font-normal">Checkout</span>
          </nav>
          <h1 className="text-xl sm:text-2xl font-light text-slate-800 tracking-wide uppercase">
            Secure Checkout
          </h1>
          <p className="text-xs font-extralight text-slate-400 mt-1">
            Complete your delivery details. All totals and payments are independently verified on our server.
          </p>
        </div>

        {errorMessage && (
          <div className="mb-6 p-4 rounded bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span className="font-light">{errorMessage}</span>
          </div>
        )}

        {/* Collapsible Mobile Order Summary */}
        <div className="lg:hidden mb-5 bg-slate-50 border border-slate-200 rounded-lg overflow-hidden">
          <button
            type="button"
            onClick={() => setIsMobileSummaryOpen((prev) => !prev)}
            className="w-full px-4 min-h-[48px] flex items-center justify-between text-xs font-medium text-slate-800"
          >
            <span>
              {isMobileSummaryOpen ? "Hide" : "Show"} Order Summary ({items.reduce((a, b) => a + b.quantity, 0)} items)
            </span>
            <span className="text-sm font-semibold text-[#d99700] naira-currency">
              {formatNaira(grandTotal)}
            </span>
          </button>
          {isMobileSummaryOpen && (
            <div className="px-4 pb-4 pt-2 border-t border-slate-200 space-y-2 text-xs bg-white">
              {items.map((it) => (
                <div key={`${it.productId}-${it.variantId || "mdef"}`} className="flex justify-between gap-2">
                  <span className="text-slate-600 font-light truncate">
                    {it.quantity}x {it.product.name}
                  </span>
                  <span className="font-medium text-slate-800 whitespace-nowrap naira-currency">
                    {formatNaira(it.totalPrice)}
                  </span>
                </div>
              ))}
              <div className="pt-2 border-t border-slate-100 flex justify-between text-slate-600">
                <span className="font-light">Delivery</span>
                <span className="font-medium text-slate-800 naira-currency">
                  {estimatedDelivery === 0 ? "FREE" : formatNaira(estimatedDelivery)}
                </span>
              </div>
            </div>
          )}
        </div>

        <form onSubmit={handleCheckoutSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Left Form: Delivery, Contact & Payment */}
          <div className="lg:col-span-8 space-y-5">
            {/* 1. Contact Information */}
            <div className="bg-white rounded-lg border border-[#EBEBEB] p-4 sm:p-8 space-y-4">
              <h2 className="text-xs font-medium uppercase tracking-[0.14em] text-slate-800 pb-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <span>1. Contact &amp; Identification</span>
                <span className="text-[11px] font-extralight text-slate-400">Guest Checkout</span>
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-light text-slate-600 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    autoComplete="name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Babatunde Adebayo"
                    className="w-full min-h-[44px] p-2.5 bg-white border border-[#EBEBEB] rounded-lg text-base sm:text-xs font-light text-slate-800 focus:outline-none focus:border-[#FFB200]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-light text-slate-600 mb-1">
                    Phone Number (WhatsApp Preferred) *
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="e.g. 0806 715 0130"
                    className="w-full min-h-[44px] p-2.5 bg-white border border-[#EBEBEB] rounded-lg text-base sm:text-xs font-light text-slate-800 focus:outline-none focus:border-[#FFB200]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-light text-slate-600 mb-1">
                    Email Address (For payment receipt &amp; GIG Tracking link) *
                  </label>
                  <input
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    required
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="babatunde@example.com"
                    className="w-full min-h-[44px] p-2.5 bg-white border border-[#EBEBEB] rounded-lg text-base sm:text-xs font-light text-slate-800 focus:outline-none focus:border-[#FFB200]"
                  />
                </div>
              </div>
            </div>

            {/* 2. Delivery Option & Destination */}
            <div className="bg-white rounded-lg border border-[#EBEBEB] p-4 sm:p-8 space-y-5">
              <h2 className="text-xs font-medium uppercase tracking-[0.14em] text-slate-800 pb-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <span>2. Delivery Mode (GIG Logistics)</span>
                <span className="text-[11px] font-light text-blue-600 flex items-center gap-1">
                  <Truck className="w-3 h-3 stroke-[1.5]" /> Nationwide
                </span>
              </h2>

              <div className="space-y-3">
                <label className="block text-xs font-medium text-slate-700">Select Delivery Mode *</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Option 1: GIG Pickup Centre */}
                  <label
                    className={`p-3.5 sm:p-4 rounded-lg border-2 cursor-pointer transition-colors flex flex-col justify-between ${
                      deliveryType === "GIG_PICKUP"
                        ? "border-emerald-500 bg-emerald-50/40"
                        : "border-slate-200 hover:border-slate-300 bg-white"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="deliveryType"
                        checked={deliveryType === "GIG_PICKUP"}
                        onChange={() => {
                          setDeliveryType("GIG_PICKUP");
                          setPaymentMethod("CASH_ON_DELIVERY");
                        }}
                        className="mt-1 text-emerald-600 focus:ring-emerald-500"
                      />
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-xs text-slate-900">GIG Pickup Centre</span>
                          <span className="text-[9px] font-medium bg-emerald-600 text-white px-2 py-0.5 rounded">
                            PAY ON COLLECTION
                          </span>
                        </div>
                        <p className="text-[11px] font-light text-slate-500 mt-1 leading-relaxed">
                          Collect &amp; inspect at your selected GIG station before paying for your order.
                        </p>
                      </div>
                    </div>
                  </label>

                  {/* Option 2: Home / Doorstep Delivery */}
                  <label
                    className={`p-3.5 sm:p-4 rounded-lg border-2 cursor-pointer transition-colors flex flex-col justify-between ${
                      deliveryType === "DOORSTEP_DELIVERY"
                        ? "border-amber-500 bg-amber-50/40"
                        : "border-slate-200 hover:border-slate-300 bg-white"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="deliveryType"
                        checked={deliveryType === "DOORSTEP_DELIVERY"}
                        onChange={() => {
                          setDeliveryType("DOORSTEP_DELIVERY");
                          setPaymentMethod("PAYSTACK");
                        }}
                        className="mt-1 text-amber-600 focus:ring-amber-500"
                      />
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-xs text-slate-900">Home / Office Delivery</span>
                          <span className="text-[9px] font-medium bg-amber-600 text-white px-2 py-0.5 rounded">
                            INSTANT PAYMENT
                          </span>
                        </div>
                        <p className="text-[11px] font-light text-slate-500 mt-1 leading-relaxed">
                          Direct dispatch to your doorstep. Requires upfront online payment via Paystack before dispatch.
                        </p>
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-light text-slate-600 mb-1">Destination State *</label>
                  <select
                    value={deliveryState}
                    onChange={(e) => setDeliveryState(e.target.value)}
                    className="w-full min-h-[44px] p-2.5 bg-white border border-[#EBEBEB] rounded-lg text-base sm:text-xs font-light text-slate-800 focus:outline-none focus:border-[#FFB200]"
                  >
                    {nigerianStates.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-light text-slate-600 mb-1">City / Town / LGA *</label>
                  <input
                    type="text"
                    required
                    value={deliveryCity}
                    onChange={(e) => setDeliveryCity(e.target.value)}
                    placeholder="e.g. Ikeja, Lekki, Wuse 2, Port Harcourt"
                    className="w-full min-h-[44px] p-2.5 bg-white border border-[#EBEBEB] rounded-lg text-base sm:text-xs font-light text-slate-800 focus:outline-none focus:border-[#FFB200]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-light text-slate-600 mb-1">
                    {deliveryType === "GIG_PICKUP"
                      ? "Preferred GIG Pickup Station / Station Landmark *"
                      : "Street Address & House Number (Doorstep Delivery) *"}
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="street-address"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder={
                      deliveryType === "GIG_PICKUP"
                        ? "e.g. GIG Logistics Office, 14 Airport Road or Central Station"
                        : "e.g. 14 Otigba Street, Opposite Tech Plaza"
                    }
                    className="w-full min-h-[44px] p-2.5 bg-white border border-[#EBEBEB] rounded-lg text-base sm:text-xs font-light text-slate-800 focus:outline-none focus:border-[#FFB200]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-light text-slate-600 mb-1">
                    Delivery Instructions / Closest Landmark (Optional)
                  </label>
                  <input
                    type="text"
                    value={deliveryInstructions}
                    onChange={(e) => setDeliveryInstructions(e.target.value)}
                    placeholder="e.g. Call my number on arrival at the security gate"
                    className="w-full min-h-[44px] p-2.5 bg-white border border-[#EBEBEB] rounded-lg text-base sm:text-xs font-light text-slate-800 focus:outline-none focus:border-[#FFB200]"
                  />
                </div>
              </div>
            </div>

            {/* 3. Payment Method */}
            <div className="bg-white rounded-lg border border-[#EBEBEB] p-4 sm:p-8 space-y-4">
              <h2 className="text-xs font-medium uppercase tracking-[0.14em] text-slate-800 pb-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <span>3. Payment Method</span>
                <span
                  className={`text-[10px] px-2.5 py-0.5 rounded font-light border ${
                    effectivePaymentMethod === "CASH_ON_DELIVERY"
                      ? "text-emerald-700 bg-emerald-50 border-emerald-200"
                      : "text-amber-800 bg-amber-50 border-amber-200"
                  }`}
                >
                  {effectivePaymentMethod === "CASH_ON_DELIVERY"
                    ? "Pay on Collection (GIG Station)"
                    : `Paystack Secure Checkout${paystackConfig.mode === "test" ? " (Test Mode)" : ""}`}
                </span>
              </h2>

              {deliveryType === "GIG_PICKUP" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("CASH_ON_DELIVERY")}
                    className={`p-3 rounded border text-left text-xs transition-all cursor-pointer ${
                      paymentMethod === "CASH_ON_DELIVERY"
                        ? "border-emerald-500 bg-emerald-50/40 text-slate-900"
                        : "border-slate-200 text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    <span className="font-medium block">Pay on Collection at GIG Station</span>
                    <span className="text-[11px] font-extralight text-slate-500">
                      Inspect hardware at the GIG centre before paying.
                    </span>
                  </button>

                  {paystackConfig.checkoutEnabled && (
                    <button
                      type="button"
                      onClick={() => setPaymentMethod("PAYSTACK")}
                      className={`p-3 rounded border text-left text-xs transition-all cursor-pointer ${
                        paymentMethod === "PAYSTACK"
                          ? "border-[#FFB200] bg-amber-50/40 text-slate-900"
                          : "border-slate-200 text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      <span className="font-medium block">Pay Now via Paystack (Optional)</span>
                      <span className="text-[11px] font-extralight text-slate-500">
                        Pay online upfront for fast pickup release.
                      </span>
                    </button>
                  )}
                </div>
              )}

              {effectivePaymentMethod === "CASH_ON_DELIVERY" ? (
                <div className="p-4 sm:p-5 rounded-lg border-2 border-emerald-500 bg-emerald-50/30 space-y-3.5">
                  <div className="flex items-start gap-3.5">
                    <div className="p-2.5 rounded-md bg-emerald-100/80 border border-emerald-200 text-emerald-800 flex-shrink-0">
                      <Truck className="w-5 h-5 stroke-[1.5]" />
                    </div>
                    <div className="space-y-1">
                      <h4 className="font-normal text-sm text-slate-900">
                        Pay on Collection at GIG Logistics Pickup Centre
                      </h4>
                      <p className="text-xs font-light text-slate-600 leading-relaxed">
                        Customers choosing delivery to an eligible GIG Logistics pickup centre can pay when collecting
                        and verifying their order at the station counter.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 sm:p-5 rounded-lg border-2 border-[#FFB200] bg-amber-50/30 space-y-3.5">
                  <div className="flex items-start gap-3.5">
                    <div className="p-2.5 rounded-md bg-amber-100/80 border border-amber-200 text-amber-800 flex-shrink-0">
                      <CreditCard className="w-5 h-5 stroke-[1.5]" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-normal text-sm text-slate-900">
                          Paystack Encrypted Payment Gateway (NGN)
                        </h4>
                        <span className="text-[10px] font-light bg-slate-900 text-[#FFB200] px-2 py-0.5 rounded-full">
                          Instant Verification
                        </span>
                      </div>
                      <p className="text-xs font-light text-slate-600 leading-relaxed">
                        You will be redirected to Paystack&apos;s secure checkout to pay in Nigerian Naira (₦) via{" "}
                        {paystackConfig.allowedChannels
                          .map((c) => c.replace(/_/g, " ").toUpperCase())
                          .join(", ")}
                        . Your order is verified automatically upon return.
                      </p>
                    </div>
                  </div>

                  {!paystackConfig.checkoutEnabled && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-700 font-light">
                      Online Paystack checkout is not currently enabled on this environment. Please contact support or
                      select GIG Pickup Pay on Collection.
                    </div>
                  )}

                  {paystackConfig.allowSavedCards && (
                    <label className="flex items-start gap-2 pt-2 border-t border-amber-200/70 text-[11px] text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveCardConsent}
                        onChange={(e) => setSaveCardConsent(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-[#FFB200]"
                      />
                      <span>
                        Save my Paystack card authorization token for future Guaranteed Tech purchases (optional; you may
                        withdraw consent at any time; card PAN/CVV/PIN are never stored).
                      </span>
                    </label>
                  )}

                  <div className="pt-2 border-t border-amber-100 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px] font-light text-slate-600">
                    <div className="flex items-center gap-2 bg-white/90 p-2.5 rounded border border-amber-100">
                      <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 flex-shrink-0 stroke-[1.5]" />
                      <span>Server-verified NGN kobo pricing</span>
                    </div>
                    <div className="flex items-center gap-2 bg-white/90 p-2.5 rounded border border-amber-100">
                      <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 flex-shrink-0 stroke-[1.5]" />
                      <span>15-min stock hold during checkout</span>
                    </div>
                    <div className="flex items-center gap-2 bg-white/90 p-2.5 rounded border border-amber-100">
                      <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 flex-shrink-0 stroke-[1.5]" />
                      <span>Instant GIG dispatch upon verification</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Summary Sidebar */}
          <div className="lg:col-span-4 bg-white rounded-lg border border-[#EBEBEB] p-4 sm:p-6 space-y-5 lg:sticky lg:top-28">
            <h2 className="text-xs font-normal uppercase tracking-[0.16em] text-slate-800 pb-3 border-b border-slate-100">
              Review &amp; Place Order
            </h2>

            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {items.map((it) => (
                <div key={`${it.productId}-${it.variantId || "def"}`} className="flex justify-between text-xs py-1">
                  <span className="text-slate-600 font-light line-clamp-1 pr-2">
                    {it.quantity}x {it.product.name}
                  </span>
                  <span className="font-normal text-slate-800 whitespace-nowrap">{formatNaira(it.totalPrice)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-100 text-xs">
              <div className="flex justify-between text-slate-600">
                <span className="font-light">Subtotal:</span>
                <span className="font-normal text-slate-800">{formatNaira(subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="font-light">
                  {deliveryType === "GIG_PICKUP" ? "GIG Station Delivery:" : "Doorstep Express Delivery:"}
                </span>
                <span className="font-normal text-slate-800">
                  {estimatedDelivery === 0 ? "FREE" : formatNaira(estimatedDelivery)}
                </span>
              </div>
              <div className="pt-3 border-t border-slate-100 flex justify-between text-sm">
                <span className="font-light text-slate-800">
                  {effectivePaymentMethod === "CASH_ON_DELIVERY"
                    ? "Total Due on Collection:"
                    : "Final Payable Amount:"}
                </span>
                <span className="font-normal text-lg text-[#FFB200]">{formatNaira(grandTotal)}</span>
              </div>
            </div>

            <div
              className={`p-3 rounded border text-xs font-light flex items-start gap-2 leading-relaxed ${
                effectivePaymentMethod === "CASH_ON_DELIVERY"
                  ? "bg-emerald-50/70 border-emerald-200 text-emerald-950"
                  : "bg-amber-50/70 border-amber-200 text-amber-950"
              }`}
            >
              <ShieldCheck
                className={`w-4 h-4 flex-shrink-0 mt-0.5 stroke-[1.5] ${
                  effectivePaymentMethod === "CASH_ON_DELIVERY" ? "text-emerald-700" : "text-amber-700"
                }`}
              />
              <div>
                <strong className="font-normal block">
                  {effectivePaymentMethod === "CASH_ON_DELIVERY"
                    ? "Payment on Collection"
                    : "Upfront Payment Before Dispatch"}
                </strong>
                {effectivePaymentMethod === "CASH_ON_DELIVERY"
                  ? "Pay only when your package arrives at the GIG Logistics Station."
                  : "Proceed to Paystack to complete payment securely before dispatch."}
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || (effectivePaymentMethod === "PAYSTACK" && !paystackConfig.checkoutEnabled)}
              className="w-full min-h-[48px] bg-[#FFB200] hover:bg-[#E6A100] disabled:opacity-60 text-slate-950 font-semibold text-xs uppercase tracking-wider rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>
                    {effectivePaymentMethod === "PAYSTACK" ? "Connecting to Paystack..." : "Confirming Order..."}
                  </span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>
                    {effectivePaymentMethod === "CASH_ON_DELIVERY"
                      ? "Confirm Order (Pay on Collection)"
                      : `Pay ${formatNaira(grandTotal)} with Paystack`}
                  </span>
                </>
              )}
            </button>

            <div className="text-[10px] font-extralight text-slate-400 text-center leading-relaxed">
              By placing your order, you agree to GuaranteedTech{" "}
              <Link href="/terms" className="underline hover:text-slate-600">
                Terms of Service
              </Link>
              ,{" "}
              <Link href="/returns" className="underline hover:text-slate-600">
                Return Policy
              </Link>
              , and GIG Logistics fulfillment policies.
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
