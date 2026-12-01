import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import prisma from "@/lib/prisma";
import { getFilteredProducts, buildCategoryWhere } from "@/lib/search";
import { normalizeCategorySlug, getCategoryMetadata, getCategoryFilterConfig } from "@/lib/categories";
import { ProductCard } from "@/components/ui/ProductCard";
import { ChevronRight, ArrowUpDown, Filter, Sparkles, MessageSquare, X } from "lucide-react";

interface CategoryPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    sort?: string;
    brand?: string | string[];
    condition?: string | string[];
    minPrice?: string;
    maxPrice?: string;
  }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const dbCat = await prisma.category.findFirst({
    where: { slug: { equals: slug, mode: "insensitive" } },
    select: { name: true, description: true },
  });
  const canonicalSlug = normalizeCategorySlug(slug) || slug;
  const meta = getCategoryMetadata(canonicalSlug);
  const title = dbCat?.name || meta.name;
  const description = dbCat?.description || meta.description;

  return {
    title: `${title} | GuaranteedTech Nigeria`,
    description,
    openGraph: {
      title: `${title} — GuaranteedTech Nigeria`,
      description,
      url: `https://www.guaranteedtech.org/products/category/${slug}`,
    },
  };
}

export default async function CategoryListingPage({
  params,
  searchParams,
}: CategoryPageProps) {
  const { slug } = await params;
  const queryParams = await searchParams;

  const canonicalSlug = normalizeCategorySlug(slug);
  const effectiveCategorySlug = canonicalSlug || slug;

  // Normalize filters
  const brandList = Array.isArray(queryParams.brand)
    ? queryParams.brand
    : queryParams.brand
    ? [queryParams.brand]
    : undefined;

  const conditionList = Array.isArray(queryParams.condition)
    ? queryParams.condition
    : queryParams.condition
    ? [queryParams.condition]
    : undefined;

  const minPrice = queryParams.minPrice ? parseFloat(queryParams.minPrice) : undefined;
  const maxPrice = queryParams.maxPrice ? parseFloat(queryParams.maxPrice) : undefined;
  const sort = (queryParams.sort as any) || "featured";

  const dbCategory = await prisma.category.findFirst({
    where: {
      OR: [
        { slug: { equals: slug, mode: "insensitive" } },
        { slug: { equals: effectiveCategorySlug, mode: "insensitive" } },
      ],
    },
    include: {
      subcategories: true,
    },
  });

  if (!dbCategory && !canonicalSlug) {
    notFound();
  }

  const queryCategorySlug = dbCategory?.slug || effectiveCategorySlug;
  const categoryWhere = buildCategoryWhere(queryCategorySlug);
  const meta = getCategoryMetadata(queryCategorySlug);
  const filterConfig = getCategoryFilterConfig(queryCategorySlug);

  // Query filtered products, category-scoped brands, and other categories
  const [products, categoryBrandRows, allCategories] = await Promise.all([
    getFilteredProducts({
      category: queryCategorySlug,
      brand: brandList,
      condition: conditionList as any,
      minPrice,
      maxPrice,
      sort,
    }),
    prisma.product.findMany({
      where: {
        isPublished: true,
        isArchived: false,
        ...(categoryWhere ? { category: categoryWhere } : {}),
      },
      select: {
        brand: { select: { id: true, name: true, slug: true } },
      },
    }),
    prisma.category.findMany({
      where: { parentId: null, isPublished: true },
      orderBy: { displayOrder: "asc" },
      select: { id: true, name: true, slug: true },
    }),
  ]);

  const brandCountMap = new Map<string, { name: string; slug: string; count: number }>();
  for (const row of categoryBrandRows) {
    if (!row.brand) continue;
    const key = row.brand.slug.toLowerCase();
    const existing = brandCountMap.get(key);
    const displayName = row.brand.name.charAt(0).toUpperCase() + row.brand.name.slice(1);
    if (existing) {
      existing.count += 1;
    } else {
      brandCountMap.set(key, { name: displayName, slug: row.brand.slug, count: 1 });
    }
  }
  const availableBrands = Array.from(brandCountMap.values()).sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name)
  );

  const buildCategoryHref = (overrides: {
    brand?: string[] | null;
    condition?: string[] | null;
    sort?: string | null;
  }) => {
    const q = new URLSearchParams();
    const nextBrand = overrides.brand === undefined ? brandList : overrides.brand;
    const nextCondition = overrides.condition === undefined ? conditionList : overrides.condition;
    const nextSort = overrides.sort === undefined ? sort : overrides.sort;
    if (nextBrand) nextBrand.forEach((b) => q.append("brand", b));
    if (nextCondition) nextCondition.forEach((c) => q.append("condition", c));
    if (minPrice !== undefined) q.set("minPrice", minPrice.toString());
    if (maxPrice !== undefined) q.set("maxPrice", maxPrice.toString());
    if (nextSort && nextSort !== "featured") q.set("sort", nextSort);
    const qs = q.toString();
    return qs ? `/products/category/${slug}?${qs}` : `/products/category/${slug}`;
  };

  const categoryTitle = dbCategory?.name || meta.name;
  const categoryDesc = dbCategory?.description || meta.description;

  return (
    <div className="bg-white min-h-screen py-8 border-t border-slate-100">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
        {/* Breadcrumb Navigation */}
        <nav className="flex items-center gap-2 text-xs font-light text-slate-400 mb-4 flex-wrap">
          <Link href="/" className="hover:text-slate-800 transition-colors">
            Home
          </Link>
          <ChevronRight className="w-3 h-3 text-slate-300" />
          <Link href="/shop" className="hover:text-slate-800 transition-colors">
            Categories
          </Link>
          <ChevronRight className="w-3 h-3 text-slate-300" />
          <span className="text-slate-800 font-normal">{categoryTitle}</span>
        </nav>

        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-100 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="bg-[#FFB200] text-white text-[10px] font-medium uppercase tracking-[0.16em] px-2.5 py-0.5 rounded-full">
                Certified Category
              </span>
              <span className="text-[11px] font-extralight text-slate-400">
                Payment on Delivery Available
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-light text-slate-900 tracking-tight uppercase">
              {categoryTitle}
            </h1>
            <p className="text-xs sm:text-sm font-extralight text-slate-500 mt-1 max-w-2xl leading-relaxed">
              {categoryDesc}
            </p>
          </div>

          {/* Sort Dropdown */}
          <div className="flex items-center gap-2">
            <form method="GET" className="flex items-center gap-2">
              {brandList?.map((b) => (
                <input key={b} type="hidden" name="brand" value={b} />
              ))}
              {conditionList?.map((c) => (
                <input key={c} type="hidden" name="condition" value={c} />
              ))}
              {minPrice !== undefined && <input type="hidden" name="minPrice" value={minPrice} />}
              {maxPrice !== undefined && <input type="hidden" name="maxPrice" value={maxPrice} />}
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
                className="px-3.5 py-1.5 bg-[#FFB200] hover:bg-[#FFA500] text-white rounded text-xs font-light uppercase tracking-wider transition-colors shadow-xs cursor-pointer"
              >
                Apply
              </button>
            </form>
          </div>
        </div>

        {/* Category-Scoped Brand & Condition Filter Bar */}
        {(availableBrands.length > 0 || (brandList && brandList.length > 0) || (conditionList && conditionList.length > 0)) && (
          <div className="flex flex-wrap items-center gap-2 mb-6 pb-4 border-b border-slate-100">
            <span className="text-xs font-light text-slate-500 flex items-center gap-1 mr-1">
              <Filter className="w-3 h-3 text-[#FFB200]" /> Brands:
            </span>
            <Link
              href={buildCategoryHref({ brand: null })}
              prefetch={true}
              className={`px-3 py-1 rounded-full text-xs font-light transition-colors border ${
                !brandList?.length
                  ? "bg-[#FFB200] border-[#FFB200] text-white font-normal"
                  : "bg-slate-50 border-slate-200 text-slate-700 hover:border-amber-400"
              }`}
            >
              All Brands
            </Link>
            {availableBrands.map((b) => {
              const isSelected = Boolean(
                brandList?.some(
                  (item) =>
                    item.toLowerCase() === b.slug.toLowerCase() ||
                    item.toLowerCase() === b.name.toLowerCase()
                )
              );
              const nextBrands = isSelected
                ? (brandList || []).filter(
                    (item) =>
                      item.toLowerCase() !== b.slug.toLowerCase() &&
                      item.toLowerCase() !== b.name.toLowerCase()
                  )
                : [...(brandList || []), b.slug];

              return (
                <Link
                  key={b.slug}
                  href={buildCategoryHref({ brand: nextBrands.length > 0 ? nextBrands : null })}
                  prefetch={true}
                  className={`px-3 py-1 rounded-full text-xs font-light transition-colors border ${
                    isSelected
                      ? "bg-slate-900 border-slate-900 text-white font-normal"
                      : "bg-white border-slate-200 text-slate-700 hover:border-[#FFB200]"
                  }`}
                >
                  {b.name} ({b.count})
                </Link>
              );
            })}

            <span className="text-slate-200 mx-1 hidden sm:inline">|</span>

            {filterConfig.conditions.map((cond) => {
              const isSelected = Boolean(conditionList?.includes(cond.val));
              const nextConditions = isSelected
                ? (conditionList || []).filter((c) => c !== cond.val)
                : [...(conditionList || []), cond.val];
              return (
                <Link
                  key={cond.val}
                  href={buildCategoryHref({
                    condition: nextConditions.length > 0 ? nextConditions : null,
                  })}
                  prefetch={true}
                  className={`px-2.5 py-1 rounded text-[11px] font-light transition-colors border ${
                    isSelected
                      ? "bg-amber-100 border-amber-300 text-amber-900 font-normal"
                      : "bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300"
                  }`}
                >
                  {cond.label}
                </Link>
              );
            })}

            {(brandList?.length || conditionList?.length) ? (
              <Link
                href={`/products/category/${slug}`}
                className="ml-auto inline-flex items-center gap-1 text-xs font-light text-red-500 hover:underline"
              >
                <X className="w-3 h-3" /> Reset Filters
              </Link>
            ) : null}
          </div>
        )}

        {/* Subcategories / Quick Pill Links if available */}
        {dbCategory?.subcategories && dbCategory.subcategories.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 mb-8 pb-4 border-b border-slate-100">
            <span className="text-xs font-light text-slate-400">Subcategories:</span>
            {dbCategory.subcategories.map((sub: any) => (
              <Link
                key={sub.id}
                href={`/products/category/${sub.slug}`}
                prefetch={true}
                className="px-3 py-1 rounded-full text-xs font-light bg-slate-50 border border-slate-200 text-slate-700 hover:border-amber-400 hover:text-amber-600 transition-colors"
              >
                {sub.name}
              </Link>
            ))}
          </div>
        )}

        {/* Main Products Grid */}
        {products.length === 0 ? (
          <div className="bg-white rounded border border-[#EBEBEB] p-12 text-center space-y-4 my-8">
            <div className="w-14 h-14 rounded-full bg-amber-50 flex items-center justify-center mx-auto text-[#FFB200]">
              <Sparkles className="w-6 h-6 stroke-[1.5]" />
            </div>
            <h3 className="text-base font-light text-slate-800 uppercase tracking-wide">
              New {categoryTitle} Inventory Arriving Soon
            </h3>
            <p className="text-xs font-extralight text-slate-400 max-w-md mx-auto leading-relaxed">
              Our technicians are currently inspecting and certifying fresh batches of {categoryTitle.toLowerCase()}. Chat directly with our Aba showroom desk on WhatsApp to reserve upcoming units before they hit the site.
            </p>
            <div className="flex justify-center gap-3 pt-3 flex-wrap">
              <Link
                href="/shop"
                className="px-5 py-2.5 bg-[#FFB200] hover:bg-[#FFA500] text-white font-light text-xs uppercase tracking-wider rounded transition-colors shadow-xs"
              >
                Browse All In-Stock Hardware
              </Link>
              <a
                href={`https://wa.me/2348067150130?text=${encodeURIComponent(
                  `Hello GuaranteedTech, I am looking for ${categoryTitle} availability and pricing.`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-2.5 border border-emerald-500/40 text-emerald-800 bg-emerald-50 font-light text-xs uppercase tracking-wider rounded hover:bg-emerald-100 transition-colors flex items-center gap-1.5"
              >
                <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                WhatsApp Sourcing Desk
              </a>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between text-xs font-extralight text-slate-400 mb-6">
              <span>Showing {products.length} certified {products.length === 1 ? "unit" : "units"} in stock</span>
              <span className="text-emerald-700 font-light">✓ Certified Hardware Tested & Inspected</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {products.map((product: any) => (
                <ProductCard key={product.id} product={product as any} />
              ))}
            </div>
          </div>
        )}

        {/* Category Navigation Footer Links */}
        <div className="mt-16 pt-8 border-t border-slate-100">
          <h4 className="text-xs font-light text-slate-400 uppercase tracking-[0.16em] mb-4">
            Other Popular Hardware Categories
          </h4>
          <div className="flex flex-wrap gap-2.5">
            {allCategories.map((c: any) => (
              <Link
                key={c.id}
                href={`/products/category/${c.slug}`}
                prefetch={true}
                className="px-3.5 py-1.5 rounded bg-slate-50 text-slate-700 text-xs font-light hover:bg-[#FFB200] hover:text-white transition-colors"
              >
                {c.name}
              </Link>
            ))}
            <Link
              href="/shop"
              prefetch={true}
              className="px-3.5 py-1.5 rounded bg-slate-900 text-white text-xs font-light hover:bg-slate-800 transition-colors"
            >
              All Hardware Catalog &rarr;
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
