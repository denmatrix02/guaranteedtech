"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, SlidersHorizontal, X, Check } from "lucide-react";

interface ShopCategoryOption {
  name: string;
  slug: string;
  count: number | null;
}

interface ShopBrandOption {
  name: string;
  slug: string;
  count: number;
}

interface ConditionOption {
  label: string;
  val: string;
}

interface BudgetOption {
  label: string;
  min?: number;
  max?: number;
}

interface ShopControlsClientProps {
  categories: ShopCategoryOption[];
  brands: ShopBrandOption[];
  conditions: ConditionOption[];
  budgetRanges: BudgetOption[];
  totalCount: number;
  activeQuery: string;
  activeCategory: string | null;
  activeBrands: string[];
  activeConditions: string[];
  activeMinPrice?: number;
  activeMaxPrice?: number;
  activeAvailability: "in_stock" | "all";
  activeSort: string;
}

const SORT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "featured", label: "Featured First" },
  { value: "price_asc", label: "Price: Low – High" },
  { value: "price_desc", label: "Price: High – Low" },
  { value: "newest", label: "Newest Arrivals" },
  { value: "discount", label: "Biggest Discounts" },
  { value: "rating", label: "Best Sellers" },
];

export function ShopControlsClient({
  categories,
  brands,
  conditions,
  budgetRanges,
  totalCount,
  activeQuery,
  activeCategory,
  activeBrands,
  activeConditions,
  activeMinPrice,
  activeMaxPrice,
  activeAvailability,
  activeSort,
}: ShopControlsClientProps) {
  const router = useRouter();
  const [searchValue, setSearchValue] = useState(activeQuery);
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  // Draft state inside unified mobile filter sheet
  const [draftCategory, setDraftCategory] = useState<string | null>(activeCategory);
  const [draftBrands, setDraftBrands] = useState<string[]>(activeBrands);
  const [draftConditions, setDraftConditions] = useState<string[]>(activeConditions);
  const [draftMinPrice, setDraftMinPrice] = useState<string>(
    activeMinPrice !== undefined ? String(activeMinPrice) : ""
  );
  const [draftMaxPrice, setDraftMaxPrice] = useState<string>(
    activeMaxPrice !== undefined ? String(activeMaxPrice) : ""
  );
  const [draftAvailability, setDraftAvailability] = useState<"in_stock" | "all">(
    activeAvailability
  );
  const [draftSort, setDraftSort] = useState<string>(activeSort || "featured");

  // Track active filter state so product grid pops straight to top on change
  const filterKey = JSON.stringify({
    q: activeQuery,
    c: activeCategory,
    b: activeBrands,
    cd: activeConditions,
    min: activeMinPrice,
    max: activeMaxPrice,
    av: activeAvailability,
    s: activeSort,
  });
  const prevFilterKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (prevFilterKeyRef.current !== null && prevFilterKeyRef.current !== filterKey) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    prevFilterKeyRef.current = filterKey;
  }, [filterKey]);

  // Keep local state in sync when URL changes
  useEffect(() => {
    setSearchValue(activeQuery);
    setDraftCategory(activeCategory);
    setDraftBrands(activeBrands);
    setDraftConditions(activeConditions);
    setDraftMinPrice(activeMinPrice !== undefined ? String(activeMinPrice) : "");
    setDraftMaxPrice(activeMaxPrice !== undefined ? String(activeMaxPrice) : "");
    setDraftAvailability(activeAvailability);
    setDraftSort(activeSort || "featured");
  }, [
    activeQuery,
    activeCategory,
    activeBrands,
    activeConditions,
    activeMinPrice,
    activeMaxPrice,
    activeAvailability,
    activeSort,
  ]);

  // Lock body scroll when filter sheet is open
  useEffect(() => {
    if (!isFilterOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isFilterOpen]);

  const activeFilterCount =
    (activeCategory ? 1 : 0) +
    activeBrands.length +
    activeConditions.length +
    (activeMinPrice !== undefined || activeMaxPrice !== undefined ? 1 : 0) +
    (activeAvailability === "in_stock" ? 1 : 0) +
    (activeSort && activeSort !== "featured" ? 1 : 0);

  const buildUrl = (overrides: {
    q?: string | null;
    category?: string | null;
    brands?: string[];
    conditions?: string[];
    minPrice?: string | null;
    maxPrice?: string | null;
    availability?: "in_stock" | "all";
    sort?: string;
  }) => {
    const params = new URLSearchParams();
    const nextQ = overrides.q === undefined ? activeQuery : overrides.q || "";
    const nextCat = overrides.category === undefined ? activeCategory : overrides.category;
    const nextBrands = overrides.brands === undefined ? activeBrands : overrides.brands;
    const nextConds = overrides.conditions === undefined ? activeConditions : overrides.conditions;
    const nextMin =
      overrides.minPrice === undefined
        ? activeMinPrice !== undefined
          ? String(activeMinPrice)
          : ""
        : overrides.minPrice || "";
    const nextMax =
      overrides.maxPrice === undefined
        ? activeMaxPrice !== undefined
          ? String(activeMaxPrice)
          : ""
        : overrides.maxPrice || "";
    const nextAvail = overrides.availability === undefined ? activeAvailability : overrides.availability;
    const nextSort = overrides.sort === undefined ? activeSort : overrides.sort;

    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextCat) params.set("category", nextCat);
    nextBrands.forEach((b) => params.append("brand", b));
    nextConds.forEach((c) => params.append("condition", c));
    if (nextMin.trim()) params.set("minPrice", nextMin.trim());
    if (nextMax.trim()) params.set("maxPrice", nextMax.trim());
    if (nextAvail === "in_stock") params.set("availability", "in_stock");
    if (nextSort && nextSort !== "featured") params.set("sort", nextSort);

    const qs = params.toString();
    return qs ? `/shop?${qs}` : "/shop";
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(buildUrl({ q: searchValue }), { scroll: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const toggleDraftBrand = (slug: string) => {
    setDraftBrands((prev) =>
      prev.includes(slug) ? prev.filter((item) => item !== slug) : [...prev, slug]
    );
  };

  const toggleDraftCondition = (val: string) => {
    setDraftConditions((prev) =>
      prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val]
    );
  };

  const handleApplyFilters = () => {
    setIsFilterOpen(false);
    router.push(
      buildUrl({
        category: draftCategory,
        brands: draftBrands,
        conditions: draftConditions,
        minPrice: draftMinPrice,
        maxPrice: draftMaxPrice,
        availability: draftAvailability,
        sort: draftSort,
      }),
      { scroll: true }
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleClearAll = () => {
    setDraftCategory(null);
    setDraftBrands([]);
    setDraftConditions([]);
    setDraftMinPrice("");
    setDraftMaxPrice("");
    setDraftAvailability("all");
    setDraftSort("featured");
    setIsFilterOpen(false);
    router.push(activeQuery ? `/shop?q=${encodeURIComponent(activeQuery)}` : "/shop", {
      scroll: true,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <>
      {/* 1. MOBILE: Single Compact Sticky Row (Search + ONE Unified Filters Icon Button) */}
      <div className="lg:hidden sticky top-14 z-20 -mx-3 px-3 py-2 mb-3 bg-white/95 backdrop-blur-sm border-b border-slate-100 flex items-center gap-2">
        <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-0">
          <input
            type="search"
            value={searchValue}
            onChange={(e) => setSearchValue(e.target.value)}
            placeholder="Search products, SKU..."
            aria-label="Search shop catalog"
            className="w-full min-h-[42px] bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#FFB200] rounded-lg pl-3.5 pr-[4.5rem] text-base font-light text-slate-800 focus:outline-none transition-colors"
          />
          {searchValue && (
            <button
              type="button"
              onClick={() => {
                setSearchValue("");
                if (activeQuery) {
                  router.push(buildUrl({ q: "" }), { scroll: true });
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }
              }}
              aria-label="Clear search"
              className="absolute right-9 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="submit"
            aria-label="Submit search"
            className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 rounded-md flex items-center justify-center text-slate-600 hover:bg-slate-200/70 transition-colors"
          >
            <Search className="w-4 h-4 stroke-[1.75]" />
          </button>
        </form>

        <button
          type="button"
          onClick={() => setIsFilterOpen(true)}
          aria-label="Filters, Departments, Brands & Sort"
          title="Filters, Departments, Brands & Sort"
          className={`inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-lg border text-xs font-medium flex-shrink-0 transition-colors ${
            activeFilterCount > 0
              ? "bg-amber-50 border-[#FFB200] text-slate-900"
              : "bg-white border-slate-200 text-slate-800 hover:border-slate-300"
          }`}
        >
          <SlidersHorizontal className="w-4 h-4 text-[#E6A100] stroke-[1.8]" />
          <span>Filters</span>
          {activeFilterCount > 0 && (
            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#FFB200] text-slate-950 text-[10px] font-semibold flex items-center justify-center">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      {/* 2. DESKTOP: Full Search Bar + Category Shortcut Chips */}
      <div className="hidden lg:block space-y-3 mb-5">
        <form onSubmit={handleSearchSubmit} className="relative flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 stroke-[1.6] pointer-events-none" />
            <input
              type="search"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              placeholder="Search laptops, printers, toner, UPS, SKU..."
              aria-label="Search shop catalog"
              className="w-full min-h-[44px] bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#FFB200] rounded-lg pl-10 pr-10 text-sm font-light text-slate-800 focus:outline-none transition-colors"
            />
            {searchValue && (
              <button
                type="button"
                onClick={() => {
                  setSearchValue("");
                  if (activeQuery) router.push(buildUrl({ q: "" }), { scroll: true });
                }}
                aria-label="Clear search"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="min-h-[44px] px-5 bg-[#FFB200] hover:bg-[#E6A100] text-slate-950 text-xs font-medium uppercase tracking-wider rounded-lg transition-colors flex-shrink-0"
          >
            Search
          </button>
        </form>

        <div className="overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-2 w-max pb-0.5">
            <Link
              href={buildUrl({ category: null, brands: [] })}
              prefetch={false}
              rel="nofollow"
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full text-xs whitespace-nowrap border transition-colors ${
                !activeCategory
                  ? "bg-slate-900 text-white border-slate-900 font-medium"
                  : "bg-white text-slate-700 border-slate-200 hover:border-[#FFB200] font-light"
              }`}
            >
              All Categories
            </Link>
            {categories.map((cat) => {
              const isSelected = activeCategory?.toLowerCase() === cat.slug.toLowerCase();
              return (
                <Link
                  key={cat.slug}
                  href={buildUrl({ category: cat.slug, brands: [] })}
                  prefetch={false}
                  rel="nofollow"
                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full text-xs whitespace-nowrap border transition-colors ${
                    isSelected
                      ? "bg-[#FFB200] text-slate-950 border-[#FFB200] font-medium"
                      : "bg-white text-slate-700 border-slate-200 hover:border-[#FFB200] font-light"
                  }`}
                >
                  <span>{cat.name}</span>
                  {cat.count !== null && (
                    <span className={`text-[10px] ${isSelected ? "text-slate-900/70" : "text-slate-400"}`}>
                      {cat.count}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. UNIFIED MOBILE FILTER SHEET (Departments, Brands, Condition, Price, Availability & Sort) */}
      {isFilterOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm"
            onClick={() => setIsFilterOpen(false)}
            aria-hidden="true"
          />

          <div
            role="dialog"
            aria-modal="true"
            aria-label="Filters & Departments"
            className="relative z-10 w-full max-h-[88vh] bg-white rounded-t-2xl shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Drag Handle & Header */}
            <div className="px-4 pt-3 pb-3 border-b border-slate-100 flex-shrink-0">
              <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mb-3" />
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-sm font-medium text-slate-900">Filters &amp; Departments</h2>
                  <p className="text-[11px] font-light text-slate-500">
                    Categories, brands, price &amp; sort &bull; {totalCount}{" "}
                    {totalCount === 1 ? "item" : "items"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsFilterOpen(false)}
                  aria-label="Close filters"
                  className="w-10 h-10 flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 flex-shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Sections */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-6">
              {/* Sort By */}
              <div>
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-slate-500 mb-2.5">
                  Sort By
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {SORT_OPTIONS.map((opt) => {
                    const active = draftSort === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setDraftSort(opt.value)}
                        className={`min-h-[40px] px-3 rounded-lg border text-xs text-left truncate transition-colors ${
                          active
                            ? "bg-slate-900 text-white border-slate-900 font-medium"
                            : "bg-white text-slate-700 border-slate-200 font-light"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Availability */}
              <div>
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-slate-500 mb-2.5">
                  Availability
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setDraftAvailability((prev) => (prev === "in_stock" ? "all" : "in_stock"))
                  }
                  className={`w-full flex items-center justify-between min-h-[44px] px-3.5 rounded-lg border text-xs transition-colors ${
                    draftAvailability === "in_stock"
                      ? "bg-emerald-50 border-emerald-500 text-emerald-900 font-medium"
                      : "bg-white border-slate-200 text-slate-700 font-light"
                  }`}
                >
                  <span>Show In-Stock Items Only</span>
                  <span
                    className={`w-5 h-5 rounded flex items-center justify-center border ${
                      draftAvailability === "in_stock"
                        ? "bg-emerald-600 border-emerald-600 text-white"
                        : "border-slate-300"
                    }`}
                  >
                    {draftAvailability === "in_stock" && <Check className="w-3.5 h-3.5" />}
                  </span>
                </button>
              </div>

              {/* Departments / Categories */}
              <div>
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-slate-500 mb-2.5">
                  Departments / Categories
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDraftCategory(null);
                      setDraftBrands([]);
                    }}
                    className={`min-h-[42px] px-3 rounded-lg border text-xs text-left truncate transition-colors ${
                      !draftCategory
                        ? "bg-slate-900 text-white border-slate-900 font-medium"
                        : "bg-white text-slate-700 border-slate-200 font-light"
                    }`}
                  >
                    All Departments
                  </button>
                  {categories.map((cat) => {
                    const active = draftCategory?.toLowerCase() === cat.slug.toLowerCase();
                    return (
                      <button
                        key={cat.slug}
                        type="button"
                        onClick={() => {
                          setDraftCategory(active ? null : cat.slug);
                          setDraftBrands([]);
                        }}
                        className={`min-h-[42px] px-3 rounded-lg border text-xs text-left truncate transition-colors ${
                          active
                            ? "bg-[#FFB200] text-slate-950 border-[#FFB200] font-medium"
                            : "bg-white text-slate-700 border-slate-200 font-light"
                        }`}
                      >
                        {cat.name} {cat.count !== null ? `(${cat.count})` : ""}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Brands */}
              {brands.length > 0 && (
                <div>
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-slate-500 mb-2.5">
                    Brands
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {brands.map((b) => {
                      const active = draftBrands.some(
                        (item) => item.toLowerCase() === b.slug.toLowerCase()
                      );
                      return (
                        <button
                          key={b.slug}
                          type="button"
                          onClick={() => toggleDraftBrand(b.slug)}
                          className={`min-h-[38px] px-3 rounded-full border text-xs inline-flex items-center gap-1.5 transition-colors ${
                            active
                              ? "bg-amber-50 border-[#FFB200] text-slate-900 font-medium"
                              : "bg-white border-slate-200 text-slate-700 font-light"
                          }`}
                        >
                          {active && <Check className="w-3 h-3 text-[#E6A100]" />}
                          <span>{b.name}</span>
                          <span className="text-[10px] text-slate-400">{b.count}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Condition */}
              <div>
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-slate-500 mb-2.5">
                  Condition
                </h3>
                <div className="flex flex-wrap gap-2">
                  {conditions.map((cond) => {
                    const active = draftConditions.includes(cond.val);
                    return (
                      <button
                        key={cond.val}
                        type="button"
                        onClick={() => toggleDraftCondition(cond.val)}
                        className={`min-h-[40px] px-3.5 rounded-lg border text-xs transition-colors ${
                          active
                            ? "bg-slate-900 text-white border-slate-900 font-medium"
                            : "bg-white border-slate-200 text-slate-700 font-light"
                        }`}
                      >
                        {cond.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Price Range */}
              <div className="space-y-3">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  Price Range (₦)
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1">Min (₦)</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      placeholder="0"
                      value={draftMinPrice}
                      onChange={(e) => setDraftMinPrice(e.target.value)}
                      className="w-full min-h-[42px] px-3 border border-slate-200 rounded-lg text-base font-light text-slate-800 focus:outline-none focus:border-[#FFB200]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1">Max (₦)</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      placeholder="Any"
                      value={draftMaxPrice}
                      onChange={(e) => setDraftMaxPrice(e.target.value)}
                      className="w-full min-h-[42px] px-3 border border-slate-200 rounded-lg text-base font-light text-slate-800 focus:outline-none focus:border-[#FFB200]"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {budgetRanges.map((range, idx) => {
                    const minStr = range.min !== undefined ? String(range.min) : "";
                    const maxStr = range.max !== undefined ? String(range.max) : "";
                    const active = draftMinPrice === minStr && draftMaxPrice === maxStr;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          if (active) {
                            setDraftMinPrice("");
                            setDraftMaxPrice("");
                          } else {
                            setDraftMinPrice(minStr);
                            setDraftMaxPrice(maxStr);
                          }
                        }}
                        className={`min-h-[36px] px-3 rounded-full border text-[11px] transition-colors ${
                          active
                            ? "bg-amber-100 border-[#FFB200] text-amber-950 font-medium"
                            : "bg-slate-50 border-slate-200 text-slate-700 font-light"
                        }`}
                      >
                        {range.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Sticky Sheet Footer */}
            <div className="px-4 py-3 pb-safe border-t border-slate-200 bg-white flex items-center gap-3 flex-shrink-0">
              <button
                type="button"
                onClick={handleClearAll}
                className="flex-1 min-h-[44px] rounded-lg border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors"
              >
                Clear All
              </button>
              <button
                type="button"
                onClick={handleApplyFilters}
                className="flex-[2] min-h-[44px] rounded-lg bg-[#FFB200] hover:bg-[#E6A100] text-slate-950 text-xs font-semibold uppercase tracking-wider transition-colors"
              >
                Show Products
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
