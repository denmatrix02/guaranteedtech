"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ShoppingCart, Heart, MessageSquare, Check } from "lucide-react";
import { formatNaira } from "@/lib/currency";
import { useCart } from "@/context/CartContext";

export interface ProductCardProps {
  product: {
    id: string;
    name: string;
    slug: string;
    sku: string;
    condition: string;
    conditionDetails?: string | null;
    basePrice: number;
    comparePrice?: number | null;
    discountPercent?: number | null;
    availabilityStatus: string;
    stockQuantity: number;
    warrantyMonths?: number;
    warrantyDetails?: string | null;
    images: { url: string; altText?: string | null }[];
    brand?: { name: string; slug: string } | null;
    series?: string | null;
    intendedUsage?: string | null;
  };
  recommendationReason?: {
    badge: string;
    explanation: string;
  };
  onAddToCart?: (productId: string) => void;
}

export function ProductCard({ product, recommendationReason, onAddToCart }: ProductCardProps) {
  const { addToCart } = useCart();
  const [isAdded, setIsAdded] = useState(false);

  const primaryImage = product.images?.[0]?.url || "https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?w=600&q=80";
  const isOutOfStock = product.stockQuantity <= 0 || product.availabilityStatus === "OUT_OF_STOCK";

  // WhatsApp Enquiry Link
  const storePhone = "2348067150130";
  const whatsappText = encodeURIComponent(
    `Hello GuaranteedTech, I'm interested in the ${product.name} (SKU: ${product.sku}) listed for ${formatNaira(product.basePrice)}. Please confirm availability and specs.`
  );
  const whatsappUrl = `https://wa.me/${storePhone}?text=${whatsappText}`;

  const handleAddToCart = () => {
    if (isOutOfStock) return;
    addToCart({
      productId: product.id,
      variantId: null,
      product: {
        id: product.id,
        name: product.name,
        slug: product.slug,
        basePrice: product.basePrice,
        comparePrice: product.comparePrice,
        imageUrl: primaryImage,
        sku: product.sku,
        condition: product.condition,
      },
      variant: null,
      quantity: 1,
      unitPrice: product.basePrice,
      totalPrice: product.basePrice,
    });
    if (onAddToCart) onAddToCart(product.id);
    setIsAdded(true);
    setTimeout(() => setIsAdded(false), 2000);
  };

  return (
    <div className="group relative flex flex-col bg-white rounded-lg border border-[#EBEBEB] hover:border-[#FFB200] hover:shadow-sm transition-all duration-200 overflow-hidden h-full">
      {/* Intelligent Recommendation Badge (if shown in alternative fallback) */}
      {recommendationReason && (
        <div className="bg-[#FFB200] text-slate-950 px-2.5 sm:px-3 py-1 text-[10px] sm:text-xs font-medium flex items-center justify-between gap-1 border-b border-amber-400">
          <span className="flex items-center gap-1 min-w-0 truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-900 flex-shrink-0"></span>
            <span className="truncate">{recommendationReason.badge}</span>
          </span>
          <span className="hidden sm:inline text-[10px] font-light opacity-90 flex-shrink-0">Smart Alternative</span>
        </div>
      )}

      {/* Badges Bar (Discount) */}
      <div className="absolute top-2 left-2 z-10 flex flex-col gap-1 pointer-events-none">
        {product.discountPercent && product.discountPercent > 0 ? (
          <span className="bg-red-600 text-white font-medium text-[9px] sm:text-[10px] tracking-wide px-1.5 sm:px-2 py-0.5 rounded shadow-sm">
            -{product.discountPercent}%
          </span>
        ) : null}
      </div>

      {/* Image Container with 4:3 Aspect Ratio */}
      <Link
        href={`/products/${product.slug}`}
        className="block relative aspect-[4/3] w-full bg-white p-2 sm:p-4 overflow-hidden border-b border-slate-50"
      >
        <Image
          src={primaryImage}
          alt={product.name}
          fill
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
          className="object-contain p-1 sm:p-2 group-hover:scale-105 transition-transform duration-300"
          loading="lazy"
        />
      </Link>

      {/* Product Details */}
      <div className="p-2.5 sm:p-4 flex flex-col flex-1 min-w-0">
        {/* Brand & SKU */}
        <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px] text-slate-400 mb-1 min-w-0">
          <span className="font-light uppercase tracking-wider text-slate-500 truncate">
            {product.brand?.name || "GuaranteedTech"}
          </span>
          <span className="hidden sm:inline font-mono text-[10px] text-slate-300 flex-shrink-0 truncate max-w-[90px]">
            {product.sku}
          </span>
        </div>

        {/* Product Title */}
        <Link href={`/products/${product.slug}`} className="mb-1.5 sm:mb-2">
          <h3 className="font-normal sm:font-light text-slate-800 line-clamp-2 hover:text-amber-600 transition-colors text-xs sm:text-sm leading-snug min-h-[2.5em]">
            {product.name}
          </h3>
        </Link>

        {/* Recommendation explanation note */}
        {recommendationReason && (
          <p className="hidden sm:block text-[11px] font-extralight text-amber-800 bg-amber-50/70 rounded p-1.5 mb-2 border border-amber-100">
            {recommendationReason.explanation}
          </p>
        )}

        {/* Stock Indicator */}
        <div className="flex items-center gap-1.5 mb-2 sm:mb-3">
          {isOutOfStock ? (
            <span className="inline-flex items-center gap-1 text-slate-600 bg-slate-100 px-1.5 sm:px-2 py-0.5 rounded text-[10px] font-light">
              Out of Stock
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-1.5 sm:px-2 py-0.5 rounded text-[10px] font-light">
              <Check className="w-2.5 h-2.5 text-emerald-600 flex-shrink-0" />
              In Stock
            </span>
          )}
        </div>

        {/* Pricing */}
        <div className="mt-auto pt-2 border-t border-slate-100">
          <div className="text-sm sm:text-base font-medium text-[#d99700] tracking-tight naira-currency">
            {formatNaira(product.basePrice)}
          </div>
          {product.comparePrice && product.comparePrice > product.basePrice && (
            <div className="text-[10px] sm:text-[11px] font-light text-slate-400 line-through naira-currency">
              {formatNaira(product.comparePrice)}
            </div>
          )}
        </div>

        {/* Action Buttons: Full-width Add to Cart + compact WhatsApp icon */}
        <div className="mt-2.5 flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={handleAddToCart}
            disabled={isOutOfStock}
            className={`flex-1 min-w-0 flex items-center justify-center gap-1 sm:gap-1.5 min-h-[38px] sm:min-h-[42px] px-2 sm:px-3 rounded font-medium sm:font-light text-[11px] sm:text-xs uppercase tracking-wide transition-colors ${
              isOutOfStock
                ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                : isAdded
                ? "bg-emerald-600 text-white"
                : "bg-[#FFB200] hover:bg-[#E6A100] text-slate-950 cursor-pointer"
            }`}
          >
            {isAdded ? (
              <>
                <Check className="w-3.5 h-3.5 stroke-[2] flex-shrink-0" />
                <span className="truncate">Added</span>
              </>
            ) : (
              <>
                <ShoppingCart className="w-3.5 h-3.5 flex-shrink-0" />
                <span className="truncate">{isOutOfStock ? "Sold Out" : "Add"}</span>
                {!isOutOfStock && <span className="hidden sm:inline">to Cart</span>}
              </>
            )}
          </button>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Chat on WhatsApp about ${product.name}`}
            title="Chat on WhatsApp about this item"
            className="w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] flex-shrink-0 flex items-center justify-center rounded border border-emerald-500/40 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-600 hover:text-white transition-colors"
          >
            <MessageSquare className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
