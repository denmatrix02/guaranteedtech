"use client";

import React, { useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCart } from "@/context/CartContext";
import { formatNaira } from "@/lib/currency";
import {
  ShoppingCart,
  Zap,
  MessageSquare,
  ShieldCheck,
  Truck,
  RotateCcw,
  Plus,
  Minus,
  Check,
} from "lucide-react";

export function ProductDetailClient({ product }: { product: any }) {
  const router = useRouter();
  const { addToCart } = useCart();

  const galleryImages: { id?: string; url: string; altText?: string | null }[] =
    product.images && product.images.length > 0
      ? product.images
      : [
          {
            id: "fallback",
            url: "https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?w=800&q=80",
            altText: product.name,
          },
        ];

  const [activeIndex, setActiveIndex] = useState(0);
  const mobileGalleryRef = useRef<HTMLDivElement | null>(null);
  const selectedImage = galleryImages[activeIndex]?.url || galleryImages[0].url;

  const defaultVariant =
    product.variants?.find((v: any) => v.isDefault) || product.variants?.[0] || null;
  const [selectedVariant, setSelectedVariant] = useState<any>(defaultVariant);
  const [quantity, setQuantity] = useState(1);
  const [isAdded, setIsAdded] = useState(false);

  const currentPrice = product.basePrice + (selectedVariant?.priceAdjustment || 0);
  const isOutOfStock = product.stockQuantity <= 0 || product.availabilityStatus === "OUT_OF_STOCK";
  const isLowStock =
    !isOutOfStock &&
    (product.availabilityStatus === "LOW_STOCK" ||
      product.stockQuantity <= (product.lowStockThreshold || 3));

  const whatsappText = encodeURIComponent(
    `Hello GuaranteedTech, I'm interested in the ${product.name} (SKU: ${product.sku}${selectedVariant ? ` - ${selectedVariant.name}` : ""}) listed at ${formatNaira(currentPrice)} on your website. Please confirm availability and shipping details.`
  );
  const whatsappUrl = `https://wa.me/2348067150130?text=${whatsappText}`;

  const selectGalleryIndex = (idx: number) => {
    setActiveIndex(idx);
    if (mobileGalleryRef.current) {
      mobileGalleryRef.current.scrollTo({
        left: idx * mobileGalleryRef.current.clientWidth,
        behavior: "smooth",
      });
    }
  };

  const handleMobileGalleryScroll = () => {
    const el = mobileGalleryRef.current;
    if (!el || el.clientWidth <= 0) return;
    const nextIdx = Math.round(el.scrollLeft / el.clientWidth);
    if (nextIdx >= 0 && nextIdx < galleryImages.length && nextIdx !== activeIndex) {
      setActiveIndex(nextIdx);
    }
  };

  const handleAddToCart = (openDrawer = true) => {
    if (isOutOfStock) return;
    addToCart(
      {
        productId: product.id,
        variantId: selectedVariant?.id || null,
        product: {
          id: product.id,
          name: product.name,
          slug: product.slug,
          basePrice: product.basePrice,
          comparePrice: product.comparePrice,
          imageUrl: selectedImage,
          sku: product.sku,
          condition: product.condition,
        },
        variant: selectedVariant
          ? {
              id: selectedVariant.id,
              name: selectedVariant.name,
              priceAdjustment: selectedVariant.priceAdjustment,
              ram: selectedVariant.ram,
              storage: selectedVariant.storage,
            }
          : null,
        quantity,
        unitPrice: currentPrice,
        totalPrice: currentPrice * quantity,
      },
      { openDrawer }
    );
    if (openDrawer) {
      setIsAdded(true);
      setTimeout(() => setIsAdded(false), 2000);
    }
  };

  const handleBuyNow = () => {
    if (isOutOfStock) return;
    handleAddToCart(false);
    router.push("/checkout");
  };

  return (
    <div className="bg-white">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10">
        {/* Left Column: Swipeable Mobile Gallery + Desktop Main Stage */}
        <div className="lg:col-span-6 space-y-3">
          {/* Mobile Horizontal Snap Gallery */}
          <div className="relative lg:hidden w-full bg-white rounded-lg border border-[#EBEBEB] overflow-hidden">
            <div
              ref={mobileGalleryRef}
              onScroll={handleMobileGalleryScroll}
              className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar"
            >
              {galleryImages.map((img, idx) => (
                <div
                  key={img.id || idx}
                  className="relative w-full flex-shrink-0 aspect-square max-h-[340px] snap-center bg-white"
                >
                  <Image
                    src={img.url}
                    alt={img.altText || product.name}
                    fill
                    priority={idx === 0}
                    sizes="100vw"
                    className="object-contain p-5"
                  />
                </div>
              ))}
            </div>

            <div className="absolute top-2.5 left-2.5 z-10 flex flex-col gap-1 pointer-events-none">
              <span
                className={`text-[10px] font-medium uppercase tracking-wide px-2 py-0.5 rounded shadow-sm ${
                  product.condition === "BRAND_NEW"
                    ? "bg-emerald-600 text-white"
                    : product.condition === "OPEN_BOX"
                    ? "bg-blue-700 text-white"
                    : "bg-slate-900 text-amber-300"
                }`}
              >
                {product.condition === "BRAND_NEW"
                  ? "Brand New"
                  : product.condition === "OPEN_BOX"
                  ? "Open Box"
                  : "Refurbished A+"}
              </span>
              {product.discountPercent && product.discountPercent > 0 && (
                <span className="bg-red-600 text-white font-medium text-[10px] px-2 py-0.5 rounded shadow-sm self-start">
                  -{product.discountPercent}% OFF
                </span>
              )}
            </div>

            {galleryImages.length > 1 && (
              <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-full bg-slate-900/75 text-white text-[10px] font-medium">
                {activeIndex + 1} / {galleryImages.length}
              </span>
            )}
          </div>

          {/* Desktop Main Stage */}
          <div className="hidden lg:flex relative w-full h-[450px] bg-white rounded border border-[#EBEBEB] overflow-hidden items-center justify-center p-6">
            <Image
              src={selectedImage}
              alt={product.name}
              fill
              priority
              sizes="50vw"
              className="object-contain p-4"
            />
            <div className="absolute top-3 left-3 z-10 flex flex-col gap-1.5">
              <span
                className={`text-[10px] font-light uppercase tracking-wider px-2.5 py-1 rounded shadow-sm ${
                  product.condition === "BRAND_NEW"
                    ? "bg-emerald-600 text-white"
                    : product.condition === "OPEN_BOX"
                    ? "bg-blue-700 text-white"
                    : "bg-slate-900 text-amber-300"
                }`}
              >
                {product.condition === "BRAND_NEW"
                  ? "Brand New (Factory Sealed)"
                  : product.condition === "OPEN_BOX"
                  ? "Open Box (Like New)"
                  : "Refurbished (Certified Grade A+)"}
              </span>
              {product.discountPercent && product.discountPercent > 0 && (
                <span className="bg-red-600 text-white font-light text-[10px] px-2 py-0.5 rounded shadow-sm self-start">
                  -{product.discountPercent}% OFF
                </span>
              )}
            </div>
          </div>

          {/* Thumbnails Row */}
          {galleryImages.length > 1 && (
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              {galleryImages.map((img, idx) => (
                <button
                  key={img.id || idx}
                  type="button"
                  onClick={() => selectGalleryIndex(idx)}
                  aria-label={`View image ${idx + 1}`}
                  className={`relative w-14 h-14 sm:w-16 sm:h-16 rounded-md border bg-white overflow-hidden flex-shrink-0 transition-all ${
                    activeIndex === idx
                      ? "border-[#FFB200] ring-1 ring-[#FFB200]"
                      : "border-[#EBEBEB] hover:border-slate-400"
                  }`}
                >
                  <Image
                    src={img.url}
                    alt={img.altText || product.name}
                    fill
                    className="object-contain p-1"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Buy Box & Product Info */}
        <div className="lg:col-span-6 flex flex-col justify-between space-y-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-light text-slate-400 mb-1.5">
              <span className="uppercase tracking-wider text-slate-600">
                {product.brand?.name} {product.series ? `• ${product.series}` : ""}
              </span>
              <span className="font-mono text-[11px] text-slate-400">SKU: {product.sku}</span>
            </div>

            <h1 className="text-lg sm:text-2xl font-normal sm:font-light text-slate-900 tracking-wide leading-snug mb-3">
              {product.name}
            </h1>

            <div className="flex flex-wrap items-baseline gap-2.5 pb-4 border-b border-slate-100">
              <span className="text-2xl sm:text-3xl font-semibold sm:font-normal text-[#d99700] tracking-tight naira-currency">
                {formatNaira(currentPrice)}
              </span>
              {product.comparePrice && product.comparePrice > currentPrice && (
                <span className="text-sm font-light text-slate-400 line-through naira-currency">
                  {formatNaira(product.comparePrice)}
                </span>
              )}
              {isOutOfStock ? (
                <span className="text-[11px] font-medium text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded">
                  Out of Stock
                </span>
              ) : isLowStock ? (
                <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                  Low Stock ({product.stockQuantity} left)
                </span>
              ) : (
                <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                  In Stock &amp; Ready to Ship
                </span>
              )}
            </div>

            {product.shortDescription && (
              <p className="text-xs sm:text-sm font-light text-slate-600 leading-relaxed my-4">
                {product.shortDescription}
              </p>
            )}

            {product.conditionDetails && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 text-xs text-slate-600 flex items-start gap-2.5 mb-4">
                <ShieldCheck className="w-4 h-4 text-[#E6A100] flex-shrink-0 mt-0.5 stroke-[1.6]" />
                <div>
                  <span className="font-medium text-slate-800 block mb-0.5">
                    GTC Inspection Report
                  </span>
                  <span className="font-light">{product.conditionDetails}</span>
                </div>
              </div>
            )}

            {product.variants && product.variants.length > 0 && (
              <div className="space-y-2 mb-5">
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-700">
                  Hardware Configuration
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {product.variants.map((v: any) => {
                    const isSelected = selectedVariant?.id === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedVariant(v)}
                        className={`min-h-[44px] p-3 rounded-lg border text-left text-xs transition-colors flex flex-col justify-between ${
                          isSelected
                            ? "border-[#FFB200] bg-amber-50/50 text-slate-900 font-medium"
                            : "border-[#EBEBEB] hover:border-slate-300 text-slate-600 bg-white font-light"
                        }`}
                      >
                        <span>{v.name}</span>
                        {v.priceAdjustment !== 0 && (
                          <span className="text-[11px] font-medium text-[#d99700] mt-1 naira-currency">
                            {v.priceAdjustment > 0
                              ? `+${formatNaira(v.priceAdjustment)}`
                              : `-${formatNaira(Math.abs(v.priceAdjustment))}`}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center gap-4 mb-5">
              <span className="text-xs font-medium text-slate-600 uppercase tracking-wider">
                Quantity
              </span>
              <div className="flex items-center border border-slate-200 rounded-lg bg-white">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  className="w-11 h-11 flex items-center justify-center hover:bg-slate-50 text-slate-700"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-4 text-sm font-medium text-slate-900 naira-currency">{quantity}</span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQuantity(quantity + 1)}
                  className="w-11 h-11 flex items-center justify-center hover:bg-slate-50 text-slate-700"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleAddToCart(true)}
                  disabled={isOutOfStock}
                  className={`w-full min-h-[46px] px-6 rounded-lg font-semibold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors ${
                    isOutOfStock
                      ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                      : isAdded
                      ? "bg-emerald-600 text-white"
                      : "bg-[#FFB200] hover:bg-[#E6A100] text-slate-950 cursor-pointer"
                  }`}
                >
                  {isAdded ? (
                    <>
                      <Check className="w-4 h-4 stroke-[2]" /> Added to Cart
                    </>
                  ) : (
                    <>
                      <ShoppingCart className="w-4 h-4" /> {isOutOfStock ? "Out of Stock" : "Add to Cart"}
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleBuyNow}
                  disabled={isOutOfStock}
                  className="w-full min-h-[46px] px-6 rounded-lg font-medium text-xs uppercase tracking-wider bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white flex items-center justify-center gap-2 transition-colors"
                >
                  <Zap className="w-4 h-4 text-[#FFB200]" /> Buy Now
                </button>
              </div>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] px-4 rounded-lg font-medium text-xs border border-emerald-500/40 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100 flex items-center justify-center gap-2 transition-colors"
              >
                <MessageSquare className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <span>Order or Ask on WhatsApp (+234 806 715 0130)</span>
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-5 border-t border-slate-100 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-100 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#E6A100] flex-shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-medium text-slate-800">
                  {product.warrantyMonths ? `${product.warrantyMonths}-Month Warranty` : "GTC Warranty"}
                </p>
                <p className="text-[11px] font-light text-slate-500 leading-snug mt-0.5">
                  {product.warrantyDetails || product.warrantyType || "Verified hardware protection."}
                </p>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-100 flex items-start gap-2.5">
              <Truck className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-medium text-slate-800">GIG Logistics Delivery</p>
                <p className="text-[11px] font-light text-slate-500 leading-snug mt-0.5">
                  Pickup Centre (Pay on Collection) or Doorstep Delivery (Paystack).
                </p>
              </div>
            </div>

            <div className="sm:col-span-2 p-2.5 rounded-lg bg-slate-50 border border-slate-100 flex items-center gap-2 text-[11px] font-light text-slate-600">
              <RotateCcw className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
              <span>7-day return &amp; RMA support from Aba showrooms.</span>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Mobile Bottom Purchase Bar */}
      <div className="lg:hidden fixed bottom-16 inset-x-0 z-30 bg-white/95 backdrop-blur-sm border-t border-slate-200 px-3 py-2.5 shadow-lg">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-base font-semibold text-[#d99700] leading-tight naira-currency">
              {formatNaira(currentPrice)}
            </div>
            <div className="text-[10px] font-light text-slate-500 truncate">
              {isOutOfStock
                ? "Currently out of stock"
                : isLowStock
                ? `Only ${product.stockQuantity} left`
                : "In stock • Ready to ship"}
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleAddToCart(true)}
            disabled={isOutOfStock}
            className={`min-h-[44px] px-5 rounded-lg text-xs font-semibold uppercase tracking-wider flex items-center justify-center gap-1.5 flex-shrink-0 transition-colors ${
              isOutOfStock
                ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                : isAdded
                ? "bg-emerald-600 text-white"
                : "bg-[#FFB200] hover:bg-[#E6A100] text-slate-950"
            }`}
          >
            {isAdded ? (
              <>
                <Check className="w-4 h-4" /> Added
              </>
            ) : (
              <>
                <ShoppingCart className="w-4 h-4" /> {isOutOfStock ? "Sold Out" : "Add to Cart"}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
