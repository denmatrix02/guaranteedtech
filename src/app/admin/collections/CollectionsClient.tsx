"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Sparkles,
  Clock,
  Star,
  Tag,
  Flame,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Check,
  Search,
  ExternalLink,
  Edit2,
  AlertCircle,
  Eye,
  EyeOff,
  RefreshCw,
  ShoppingBag,
  Sliders,
} from "lucide-react";
import { formatNaira } from "@/lib/currency";

interface ProductItem {
  id: string;
  name: string;
  sku: string;
  basePrice: number;
  comparePrice?: number | null;
  discountPercent: number;
  onSale: boolean;
  isFeatured: boolean;
  isBestSeller: boolean;
  isNewArrival: boolean;
  isSpecialOffer: boolean;
  bestReviewed: boolean;
  salesCount: number;
  stockQuantity: number;
  imageUrl: string;
  reviewCount: number;
  rating: number | null;
}

interface CollectionItem {
  id: string;
  sectionKey: string;
  title: string;
  subtitle?: string | null;
  isPublished: boolean;
  displayOrder: number;
  mode: string; // "manual" | "auto" | "sales_records"
  curatedIds: string[];
  products: ProductItem[];
}

export function CollectionsClient({
  initialCollections,
  catalog,
}: {
  initialCollections: CollectionItem[];
  catalog: ProductItem[];
}) {
  const [collections, setCollections] = useState<CollectionItem[]>(initialCollections);
  const [activeTab, setActiveTab] = useState<string>("featured_products");
  const [searchQuery, setSearchQuery] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const currentCollection = collections.find((c) => c.sectionKey === activeTab) || collections[0];

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  };

  // Toggle publish / enable collection on homepage
  const handleTogglePublish = (sectionKey: string) => {
    setCollections((prev) =>
      prev.map((c) =>
        c.sectionKey === sectionKey ? { ...c, isPublished: !c.isPublished } : c
      )
    );
  };

  // Switch collection mode (e.g. manual vs auto/sales_records)
  const handleModeChange = (sectionKey: string, newMode: string) => {
    setCollections((prev) =>
      prev.map((c) =>
        c.sectionKey === sectionKey ? { ...c, mode: newMode } : c
      )
    );
  };

  // Add product to active collection
  const handleAddProduct = (product: ProductItem) => {
    if (!currentCollection) return;
    if (currentCollection.products.some((p) => p.id === product.id)) {
      showToast(`"${product.name}" is already in this collection.`);
      return;
    }

    setCollections((prev) =>
      prev.map((c) => {
        if (c.sectionKey === activeTab) {
          return {
            ...c,
            products: [...c.products, product],
            curatedIds: [...c.curatedIds, product.id],
          };
        }
        return c;
      })
    );
    setSearchQuery("");
    showToast(`Added "${product.name}" to ${currentCollection.title}!`);
  };

  // Remove product from collection (does not delete from database)
  const handleRemoveProduct = (productId: string) => {
    setCollections((prev) =>
      prev.map((c) => {
        if (c.sectionKey === activeTab) {
          return {
            ...c,
            products: c.products.filter((p) => p.id !== productId),
            curatedIds: c.curatedIds.filter((id) => id !== productId),
          };
        }
        return c;
      })
    );
  };

  // Move product up in order
  const handleMoveUp = (index: number) => {
    if (index <= 0) return;
    setCollections((prev) =>
      prev.map((c) => {
        if (c.sectionKey === activeTab) {
          const list = [...c.products];
          const temp = list[index - 1];
          list[index - 1] = list[index];
          list[index] = temp;
          return {
            ...c,
            products: list,
            curatedIds: list.map((p) => p.id),
          };
        }
        return c;
      })
    );
  };

  // Move product down in order
  const handleMoveDown = (index: number) => {
    if (!currentCollection || index >= currentCollection.products.length - 1) return;
    setCollections((prev) =>
      prev.map((c) => {
        if (c.sectionKey === activeTab) {
          const list = [...c.products];
          const temp = list[index + 1];
          list[index + 1] = list[index];
          list[index] = temp;
          return {
            ...c,
            products: list,
            curatedIds: list.map((p) => p.id),
          };
        }
        return c;
      })
    );
  };

  // Update promotional discount percentage for On Sale collection
  const handleUpdateDiscount = (productId: string, discountPct: number) => {
    setCollections((prev) =>
      prev.map((c) => {
        if (c.sectionKey === activeTab) {
          return {
            ...c,
            products: c.products.map((p) => {
              if (p.id === productId) {
                const orig = p.comparePrice || p.basePrice;
                const newPrice = Math.round(orig * (1 - discountPct / 100));
                return {
                  ...p,
                  discountPercent: discountPct,
                  comparePrice: orig,
                  basePrice: newPrice,
                  onSale: true,
                };
              }
              return p;
            }),
          };
        }
        return c;
      })
    );
  };

  // Save changes to API
  const handleSaveCollection = async () => {
    if (!currentCollection) return;
    setIsSaving(true);

    try {
      // Build discounts map for on_sale
      const discounts: Record<string, number> = {};
      currentCollection.products.forEach((p) => {
        if (p.discountPercent > 0) {
          discounts[p.id] = p.discountPercent;
        }
      });

      const res = await fetch("/api/admin/collections", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sectionKey: currentCollection.sectionKey,
          isPublished: currentCollection.isPublished,
          title: currentCollection.title,
          mode: currentCollection.mode,
          productIds: currentCollection.products.map((p) => p.id),
          discounts,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to save collection.");
      }

      showToast(`Saved ${currentCollection.title} successfully!`);
    } catch (err: any) {
      console.error(err);
      showToast(`Error: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  // Filter catalog products for search picker
  const filteredCatalog = searchQuery.trim()
    ? catalog
        .filter(
          (p) =>
            p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            p.sku.toLowerCase().includes(searchQuery.toLowerCase())
        )
        .slice(0, 8)
    : [];

  const tabMeta: Record<string, { label: string; icon: any; position: string }> = {
    featured_products: {
      label: "Featured Products",
      icon: <Sparkles className="w-4 h-4 text-amber-500" />,
      position: "Homepage Matrix: Column 1 (FEATURED)",
    },
    latest_items: {
      label: "Latest Items",
      icon: <Clock className="w-4 h-4 text-blue-500" />,
      position: "Homepage Matrix: Column 2 (LATEST ITEMS)",
    },
    best_reviewed: {
      label: "Best Reviewed",
      icon: <Star className="w-4 h-4 text-purple-500" />,
      position: "Homepage Matrix: Column 3 (BEST REVIEWED)",
    },
    on_sale: {
      label: "On Sale",
      icon: <Tag className="w-4 h-4 text-emerald-500" />,
      position: "Homepage Matrix: Column 4 (ON SALE)",
    },
    best_sellers: {
      label: "Best Selling Items",
      icon: <Flame className="w-4 h-4 text-orange-500" />,
      position: "Homepage Best Sellers Carousel (Full Width)",
    },
  };

  return (
    <div className="space-y-6">
      {/* Toast Feedback */}
      {feedback && (
        <div className="p-3 bg-slate-900 text-white rounded text-xs flex items-center justify-between shadow-lg">
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-400" />
            {feedback}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-white text-xs ml-4"
          >
            ✕
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 bg-white p-2 rounded-t overflow-x-auto">
        {collections.map((col) => {
          const meta = tabMeta[col.sectionKey] || {
            label: col.title,
            icon: <Sliders className="w-4 h-4" />,
            position: "Homepage",
          };
          const isActive = activeTab === col.sectionKey;
          return (
            <button
              key={col.sectionKey}
              type="button"
              onClick={() => setActiveTab(col.sectionKey)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded text-xs font-medium whitespace-nowrap transition-all ${
                isActive
                  ? "bg-slate-900 text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
              }`}
            >
              {meta.icon}
              <span>{meta.label}</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                  col.isPublished
                    ? isActive
                      ? "bg-emerald-500 text-slate-950 font-bold"
                      : "bg-emerald-100 text-emerald-800"
                    : "bg-slate-200 text-slate-600"
                }`}
              >
                {col.products.length}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active Collection Panel */}
      {currentCollection && (
        <div className="bg-white rounded-b border border-t-0 border-[#EBEBEB] p-6 space-y-6">
          {/* Header Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-base font-normal text-slate-800 uppercase tracking-wide">
                  {tabMeta[currentCollection.sectionKey]?.label || currentCollection.title}
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                  {tabMeta[currentCollection.sectionKey]?.position}
                </span>
              </div>
              <p className="text-xs font-extralight text-slate-400 mt-1">
                Curate the exact products and order displayed in this homepage collection.
              </p>
            </div>

            <div className="flex items-center gap-3">
              {/* Enable on Homepage Toggle */}
              <button
                type="button"
                onClick={() => handleTogglePublish(currentCollection.sectionKey)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-light transition-colors border ${
                  currentCollection.isPublished
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                    : "bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200"
                }`}
              >
                {currentCollection.isPublished ? (
                  <>
                    <Eye className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Visible on Homepage</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                    <span>Hidden from Homepage</span>
                  </>
                )}
              </button>

              {/* Save Button */}
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveCollection}
                className="px-5 py-2 bg-[#FFB200] hover:bg-[#FFA500] text-slate-950 font-normal text-xs uppercase tracking-wider rounded-full shadow-xs transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isSaving ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Save Collection</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Mode Selector */}
          <div className="p-4 rounded bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
            <div>
              <span className="font-normal text-slate-800 block">Collection Population Mode</span>
              <span className="text-[11px] font-extralight text-slate-500">
                {currentCollection.sectionKey === "best_sellers"
                  ? "Choose between automated sales records rankings or manual product curation."
                  : currentCollection.sectionKey === "latest_items"
                  ? "Choose between automated recent releases or manual pinned products."
                  : "Control whether this collection uses manually ordered products."}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {currentCollection.sectionKey === "best_sellers" ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleModeChange(currentCollection.sectionKey, "sales_records")}
                    className={`px-3 py-1.5 rounded text-xs transition-colors ${
                      currentCollection.mode === "sales_records"
                        ? "bg-slate-900 text-white font-medium shadow-xs"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    Actual Sales Records
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeChange(currentCollection.sectionKey, "manual")}
                    className={`px-3 py-1.5 rounded text-xs transition-colors ${
                      currentCollection.mode === "manual"
                        ? "bg-slate-900 text-white font-medium shadow-xs"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    Curated Manual
                  </button>
                </>
              ) : currentCollection.sectionKey === "latest_items" ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleModeChange(currentCollection.sectionKey, "auto")}
                    className={`px-3 py-1.5 rounded text-xs transition-colors ${
                      currentCollection.mode === "auto"
                        ? "bg-slate-900 text-white font-medium shadow-xs"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    Auto Recent Release
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeChange(currentCollection.sectionKey, "manual")}
                    className={`px-3 py-1.5 rounded text-xs transition-colors ${
                      currentCollection.mode === "manual"
                        ? "bg-slate-900 text-white font-medium shadow-xs"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    Manual Pinned
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleModeChange(currentCollection.sectionKey, "manual")}
                    className={`px-3 py-1.5 rounded text-xs transition-colors ${
                      currentCollection.mode === "manual"
                        ? "bg-slate-900 text-white font-medium shadow-xs"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    Curated Manual
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeChange(currentCollection.sectionKey, "auto")}
                    className={`px-3 py-1.5 rounded text-xs transition-colors ${
                      currentCollection.mode === "auto"
                        ? "bg-slate-900 text-white font-medium shadow-xs"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    Auto Dynamic
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Product Search & Add Picker */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              Add Products to this Collection
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search catalog by product name, model or SKU to add..."
                className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded text-xs font-light text-slate-800 focus:outline-none focus:border-[#FFB200]"
              />
            </div>

            {/* Search Results Dropdown */}
            {filteredCatalog.length > 0 && (
              <div className="mt-2 bg-white rounded border border-slate-200 shadow-md divide-y divide-slate-100 max-h-60 overflow-y-auto">
                {filteredCatalog.map((p) => {
                  const isAlreadyAdded = currentCollection.products.some((it) => it.id === p.id);
                  return (
                    <div
                      key={p.id}
                      className="p-2.5 flex items-center justify-between hover:bg-slate-50 transition-colors text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0 pr-3">
                        <div className="w-10 h-10 rounded border border-slate-100 bg-white p-1 flex-shrink-0 flex items-center justify-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={p.imageUrl}
                            alt={p.name}
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <div className="min-w-0">
                          <span className="font-medium text-slate-800 block truncate">{p.name}</span>
                          <span className="text-[10px] font-mono text-slate-400">
                            SKU: {p.sku} &bull; {formatNaira(p.basePrice)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isAlreadyAdded}
                        onClick={() => handleAddProduct(p)}
                        className={`px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1 flex-shrink-0 ${
                          isAlreadyAdded
                            ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                            : "bg-[#FFB200] hover:bg-[#FFA500] text-slate-950 cursor-pointer shadow-2xs"
                        }`}
                      >
                        {isAlreadyAdded ? (
                          "Added"
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" /> Add
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Current Products Listing */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-700">
                Products in Collection ({currentCollection.products.length})
              </span>
              <span className="text-[11px] font-extralight text-slate-400">
                Top products appear first. Use arrow buttons to reorder.
              </span>
            </div>

            {currentCollection.products.length === 0 ? (
              <div className="p-8 text-center border-2 border-dashed border-slate-200 rounded text-slate-400 text-xs">
                No products currently selected in this collection. Use the search box above to add products.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 rounded border border-slate-200 overflow-hidden bg-white">
                {currentCollection.products.map((prod, idx) => (
                  <div
                    key={prod.id}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/50 transition-colors"
                  >
                    {/* Product Info */}
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="w-6 text-center text-xs font-mono font-medium text-slate-400 flex-shrink-0">
                        #{idx + 1}
                      </span>
                      <div className="w-12 h-12 rounded border border-slate-200 bg-white p-1 flex-shrink-0 flex items-center justify-center">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={prod.imageUrl}
                          alt={prod.name}
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/products/${prod.sku.toLowerCase()}`}
                          target="_blank"
                          className="font-medium text-xs text-slate-800 hover:text-blue-600 transition-colors block truncate"
                        >
                          {prod.name}
                        </Link>
                        <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-400 flex-wrap">
                          <span className="font-mono">SKU: {prod.sku}</span>
                          <span>&bull;</span>
                          <span className="text-amber-600 font-normal">{formatNaira(prod.basePrice)}</span>
                          {prod.comparePrice && (
                            <span className="line-through text-slate-400 text-[10px]">
                              {formatNaira(prod.comparePrice)}
                            </span>
                          )}
                          <span>&bull;</span>
                          <span className="text-slate-600">Units Sold: {prod.salesCount}</span>
                          {prod.reviewCount > 0 && (
                            <>
                              <span>&bull;</span>
                              <span className="text-amber-500 flex items-center gap-0.5 font-normal">
                                ★ {prod.rating} ({prod.reviewCount})
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* On Sale Discount Setter */}
                    {activeTab === "on_sale" && (
                      <div className="flex items-center gap-2 self-start sm:self-center bg-amber-50 px-3 py-1.5 rounded border border-amber-200 text-xs flex-shrink-0">
                        <span className="text-[10px] font-medium text-slate-700">Discount:</span>
                        <div className="relative w-16">
                          <input
                            type="number"
                            min="1"
                            max="90"
                            value={prod.discountPercent || 10}
                            onChange={(e) =>
                              handleUpdateDiscount(prod.id, parseInt(e.target.value, 10) || 10)
                            }
                            className="w-full pl-2 pr-5 py-1 bg-white border border-amber-300 rounded text-xs text-slate-800 text-center font-bold"
                          />
                          <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400">
                            %
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Action Buttons: Reorder & Remove */}
                    <div className="flex items-center gap-1.5 self-end sm:self-center flex-shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveUp(idx)}
                        className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        title="Move Up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        disabled={idx === currentCollection.products.length - 1}
                        onClick={() => handleMoveDown(idx)}
                        className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        title="Move Down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>

                      <Link
                        href={`/admin/products/${prod.id}/edit`}
                        target="_blank"
                        className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                        title="Edit Full Product Record"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </Link>

                      <button
                        type="button"
                        onClick={() => handleRemoveProduct(prod.id)}
                        className="p-1.5 rounded border border-slate-200 text-slate-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors"
                        title="Remove from this collection"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
