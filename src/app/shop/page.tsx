import React from "react";
import Link from "next/link";
import prisma from "@/lib/prisma";
import { getFilteredProducts, buildCategoryWhere } from "@/lib/search";
import {
  normalizeCategorySlug,
  getCategoryMetadata,
  getCategoryFilterConfig,
  OFFICIAL_CATEGORIES,
} from "@/lib/categories";
import { ProductCard } from "@/components/ui/ProductCard";
import { ShopControlsClient } from "@/components/shop/ShopControlsClient";
import { formatNaira } from "@/lib/currency";
import { Filter, X, SlidersHorizontal, ArrowUpDown } from "lucide-react";

interface ShopPageProps {
  searchParams: Promise<{
    category?: string;
    brand?: string | string[];
    condition?: string | string[];
    minPrice?: string;
    maxPrice?: string;
    availability?: string;
    q?: string;
    sort?: string;
    usage?: string | string[];
  }>;
}

export const dynamic = "force-dynamic";

function formatBrandDisplay(name: string) {
  if (!name) return "";
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export default async function ShopPage({ searchParams }: ShopPageProps) {
  const params = await searchParams;

  // Normalize multi-select filter arrays
  const brandList = Array.isArray(params.brand)
    ? params.brand
    : params.brand
    ? [params.brand]
    : undefined;

  const conditionList = Array.isArray(params.condition)
    ? params.condition
    : params.condition
    ? [params.condition]
    : undefined;

  const minPrice = params.minPrice ? parseFloat(params.minPrice) : undefined;
  const maxPrice = params.maxPrice ? parseFloat(params.maxPrice) : undefined;
  const availability: "in_stock" | "all" =
    params.availability === "in_stock" ? "in_stock" : "all";
  const rawQuery = (params.q || "").trim();
  const sort = (params.sort as any) || "featured";

  const rawCategory = params.category?.trim();
  const canonicalCategory = normalizeCategorySlug(rawCategory);
  const categoryWhere = buildCategoryWhere(rawCategory);

  // Fetch filtered products alongside live DB categories and category-scoped brands
  const [products, dbCategories, categoryBrandRows, allDbBrands] = await Promise.all([
    getFilteredProducts({
      category: rawCategory,
      brand: brandList,
      condition: conditionList as any,
      minPrice,
      maxPrice,
      availability,
      q: rawQuery || undefined,
      sort,
    }),
    prisma.category.findMany({
      where: { isPublished: true },
      orderBy: { displayOrder: "asc" },
      include: {
        _count: {
          select: {
            products: { where: { isPublished: true, isArchived: false } },
          },
        },
      },
    }),
    prisma.product.findMany({
      where: {
        isPublished: true,
        isArchived: false,
        ...(categoryWhere ? { category: categoryWhere } : {}),
      },
      select: {
        brand: {
          select: { id: true, name: true, slug: true },
        },
      },
    }),
    prisma.brand.findMany({
      where: { isPublished: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, slug: true },
    }),
  ]);

  // Match active category directly from DB first, then fallback metadata
  const activeDbCategory = rawCategory
    ? dbCategories.find(
        (c: any) =>
          c.slug.toLowerCase() === rawCategory.toLowerCase() ||
          (canonicalCategory && c.slug.toLowerCase() === canonicalCategory.toLowerCase())
      )
    : null;

  const categoryMeta = canonicalCategory ? getCategoryMetadata(canonicalCategory) : null;
  const pageTitle = activeDbCategory?.name || categoryMeta?.name || "Hardware & IT Equipment Catalog";
  const pageDescription = activeDbCategory?.description || categoryMeta?.description || "";

  // Use live DB categories for sidebar if available, else fallback to OFFICIAL_CATEGORIES
  const sidebarCategories: { name: string; slug: string; count: number | null }[] =
    dbCategories.length > 0
      ? dbCategories.map((c: any) => ({
          name: c.name,
          slug: c.slug,
          count: c._count?.products || 0,
        }))
      : OFFICIAL_CATEGORIES.map((c) => ({ name: c.name, slug: c.slug, count: null }));

  // Build real category-aware brand list with product counts from Supabase
  const brandCountMap = new Map<string, { name: string; slug: string; count: number }>();
  for (const row of categoryBrandRows) {
    if (!row.brand) continue;
    const key = row.brand.slug.toLowerCase();
    const existing = brandCountMap.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      brandCountMap.set(key, {
        name: formatBrandDisplay(row.brand.name),
        slug: row.brand.slug,
        count: 1,
      });
    }
  }

  // Ensure any currently selected brand in URL remains visible & uncheckable even if count is 0
  if (brandList && brandList.length > 0) {
    for (const selectedSlug of brandList) {
      const key = selectedSlug.toLowerCase();
      if (!brandCountMap.has(key)) {
        const matchedBrand = allDbBrands.find(
          (b: any) => b.slug.toLowerCase() === key || b.name.toLowerCase() === key
        );
        brandCountMap.set(key, {
          name: matchedBrand ? formatBrandDisplay(matchedBrand.name) : formatBrandDisplay(selectedSlug),
          slug: matchedBrand ? matchedBrand.slug : selectedSlug,
          count: 0,
        });
      }
    }
  }

  const filterConfig = getCategoryFilterConfig(canonicalCategory);
  const dynamicBrands = Array.from(brandCountMap.values()).sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name)
  );

  // Helper to build clean /shop query URLs
  const buildShopHref = (overrides: {
    category?: string | null;
    brand?: string[] | null;
    condition?: string[] | null;
    minPrice?: number | null;
    maxPrice?: number | null;
    availability?: "in_stock" | "all" | null;
    q?: string | null;
    sort?: string | null;
  }) => {
    const q = new URLSearchParams();
    const nextCategory = overrides.category === undefined ? rawCategory : overrides.category;
    const nextBrand = overrides.brand === undefined ? brandList : overrides.brand;
    const nextCondition = overrides.condition === undefined ? conditionList : overrides.condition;
    const nextMin = overrides.minPrice === undefined ? minPrice : overrides.minPrice;
    const nextMax = overrides.maxPrice === undefined ? maxPrice : overrides.maxPrice;
    const nextAvail = overrides.availability === undefined ? availability : overrides.availability;
    const nextQ = overrides.q === undefined ? rawQuery : overrides.q;
    const nextSort = overrides.sort === undefined ? sort : overrides.sort;

    if (nextQ) q.set("q", nextQ);
    if (nextCategory) q.set("category", nextCategory);
    if (nextBrand) nextBrand.forEach((b) => q.append("brand", b));
    if (nextCondition) nextCondition.forEach((c) => q.append("condition", c));
    if (nextMin !== undefined && nextMin !== null) q.set("minPrice", nextMin.toString());
    if (nextMax !== undefined && nextMax !== null) q.set("maxPrice", nextMax.toString());
    if (nextAvail === "in_stock") q.set("availability", "in_stock");
    if (nextSort && nextSort !== "featured") q.set("sort", nextSort);

    const qs = q.toString();
    return qs ? `/shop?${qs}` : "/shop";
  };

  const hasActiveFilters =
    Boolean(rawQuery) ||
    Boolean(rawCategory) ||
    Boolean(brandList?.length) ||
    Boolean(conditionList?.length) ||
    minPrice !== undefined ||
    maxPrice !== undefined ||
    availability === "in_stock";

  return (
    <div className="bg-white min-h-screen py-2.5 sm:py-8 border-t border-slate-100">
      <div className="max-w-[1240px] mx-auto px-3 sm:px-6">
        {/* Breadcrumb & Title */}
        <div className="mb-2 sm:mb-6">
          <nav className="hidden lg:flex items-center gap-2 text-xs font-light text-slate-400 mb-1.5">
            <Link href="/" prefetch={true} className="hover:text-slate-800 transition-colors">
              Home
            </Link>
            <span>/</span>
            {rawCategory ? (
              <>
                <Link href="/shop" prefetch={true} className="hover:text-slate-800 transition-colors">
                  Shop
                </Link>
                <span>/</span>
                <span className="text-slate-800 font-normal truncate">{pageTitle}</span>
              </>
            ) : (
              <span className="text-slate-800 font-normal">Shop All Products</span>
            )}
          </nav>

          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 sm:gap-3">
            <div>
              <h1 className="text-base sm:text-2xl font-light text-slate-800 tracking-wide uppercase truncate">
                {pageTitle}
              </h1>
              <p className="text-[11px] sm:text-xs font-extralight text-slate-500 mt-0.5">
                Showing {products.length} {products.length === 1 ? "product" : "products"}
                {availability === "in_stock" ? " in stock" : ""}
                {rawQuery ? ` matching "${rawQuery}"` : ""}
                {pageDescription ? <span className="hidden sm:inline"> • {pageDescription}</span> : null}
              </p>
            </div>

            {/* Desktop Sorting Dropdown (mobile uses sticky toolbar in ShopControlsClient) */}
            <div className="hidden lg:flex items-center gap-3">
              <form method="GET" action="/shop" className="flex items-center gap-2">
                {rawQuery && <input type="hidden" name="q" value={rawQuery} />}
                {rawCategory && <input type="hidden" name="category" value={rawCategory} />}
                {brandList?.map((b) => (
                  <input key={b} type="hidden" name="brand" value={b} />
                ))}
                {conditionList?.map((c) => (
                  <input key={c} type="hidden" name="condition" value={c} />
                ))}
                {minPrice !== undefined && <input type="hidden" name="minPrice" value={minPrice} />}
                {maxPrice !== undefined && <input type="hidden" name="maxPrice" value={maxPrice} />}
                {availability === "in_stock" && (
                  <input type="hidden" name="availability" value="in_stock" />
                )}

                <label htmlFor="sort" className="text-xs font-light text-slate-500 flex items-center gap-1">
                  <ArrowUpDown className="w-3 h-3 stroke-[1.5]" /> Sort:
                </label>
                <select
                  id="sort"
                  name="sort"
                  defaultValue={sort}
                  className="bg-white border border-[#EBEBEB] rounded px-3 py-1.5 text-xs font-light text-slate-700 focus:outline-none focus:border-amber-400"
                >
                  <option value="featured">Featured First</option>
                  <option value="price_asc">Price: Low to High (₦)</option>
                  <option value="price_desc">Price: High to Low (₦)</option>
                  <option value="newest">Newest Arrivals</option>
                  <option value="discount">Biggest Discounts</option>
                  <option value="rating">Best Sellers</option>
                </select>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-[#FFB200] hover:bg-[#FFA500] text-white rounded text-xs font-light uppercase tracking-wider transition-colors shadow-2xs cursor-pointer"
                >
                  Apply
                </button>
              </form>
            </div>
          </div>
        </div>

        {/* Mobile & Desktop Search Bar + Category Shortcuts + Mobile Filter Sheet */}
        <ShopControlsClient
          categories={sidebarCategories}
          brands={dynamicBrands}
          conditions={filterConfig.conditions}
          budgetRanges={filterConfig.budgetRanges}
          totalCount={products.length}
          activeQuery={rawQuery}
          activeCategory={rawCategory || null}
          activeBrands={brandList || []}
          activeConditions={conditionList || []}
          activeMinPrice={minPrice}
          activeMaxPrice={maxPrice}
          activeAvailability={availability}
          activeSort={sort}
        />

        {/* Active Filter Chips (Desktop only — mobile keeps count inside the single Filters icon button so products stay at the top) */}
        {hasActiveFilters && (
          <div className="hidden lg:flex flex-wrap items-center gap-2 mb-5 p-3 bg-white rounded-lg border border-[#EBEBEB]">
            <span className="text-xs font-light text-slate-700">Active Filters:</span>
            {rawQuery && (
              <Link
                href={buildShopHref({ q: null })}
                prefetch={false}
                rel="nofollow"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-100 text-slate-800 text-xs font-light border border-slate-200 hover:bg-slate-200 transition-colors"
                title="Clear search query"
              >
                <span>&ldquo;{rawQuery}&rdquo;</span>
                <X className="w-3 h-3 text-slate-500" />
              </Link>
            )}
            {availability === "in_stock" && (
              <Link
                href={buildShopHref({ availability: "all" })}
                prefetch={false}
                rel="nofollow"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-50 text-emerald-800 text-xs font-light border border-emerald-200 hover:bg-emerald-100 transition-colors"
              >
                <span>In Stock Only</span>
                <X className="w-3 h-3 text-emerald-600" />
              </Link>
            )}
            {rawCategory && (
              <Link
                href={buildShopHref({ category: null, brand: null })}
                prefetch={false}
                rel="nofollow"
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-amber-50 text-amber-900 text-xs font-light border border-amber-200 hover:bg-amber-100 transition-colors"
                title="Remove category filter"
              >
                <span>Category: {pageTitle}</span>
                <X className="w-3 h-3 text-amber-700" />
              </Link>
            )}
            {brandList?.map((b) => {
              const matched = dynamicBrands.find((db) => db.slug.toLowerCase() === b.toLowerCase());
              const remaining = brandList.filter((item) => item.toLowerCase() !== b.toLowerCase());
              return (
                <Link
                  key={b}
                  href={buildShopHref({ brand: remaining.length > 0 ? remaining : null })}
                  prefetch={false}
                  rel="nofollow"
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-slate-50 text-slate-700 text-xs font-light border border-slate-200 hover:bg-slate-100 transition-colors"
                  title="Remove brand filter"
                >
                  <span>Brand: {matched?.name || formatBrandDisplay(b)}</span>
                  <X className="w-3 h-3 text-slate-500" />
                </Link>
              );
            })}
            {conditionList?.map((c) => {
              const remaining = conditionList.filter((item) => item !== c);
              return (
                <Link
                  key={c}
                  href={buildShopHref({ condition: remaining.length > 0 ? remaining : null })}
                  prefetch={false}
                  rel="nofollow"
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-slate-50 text-slate-700 text-xs font-light border border-slate-200 hover:bg-slate-100 transition-colors"
                  title="Remove condition filter"
                >
                  <span>Condition: {c.replace(/_/g, " ")}</span>
                  <X className="w-3 h-3 text-slate-500" />
                </Link>
              );
            })}
            {(minPrice !== undefined || maxPrice !== undefined) && (
              <Link
                href={buildShopHref({ minPrice: null, maxPrice: null })}
                prefetch={false}
                rel="nofollow"
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-slate-50 text-slate-700 text-xs font-light border border-slate-200 hover:bg-slate-100 transition-colors"
                title="Remove price filter"
              >
                <span>Price: {formatNaira(minPrice || 0)} – {maxPrice ? formatNaira(maxPrice) : "Any"}</span>
                <X className="w-3 h-3 text-slate-500" />
              </Link>
            )}
            <Link
              href="/shop"
              prefetch={false}
              rel="nofollow"
              className="text-xs font-light text-red-500 hover:underline ml-auto flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" /> Clear All Filters
            </Link>
          </div>
        )}

        {/* Main Catalog Layout: Sidebar (Desktop Only) + Product Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Sidebar Filters (Desktop Only — mobile uses ShopControlsClient bottom sheet) */}
          <aside className="hidden lg:block lg:col-span-3 bg-white p-5 rounded border border-[#EBEBEB] space-y-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-light text-xs uppercase tracking-[0.16em] text-slate-800 flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#FFB200] stroke-[1.5]" /> Department &amp; Filters
              </h3>
              {hasActiveFilters && (
                <Link href="/shop" prefetch={false} rel="nofollow" className="text-[11px] font-light text-amber-600 hover:underline">
                  Reset
                </Link>
              )}
            </div>

            {/* Filter 0: Availability */}
            <div>
              <h4 className="text-xs font-normal uppercase tracking-wider text-slate-800 mb-2">
                Availability
              </h4>
              <Link
                href={buildShopHref({ availability: availability === "in_stock" ? "all" : "in_stock" })}
                prefetch={false}
                rel="nofollow"
                className={`flex items-center justify-between px-2.5 py-1.5 rounded text-xs font-light border transition-colors ${
                  availability === "in_stock"
                    ? "bg-emerald-50 border-emerald-400 text-emerald-900 font-normal"
                    : "border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                <span>In Stock Only</span>
                <span>{availability === "in_stock" ? "✓" : ""}</span>
              </Link>
            </div>

            {/* Filter 1: Live Categories from Supabase */}
            <div>
              <h4 className="text-xs font-normal uppercase tracking-wider text-slate-800 mb-2.5">
                Categories
              </h4>
              <ul className="space-y-1 text-xs">
                <li>
                  <Link
                    href={buildShopHref({ category: null, brand: null })}
                    prefetch={false}
                    rel="nofollow"
                    className={`block px-2.5 py-1.5 rounded font-light transition-colors ${
                      !rawCategory
                        ? "bg-[#FFB200] text-white font-normal"
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    }`}
                  >
                    All Categories
                  </Link>
                </li>
                {sidebarCategories.map((cat) => {
                  const isSelected =
                    Boolean(rawCategory) &&
                    (activeDbCategory?.slug.toLowerCase() === cat.slug.toLowerCase() ||
                      rawCategory?.toLowerCase() === cat.slug.toLowerCase());
                  return (
                    <li key={cat.slug}>
                      <Link
                        href={buildShopHref({ category: cat.slug, brand: null })}
                        prefetch={false}
                        rel="nofollow"
                        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded font-light transition-colors ${
                          isSelected
                            ? "bg-[#FFB200] text-white font-normal"
                            : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                        }`}
                      >
                        <span className="truncate">{cat.name}</span>
                        <span
                          className={`text-[10px] flex-shrink-0 ${
                            isSelected ? "text-white" : "text-slate-400"
                          }`}
                        >
                          {cat.count !== null ? `(${cat.count})` : isSelected ? "●" : ""}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Filter 2: Real Database Brands Scoped to Selected Category */}
            <div className="pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between mb-2.5 gap-2">
                <h4 className="text-xs font-normal uppercase tracking-wider text-slate-800">
                  Brands
                </h4>
                {rawCategory && (
                  <span className="text-[10px] font-extralight text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded truncate max-w-[140px]">
                    {pageTitle}
                  </span>
                )}
              </div>
              {dynamicBrands.length === 0 ? (
                <p className="text-[11px] font-extralight text-slate-400">
                  No brands currently stocked in this category.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {dynamicBrands.map((b) => {
                    const isChecked = Boolean(
                      brandList?.some(
                        (item) =>
                          item.toLowerCase() === b.slug.toLowerCase() ||
                          item.toLowerCase() === b.name.toLowerCase()
                      )
                    );
                    const newBrands = isChecked
                      ? (brandList || []).filter(
                          (item) =>
                            item.toLowerCase() !== b.slug.toLowerCase() &&
                            item.toLowerCase() !== b.name.toLowerCase()
                        )
                      : [...(brandList || []), b.slug];

                    return (
                      <Link
                        key={b.slug}
                        href={buildShopHref({ brand: newBrands.length > 0 ? newBrands : null })}
                        prefetch={false}
                        rel="nofollow"
                        className="flex items-center justify-between text-xs font-light text-slate-600 hover:text-slate-900 py-0.5 group"
                      >
                        <span className={isChecked ? "font-normal text-amber-600" : ""}>
                          {b.name}{" "}
                          <span className="text-[10px] text-slate-400 font-extralight">
                            ({b.count})
                          </span>
                        </span>
                        <span
                          className={`w-3.5 h-3.5 rounded border flex items-center justify-center text-[10px] ${
                            isChecked
                              ? "bg-[#FFB200] border-[#FFB200] text-white"
                              : "border-slate-300 group-hover:border-slate-400"
                          }`}
                        >
                          {isChecked && "✓"}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Filter 3: Condition */}
            <div className="pt-4 border-t border-slate-100">
              <h4 className="text-xs font-normal uppercase tracking-wider text-slate-800 mb-2.5">
                Condition
              </h4>
              <div className="space-y-1 text-xs">
                {filterConfig.conditions.map((cond) => {
                  const isSelected = Boolean(conditionList?.includes(cond.val));
                  const nextConditions = isSelected
                    ? (conditionList || []).filter((c) => c !== cond.val)
                    : [...(conditionList || []), cond.val];

                  return (
                    <Link
                      key={cond.val}
                      href={buildShopHref({
                        condition: nextConditions.length > 0 ? nextConditions : null,
                      })}
                      prefetch={false}
                      rel="nofollow"
                      className={`block px-2.5 py-1.5 rounded font-light transition-colors ${
                        isSelected
                          ? "bg-slate-900 text-white font-normal"
                          : "text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {cond.label}
                    </Link>
                  );
                })}
              </div>
            </div>

            {/* Filter 4: Budget Price Ranges in Naira (Toggleable) */}
            <div className="pt-4 border-t border-slate-100">
              <h4 className="text-xs font-normal uppercase tracking-wider text-slate-800 mb-2.5">
                Budget (₦)
              </h4>
              <div className="space-y-1 text-xs">
                {filterConfig.budgetRanges.map((range, idx) => {
                  const isRangeActive = minPrice === range.min && maxPrice === range.max;

                  return (
                    <Link
                      key={idx}
                      href={buildShopHref({
                        minPrice: isRangeActive ? null : range.min ?? null,
                        maxPrice: isRangeActive ? null : range.max ?? null,
                      })}
                      prefetch={false}
                      rel="nofollow"
                      className={`block px-2.5 py-1.5 rounded transition-colors font-light ${
                        isRangeActive
                          ? "bg-amber-100/70 text-amber-900 font-normal border border-amber-300/60"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      {range.label}
                    </Link>
                  );
                })}
              </div>
            </div>

            {/* Smart Finder Widget Promo */}
            <div className="pt-4 border-t border-slate-100 bg-amber-50/50 -mx-5 -mb-5 p-5 rounded-b border-t border-amber-100">
              <h5 className="font-normal text-xs text-amber-900 mb-1">Confused by specs?</h5>
              <p className="text-[11px] font-extralight text-amber-800 leading-snug mb-3">
                Let our technical specialists recommend the exact hardware for your setup.
              </p>
              <a
                href="https://wa.me/2348067150130?text=Hello%20GuaranteedTech,%20I%20need%20a%20hardware%20recommendation"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full block text-center py-2 bg-[#FFB200] hover:bg-[#FFA500] text-slate-950 font-normal text-xs uppercase tracking-wider rounded transition-colors shadow-2xs"
              >
                Chat with Technician
              </a>
            </div>
          </aside>

          {/* Right Product Grid */}
          <main id="shop-products-top" className="lg:col-span-9 scroll-mt-28">
            {products.length === 0 ? (
              <div className="bg-white rounded border border-[#EBEBEB] p-12 text-center space-y-4">
                <div className="w-14 h-14 rounded-full bg-slate-50 flex items-center justify-center mx-auto text-slate-400">
                  <Filter className="w-6 h-6 stroke-[1.5]" />
                </div>
                <h3 className="text-base font-light text-slate-800 uppercase tracking-wide">
                  No products matched your exact filter combination
                </h3>
                <p className="text-xs font-extralight text-slate-400 max-w-md mx-auto">
                  Try clearing some brand or budget filters, or reach out directly to our sourcing desk on WhatsApp for instant inventory confirmation.
                </p>
                <div className="flex justify-center gap-3 pt-2">
                  <Link
                    href="/shop"
                    className="px-5 py-2 bg-[#FFB200] text-slate-950 font-light text-xs uppercase tracking-wider rounded hover:bg-[#FFA500] transition-colors"
                  >
                    Reset All Filters
                  </Link>
                  <a
                    href="https://wa.me/2348067150130"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-5 py-2 border border-emerald-500/40 text-emerald-700 bg-emerald-50/50 font-light text-xs uppercase tracking-wider rounded hover:bg-emerald-100 transition-colors"
                  >
                    WhatsApp Enquiry
                  </a>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-5">
                {products.map((p: any) => (
                  <ProductCard key={p.id} product={p as any} />
                ))}
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
