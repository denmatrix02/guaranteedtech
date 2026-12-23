"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useCart } from "@/context/CartContext";
import { formatNaira } from "@/lib/currency";
import {
  Trash2,
  Plus,
  Minus,
  ArrowRight,
  ShoppingBag,
  ShieldCheck,
  Truck,
  RotateCcw,
} from "lucide-react";

export default function CartPage() {
  const { items, updateQuantity, removeFromCart, clearCart, subtotal, totalItems } = useCart();
  const [deliveryFeeRule, setDeliveryFeeRule] = useState(4500);
  const [freeThresholdRule, setFreeThresholdRule] = useState(500000);

  useEffect(() => {
    fetch("/api/payments/config")
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && data?.delivery) {
          setDeliveryFeeRule(data.delivery.deliveryFeeNaira ?? 4500);
          setFreeThresholdRule(data.delivery.freeDeliveryThresholdNaira ?? 500000);
        }
      })
      .catch(() => {});
  }, []);

  const qualifiesFreeDelivery = subtotal >= freeThresholdRule;
  const estimatedDelivery = qualifiesFreeDelivery ? 0 : deliveryFeeRule;
  const grandTotal = subtotal + estimatedDelivery;

  if (items.length === 0) {
    return (
      <div className="bg-white min-h-[70vh] py-16 border-t border-slate-100">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 text-center space-y-5">
          <div className="w-16 h-16 rounded-full bg-slate-50 border border-slate-100 flex items-center justify-center mx-auto text-slate-400">
            <ShoppingBag className="w-8 h-8 text-[#FFB200]" />
          </div>
          <h1 className="text-xl sm:text-2xl font-light text-slate-800 uppercase tracking-wide">
            Your Cart is Empty
          </h1>
          <p className="text-xs sm:text-sm font-extralight text-slate-500 max-w-md mx-auto">
            You have not added any hardware or accessories to your cart yet. Explore our verified catalog.
          </p>
          <div className="pt-2">
            <Link
              href="/shop"
              className="px-6 min-h-[44px] bg-[#FFB200] hover:bg-[#E6A100] text-slate-950 font-semibold text-xs uppercase tracking-wider rounded-lg inline-flex items-center gap-2 transition-colors"
            >
              Start Shopping <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white min-h-screen pt-6 pb-28 lg:py-10 border-t border-slate-100">
      <div className="max-w-[1240px] mx-auto px-3 sm:px-6">
        <div className="mb-5 sm:mb-8 flex items-end justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-2xl font-light text-slate-800 tracking-wide uppercase">
              Shopping Cart ({totalItems})
            </h1>
            <p className="text-xs font-extralight text-slate-500 mt-0.5">
              Review your selected items and proceed to checkout.
            </p>
          </div>
          <button
            type="button"
            onClick={clearCart}
            className="text-xs font-medium text-red-600 hover:underline min-h-[36px] px-2 flex-shrink-0"
          >
            Clear All
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-start">
          {/* Items List */}
          <div className="lg:col-span-8 bg-white rounded-lg border border-[#EBEBEB] p-3 sm:p-6 space-y-3 sm:space-y-4">
            <div className="hidden sm:flex items-center justify-between pb-3 border-b border-slate-100">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-700">
                Product Details
              </span>
              <span className="text-xs font-light text-slate-400">
                {totalItems} {totalItems === 1 ? "item" : "items"}
              </span>
            </div>

            <div className="space-y-3">
              {items.map((item) => (
                <div
                  key={`${item.productId}-${item.variantId || "default"}`}
                  className="p-3 sm:p-4 rounded-lg bg-white border border-[#EBEBEB] space-y-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="relative w-16 h-16 sm:w-20 sm:h-20 bg-white rounded border border-[#EBEBEB] overflow-hidden flex-shrink-0">
                      <Image
                        src={item.product.imageUrl}
                        alt={item.product.name}
                        fill
                        className="object-contain p-1.5"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/products/${item.product.slug}`}
                          className="font-normal sm:font-light text-xs sm:text-sm text-slate-800 hover:text-amber-600 line-clamp-2 leading-snug"
                        >
                          {item.product.name}
                        </Link>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.productId, item.variantId)}
                          aria-label={`Remove ${item.product.name}`}
                          className="w-9 h-9 -mr-1.5 -mt-1.5 flex items-center justify-center text-slate-400 hover:text-red-600 rounded-full hover:bg-red-50 transition-colors flex-shrink-0"
                        >
                          <Trash2 className="w-4 h-4 stroke-[1.6]" />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="text-[10px] font-mono text-slate-400">{item.product.sku}</span>
                        {item.variant && (
                          <span className="text-[10px] font-light text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                            {item.variant.name}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-light text-slate-500 mt-1 naira-currency">
                        Unit: {formatNaira(item.unitPrice)}
                      </div>
                    </div>
                  </div>

                  {/* Quantity + Line Total Row (never overflows at 320px) */}
                  <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-slate-100">
                    <div className="flex items-center border border-slate-200 rounded-lg bg-white">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        onClick={() => updateQuantity(item.productId, item.quantity - 1, item.variantId)}
                        className="w-10 h-10 flex items-center justify-center hover:bg-slate-50 text-slate-700"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-3 text-xs font-medium text-slate-900 naira-currency">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        onClick={() => updateQuantity(item.productId, item.quantity + 1, item.variantId)}
                        className="w-10 h-10 flex items-center justify-center hover:bg-slate-50 text-slate-700"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="text-right">
                      <span className="block text-[10px] font-light text-slate-400">Item Total</span>
                      <span className="font-semibold text-sm text-[#d99700] naira-currency">
                        {formatNaira(item.totalPrice)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-3 flex flex-wrap justify-between items-center gap-2 text-xs text-slate-500 border-t border-slate-100">
              <Link href="/shop" className="hover:text-amber-600 font-light">
                &larr; Continue Shopping
              </Link>
              <span className="font-light">
                Subtotal: <strong className="text-slate-800 font-medium naira-currency">{formatNaira(subtotal)}</strong>
              </span>
            </div>
          </div>

          {/* Right Summary Card */}
          <div className="lg:col-span-4 bg-white rounded-lg border border-[#EBEBEB] p-4 sm:p-6 space-y-4 lg:sticky lg:top-24">
            <h2 className="text-xs font-medium uppercase tracking-[0.14em] text-slate-800 pb-3 border-b border-slate-100">
              Order Summary
            </h2>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span className="font-light">Items Subtotal</span>
                <span className="font-medium text-slate-800 naira-currency">{formatNaira(subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="font-light">Estimated GIG Delivery</span>
                <span className="font-medium text-slate-800 naira-currency">
                  {estimatedDelivery === 0 ? "FREE" : formatNaira(estimatedDelivery)}
                </span>
              </div>
              {qualifiesFreeDelivery && (
                <div className="p-2.5 bg-emerald-50 text-emerald-800 text-[11px] font-light rounded-lg border border-emerald-200">
                  Free Nationwide Delivery applies on orders of {formatNaira(freeThresholdRule)} or more.
                </div>
              )}
              <div className="pt-3 border-t border-slate-100 flex justify-between items-baseline text-sm">
                <span className="font-medium text-slate-800">Total Payable</span>
                <span className="font-semibold text-lg text-[#d99700] naira-currency">
                  {formatNaira(grandTotal)}
                </span>
              </div>
            </div>

            <Link
              href="/checkout"
              className="w-full min-h-[46px] bg-[#FFB200] hover:bg-[#E6A100] text-slate-950 font-semibold text-xs uppercase tracking-wider rounded-lg transition-colors flex items-center justify-center gap-2"
            >
              Proceed to Checkout <ArrowRight className="w-3.5 h-3.5" />
            </Link>

            <div className="space-y-1.5 pt-2 text-[11px] font-extralight text-slate-500">
              <div className="flex items-center gap-2">
                <Truck className="w-3.5 h-3.5 text-blue-500 flex-shrink-0 stroke-[1.5]" />
                <span>Tracked dispatch with GIG Logistics partner network</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-[#E6A100] flex-shrink-0 stroke-[1.5]" />
                <span>GuaranteedTech Certified Hardware Warranty</span>
              </div>
              <div className="flex items-center gap-2">
                <RotateCcw className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0 stroke-[1.5]" />
                <span>7-Day Replacement Guarantee</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Mobile Checkout Bar */}
      <div className="lg:hidden fixed bottom-16 inset-x-0 z-30 bg-white/95 backdrop-blur-sm border-t border-slate-200 px-3 py-2.5 shadow-lg">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="block text-[10px] font-light text-slate-500">Estimated Total</span>
            <span className="text-base font-semibold text-[#d99700] leading-tight naira-currency">
              {formatNaira(grandTotal)}
            </span>
          </div>
          <Link
            href="/checkout"
            className="min-h-[44px] px-5 bg-[#FFB200] hover:bg-[#E6A100] text-slate-950 font-semibold text-xs uppercase tracking-wider rounded-lg flex items-center gap-1.5 flex-shrink-0"
          >
            Checkout <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
