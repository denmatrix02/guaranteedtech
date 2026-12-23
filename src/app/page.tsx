import React from "react";
import Link from "next/link";
import prisma from "@/lib/prisma";
import { formatNaira } from "@/lib/currency";
import { CarouselContainer } from "@/components/ui/CarouselContainer";
import { CategoryCarousel } from "@/components/home/CategoryCarousel";
import { PromoCountdownBanner } from "@/components/home/PromoCountdownBanner";
import { HomepageMatrixMobile } from "@/components/home/HomepageMatrixMobile";
import {
  ShoppingCart,
  Award,
  Tag,
  CheckCircle2,
  ArrowRight,
  ExternalLink,
  Truck,
} from "lucide-react";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  // Query DB to verify active products, live promotion, categories, and dynamic CMS sections
  const [
    featuredDbProducts,
    bestSellerDbProducts,
    latestPostsDbSection,
    instagramGallerySection,
    livePromo,
    dbCategories,
    dbBrands,
    dbProducts,
    collectionSections,
  ] = await Promise.all([
    prisma.product.findMany({
      where: { isFeatured: true, availabilityStatus: "IN_STOCK", isArchived: false, isPublished: true },
      take: 6,
      orderBy: { createdAt: "desc" },
      include: {
        brand: true,
        category: true,
        images: { orderBy: { displayOrder: "asc" } },
        reviews: { where: { isApproved: true }, select: { rating: true } },
      },
    }),
    prisma.product.findMany({
      where: { isPublished: true, isArchived: false },
      take: 12,
      orderBy: [{ salesCount: "desc" }, { isBestSeller: "desc" }, { createdAt: "desc" }],
      include: {
        brand: true,
        category: true,
        images: { orderBy: { displayOrder: "asc" } },
        reviews: { where: { isApproved: true }, select: { rating: true } },
      },
    }),
    prisma.homepageSection.findUnique({
      where: { sectionKey: "latest_posts" },
      include: {
        banners: {
          where: { isPublished: true },
          orderBy: { displayOrder: "asc" },
        },
      },
    }),
    prisma.homepageSection.findUnique({
      where: { sectionKey: "instagram_gallery" },
      include: {
        banners: {
          where: { isPublished: true },
          orderBy: { displayOrder: "asc" },
        },
      },
    }),
    prisma.promotion.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.category.findMany({
      where: { isPublished: true },
      orderBy: { displayOrder: "asc" },
    }),
    prisma.brand.findMany({
      where: { isPublished: true },
      orderBy: { name: "asc" },
      take: 8,
      select: { name: true, slug: true },
    }),
    // Fetch latest published products for 4-column matrix
    prisma.product.findMany({
      where: { isPublished: true, isArchived: false },
      take: 24,
      orderBy: { createdAt: "desc" },
      include: {
        brand: true,
        category: true,
        images: { orderBy: { displayOrder: "asc" } },
        reviews: { where: { isApproved: true }, select: { rating: true } },
      },
    }),
    // Fetch admin collection configurations
    prisma.homepageSection.findMany({
      where: {
        sectionKey: {
          in: ["featured_products", "latest_items", "best_reviewed", "on_sale", "best_sellers"],
        },
      },
    }),
  ]);

  // Dynamic mapped categories from database
  const dynamicCategories = dbCategories && dbCategories.length > 0
    ? dbCategories.map((c: any) => ({
        name: c.name,
        slug: c.slug,
        iconName: c.iconName || "Laptop",
        badge: c.isPopular ? "Popular" : undefined,
        image: c.imageUrl || `/images/categories/${c.slug}.svg`,
        description: c.description || "",
      }))
    : undefined;

  // 1. Categories exact 1:1 match from reference UI (01 Home.jpg) with verified dedicated routes
  const uiCategories = [
    { name: "Printers", image: "/images/ui/category_1.jpg", href: "/shop?category=a4-printers" },
    { name: "Projectors", image: "/images/ui/category_2.jpg", href: "/shop?category=projectors" },
    { name: "Equipment", image: "/images/ui/category_3.jpg", href: "/shop?category=other-accessories" },
    { name: "Desktops", image: "/images/ui/category_4.jpg", href: "/shop?category=desktops" },
    { name: "Inks & Toner", image: "/images/ui/category_5.jpg", href: "/shop?category=toner" },
    { name: "Laptops", image: "/images/ui/category_6.jpg", href: "/shop?category=laptops" },
  ];

  // 2. Resolve Admin Collections & Dynamic Configuration
  const getSection = (key: string) => collectionSections?.find((s: any) => s.sectionKey === key);
  const bestSellersSec = getSection("best_sellers");
  const featuredSec = getSection("featured_products");
  const latestSec = getSection("latest_items");
  const bestReviewedSec = getSection("best_reviewed");
  const onSaleSec = getSection("on_sale");

  const parseConfig = (sec: any) => {
    try {
      return sec?.configJson ? JSON.parse(sec.configJson) : {};
    } catch {
      return {};
    }
  };

  const bestSellersConfig = parseConfig(bestSellersSec);
  const featuredConfig = parseConfig(featuredSec);
  const latestConfig = parseConfig(latestSec);
  const bestReviewedConfig = parseConfig(bestReviewedSec);
  const onSaleConfig = parseConfig(onSaleSec);

  // Helper to resolve curated products or fallback
  const allDbPool = [...dbProducts, ...bestSellerDbProducts, ...featuredDbProducts];
  const uniqueProductMap = new Map(allDbPool.map((p: any) => [p.id, p]));

  // Fetch any admin-curated product IDs that fell outside the initial query window
  const allCuratedIds = Array.from(
    new Set(
      [
        bestSellersConfig.productIds,
        featuredConfig.productIds,
        latestConfig.productIds,
        bestReviewedConfig.productIds,
        onSaleConfig.productIds,
      ]
        .filter((ids): ids is string[] => Array.isArray(ids))
        .flat()
        .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    )
  );
  const missingCuratedIds = allCuratedIds.filter((id) => !uniqueProductMap.has(id));
  if (missingCuratedIds.length > 0) {
    const missingProducts = await prisma.product.findMany({
      where: { id: { in: missingCuratedIds }, isPublished: true, isArchived: false },
      include: {
        brand: true,
        category: true,
        images: { orderBy: { displayOrder: "asc" } },
        reviews: { where: { isApproved: true }, select: { rating: true } },
      },
    });
    for (const mp of missingProducts) {
      uniqueProductMap.set(mp.id, mp);
    }
  }
  const uniqueDbProducts = Array.from(uniqueProductMap.values());

  const resolveCuratedOrFallback = (
    curatedIds: string[] | undefined,
    fallbackList: any[],
    limit: number
  ) => {
    if (curatedIds && Array.isArray(curatedIds) && curatedIds.length > 0) {
      const curated = curatedIds
        .map((id) => uniqueProductMap.get(id))
        .filter(Boolean);
      if (curated.length > 0) {
        return curated.slice(0, limit);
      }
    }
    return fallbackList.slice(0, limit);
  };

  // Preserve primary items in order and pad up to `limit` without duplicates (preferring IN_STOCK items)
  const fillUpToLimit = (primaryList: any[], fallbackPool: any[], limit: number) => {
    const result: any[] = [];
    const seen = new Set<string>();
    const pushUnique = (item: any) => {
      if (!item || !item.id || seen.has(item.id) || result.length >= limit) return;
      seen.add(item.id);
      result.push(item);
    };

    for (const item of primaryList) pushUnique(item);
    if (result.length < limit) {
      for (const item of fallbackPool) {
        if (item?.availabilityStatus === "IN_STOCK") pushUnique(item);
      }
    }
    if (result.length < limit) {
      for (const item of fallbackPool) pushUnique(item);
    }
    return result.slice(0, limit);
  };

  // Best Sellers (Curated IDs or Ranked by Actual Sales Records)
  const sortedBySales = [...bestSellerDbProducts].sort((a, b) => (b.salesCount || 0) - (a.salesCount || 0));
  const resolvedBestSellerProducts = resolveCuratedOrFallback(
    bestSellersConfig.productIds,
    sortedBySales.length > 0 ? sortedBySales : dbProducts,
    8
  );

  const bestSellers = resolvedBestSellerProducts.map((p: any) => {
    const revCount = p.reviews?.length || 0;
    const avgRating =
      revCount > 0
        ? Number((p.reviews.reduce((sum: number, r: any) => sum + r.rating, 0) / revCount).toFixed(1))
        : null;

    return {
      id: p.id,
      name: p.name,
      price: p.basePrice,
      image: p.images?.[0]?.url || "/images/ui/bestseller_2.jpg",
      slug: p.slug,
      brand: p.brand?.name,
      category: p.category?.name,
      salesCount: p.salesCount || 0,
      rating: avgRating,
      reviewCount: revCount,
    };
  });

  // 3. 4-Column Product Matrix Data (Featured, Latest Items, Best Reviewed, On Sale)
  const resolvedFeatured = resolveCuratedOrFallback(
    featuredConfig.productIds,
    featuredDbProducts.length > 0 ? featuredDbProducts : dbProducts.filter((p: any) => p.isFeatured),
    3
  );
  const featuredItems = fillUpToLimit(resolvedFeatured, [...sortedBySales, ...dbProducts], 3).map((p: any) => ({
    name: p.name,
    price: p.basePrice,
    image: p.images?.[0]?.url || "/images/ui/bestseller_2.jpg",
    slug: p.slug,
  }));

  const resolvedLatest = resolveCuratedOrFallback(
    latestConfig.productIds,
    dbProducts, // sorted by createdAt desc by default
    3
  );
  const latestItems = fillUpToLimit(resolvedLatest, dbProducts, 3).map((p: any) => ({
    name: p.name,
    price: p.basePrice,
    image: p.images?.[0]?.url || "/images/ui/bestseller_1.jpg",
    slug: p.slug,
  }));

  const resolvedBestReviewed = resolveCuratedOrFallback(
    bestReviewedConfig.productIds,
    dbProducts.filter((p: any) => p.bestReviewed || (p.reviews && p.reviews.length > 0)),
    3
  );
  const bestReviewedItems = fillUpToLimit(
    resolvedBestReviewed,
    [...dbProducts.slice(3), ...dbProducts],
    3
  ).map((p: any) => ({
    name: p.name,
    price: p.basePrice,
    image: p.images?.[0]?.url || "/images/ui/bestseller_3.jpg",
    slug: p.slug,
  }));

  const resolvedOnSale = resolveCuratedOrFallback(
    onSaleConfig.productIds,
    dbProducts.filter((p: any) => p.onSale || (p.discountPercent && p.discountPercent > 0)),
    3
  );
  const onSaleItems = fillUpToLimit(
    resolvedOnSale,
    [...dbProducts.slice(6), ...dbProducts],
    3
  ).map((p: any) => ({
    name: p.name,
    price: p.basePrice,
    image: p.images?.[0]?.url || "/images/ui/bestseller_4.jpg",
    slug: p.slug,
  }));

  const matrixColumns = [
    { title: "FEATURED", items: featuredItems, isPublished: featuredSec?.isPublished !== false },
    { title: "LATEST ITEMS", items: latestItems, isPublished: latestSec?.isPublished !== false },
    { title: "BEST REVIEWED", items: bestReviewedItems, isPublished: bestReviewedSec?.isPublished !== false },
    { title: "ON SALE", items: onSaleItems, isPublished: onSaleSec?.isPublished !== false },
  ].filter((c) => c.isPublished);

  // 4. Dynamic Latest Posts from Backend (linking directly to Facebook)
  const defaultFacebookUrl = "https://www.facebook.com/share/1VKj3gkgd2/?mibextid=wwXIfr";
  const posts = (latestPostsDbSection?.banners && latestPostsDbSection.banners.length > 0)
    ? latestPostsDbSection.banners.map((b: any) => ({
        id: b.id,
        tag: b.badgeText || "TECH",
        title: b.title,
        desc: b.subtitle || "",
        image: b.imageUrl || "/images/ui/post_1.jpg",
        facebookUrl: b.targetUrl || defaultFacebookUrl,
      }))
    : [
        {
          id: "p1",
          tag: "LAPTOPS",
          title: "Best Business Laptops for Nigerian Developers in 2026",
          desc: "Detailed comparison of ThinkPad T-Series vs HP EliteBook 840 for long battery life and heavy Docker workloads.",
          image: "/images/ui/post_1.jpg",
          facebookUrl: defaultFacebookUrl,
        },
        {
          id: "p2",
          tag: "SPECIAL DEAL",
          title: "HP EliteBook 850 G4 Intel Core i7",
          desc: "15.6-inch Full HD, 8GB RAM, 256GB SSD, Backlit Keyboard — Inspected & Certified.",
          image: "/images/ui/post_2.jpg",
          facebookUrl: defaultFacebookUrl,
        },
        {
          id: "p3",
          tag: "TIPS",
          title: "Extending Battery Longevity in Refurbished Laptops",
          desc: "Proven configuration tips, charging cycles, and power management settings for maximum daily endurance.",
          image: "/images/ui/post_3.jpg",
          facebookUrl: defaultFacebookUrl,
        },
        {
          id: "p4",
          tag: "SECURITY",
          title: "Why Hardware TPM 2.0 Matters for Remote Work",
          desc: "Essential enterprise security protocols for protecting proprietary company data on portable workstations.",
          image: "/images/ui/post_4.jpg",
          facebookUrl: defaultFacebookUrl,
        },
      ];

  const defaultInstagramUrl = "https://www.instagram.com/guaranteed_tech/";
  const instagramItems = (instagramGallerySection?.banners && instagramGallerySection.banners.length > 0)
    ? instagramGallerySection.banners.map((b: any) => ({
        id: b.id,
        title: b.title,
        subtitle: b.subtitle || "",
        image: b.imageUrl || "/images/ui/insta_1.jpg",
        targetUrl: b.targetUrl || defaultInstagramUrl,
      }))
    : [
        { id: "i1", title: "MacBook Pro M3 Space Black Showroom Unboxing", subtitle: "Aba Showroom", image: "/images/ui/insta_1.jpg", targetUrl: defaultInstagramUrl },
        { id: "i2", title: "Lenovo ThinkPad Fleet Batch Testing", subtitle: "Enterprise Hub", image: "/images/ui/insta_2.jpg", targetUrl: defaultInstagramUrl },
        { id: "i3", title: "HP EliteBook 840 Executive Ultrabooks", subtitle: "Verified Grade A+", image: "/images/ui/insta_3.jpg", targetUrl: defaultInstagramUrl },
        { id: "i4", title: "Dell Precision Engineering Workstations", subtitle: "Client Dispatch", image: "/images/ui/insta_4.jpg", targetUrl: defaultInstagramUrl },
        { id: "i5", title: "APC Smart-UPS Clean Power Solutions", subtitle: "Enterprise Power", image: "/images/ui/insta_5.jpg", targetUrl: defaultInstagramUrl },
        { id: "i6", title: "GuaranteedTech Flagship Aba Showroom", subtitle: "Azikiwe Road Hub", image: "/images/ui/insta_6.jpg", targetUrl: defaultInstagramUrl },
      ];

  const brandLogos =
    dbBrands && dbBrands.length > 0
      ? dbBrands.map((b: any) => b.name.toUpperCase())
      : ["HP", "DELL", "LENOVO", "CANON", "APPLE", "STARLINK"];

  return (
    <div className="flex flex-col min-h-screen bg-white">
      {/* =========================================================================
          1. HERO SECTION (FILLED WITH NO EDGES, EXACT OUTFIT TYPOGRAPHY)
          - Left: "Premium Computing for a Smarter You", extra-light paragraph, yellow "SHOP COLLECTION" button
          - Right: Keyboard image completely flush with top, bottom, and right edges
         ========================================================================= */}
      <section className="bg-white border-b border-slate-100 overflow-hidden relative min-h-[360px] sm:min-h-[420px] lg:min-h-[460px] flex items-center">
        {/* Right Keyboard Visual (FILLED WITH NO EDGES - Completely Flush) */}
        <div className="absolute right-0 top-0 bottom-0 w-full lg:w-[62%] h-full z-0 overflow-hidden pointer-events-none select-none">
          {/* Mobile Overlay: High-contrast white gradient ensuring sharp legibility */}
          <div className="lg:hidden absolute inset-0 bg-gradient-to-r from-white via-white/90 to-white/40 z-10"></div>
          {/* Desktop left-edge gradient fade to pure white */}
          <div className="hidden lg:block absolute inset-y-0 left-0 w-48 bg-gradient-to-r from-white via-white/80 to-transparent z-10"></div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/ui/hero_keyboard_flush.jpg"
            alt="Premium Computing - Buy Now Keyboard"
            className="w-full h-full object-cover object-right opacity-60 sm:opacity-80 lg:opacity-100 select-none"
          />
        </div>

        {/* Left Content Container */}
        <div className="max-w-[1240px] w-full mx-auto px-4 sm:px-6 relative z-10 py-12 lg:py-16">
          <div className="max-w-md">
            {/* Main Headline: Exact proportional hierarchy matching reference mockup */}
            <h1 className="leading-tight">
              <span className="font-bold text-2xl sm:text-3xl lg:text-[34px] text-[#1e1e1e] block tracking-tight">
                Premium Computing
              </span>
              <span className="font-normal text-2xl sm:text-3xl lg:text-[34px] text-[#1E5FB9] block tracking-tight mt-0.5">
                for a Smarter You
              </span>
            </h1>

            {/* Subtext: Proportional typography with verified high contrast */}
            <p className="font-light text-xs sm:text-[13px] text-slate-600 mt-2.5 leading-normal max-w-xs sm:max-w-sm">
              Get your computing products &mdash; all in one place.
            </p>

            <div className="pt-4 sm:pt-5">
              <Link
                href="/shop"
                className="inline-flex items-center justify-center min-h-[44px] bg-[#FFB200] hover:bg-[#E6A100] text-slate-950 font-semibold text-xs uppercase tracking-[0.14em] px-6 sm:px-7 rounded-full shadow-sm transition-colors"
              >
                SHOP COLLECTION
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          2. FOUR FEATURE VALUE PROPOSITIONS (Clear Delivery & Payment Terms)
          HOME DELIVERY | QUALITY GUARANTEE | DAILY OFFERS | GIG PICKUP CENTRE
         ========================================================================= */}
      <section className="py-6 sm:py-10 bg-white border-b border-slate-100">
        <div className="max-w-[1240px] mx-auto px-3 sm:px-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-8">
            {/* Feature 1: HOME DELIVERY — INSTANT PAYMENT */}
            <div className="flex items-start gap-3.5">
              <Truck className="w-5 h-5 text-[#FFB200] flex-shrink-0 stroke-[1.5] mt-0.5" />
              <div>
                <h4 className="font-normal text-xs uppercase tracking-[0.14em] text-slate-800">
                  HOME DELIVERY — INSTANT PAYMENT
                </h4>
                <p className="text-[11px] font-extralight text-slate-500 mt-1 leading-snug">
                  Customers choosing home delivery must complete payment before their order is dispatched.
                </p>
              </div>
            </div>

            {/* Feature 2: QUALITY GUARANTEE */}
            <div className="flex items-start gap-3.5">
              <Award className="w-5 h-5 text-[#FFB200] flex-shrink-0 stroke-[1.5] mt-0.5" />
              <div>
                <h4 className="font-normal text-xs uppercase tracking-[0.14em] text-slate-800">
                  QUALITY GUARANTEE
                </h4>
                <p className="text-[11px] font-extralight text-slate-500 mt-1 leading-snug">
                  100% authentic hardware with rigorous 30-point diagnostic inspection.
                </p>
              </div>
            </div>

            {/* Feature 3: DAILY OFFERS */}
            <div className="flex items-start gap-3.5">
              <Tag className="w-5 h-5 text-[#FFB200] flex-shrink-0 stroke-[1.5] mt-0.5" />
              <div>
                <h4 className="font-normal text-xs uppercase tracking-[0.14em] text-slate-800">
                  DAILY OFFERS
                </h4>
                <p className="text-[11px] font-extralight text-slate-500 mt-1 leading-snug">
                  Direct wholesale &amp; retail pricing on certified business machines.
                </p>
              </div>
            </div>

            {/* Feature 4: PAY ON DELIVERY — GIG PICKUP CENTRE */}
            <div className="flex items-start gap-3.5">
              <CheckCircle2 className="w-5 h-5 text-[#FFB200] flex-shrink-0 stroke-[1.5] mt-0.5" />
              <div>
                <h4 className="font-normal text-xs uppercase tracking-[0.14em] text-slate-800">
                  PAY ON DELIVERY — GIG PICKUP CENTRE
                </h4>
                <p className="text-[11px] font-extralight text-slate-500 mt-1 leading-snug">
                  Customers choosing delivery to an eligible GIG Logistics pickup centre can pay when collecting their order.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          3. CATEGORIES SECTION (Interactive Side-to-Side Scroll Carousel)
          11 Official Categories + "See All" Option to Main Shop
         ========================================================================= */}
      <section className="py-12 bg-white">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
          <CategoryCarousel categories={dynamicCategories} />
        </div>
      </section>

      {/* =========================================================================
          4. BEST SELLING ITEMS (Real Database Records - Zero Fabricated Stars)
         ========================================================================= */}
      {bestSellersSec?.isPublished !== false && bestSellers.length > 0 && (
        <section className="py-12 bg-white">
          <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
            <CarouselContainer title="BEST SELLING ITEMS">
              {bestSellers.map((item) => (
                <div
                  key={item.id}
                  className="bg-white border border-[#EBEBEB] rounded p-4 flex flex-col justify-between hover:shadow-xs hover:border-amber-400 transition-all text-center group min-w-[210px] sm:min-w-[230px] flex-shrink-0"
                >
                  <Link href={`/products/${item.slug}`} prefetch={true} className="block">
                    <div className="w-full h-32 flex items-center justify-center mb-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.image}
                        alt={item.name}
                        className="max-h-28 max-w-full object-contain group-hover:scale-105 transition-transform duration-200"
                      />
                    </div>
                    {item.brand && (
                      <span className="text-[10px] uppercase font-light tracking-wider text-slate-400 block mb-0.5">
                        {item.brand}
                      </span>
                    )}
                    <h3 className="text-xs font-light text-slate-700 group-hover:text-blue-600 transition-colors line-clamp-2 leading-snug">
                      {item.name}
                    </h3>
                  </Link>

                  <div className="pt-3 border-t border-slate-50 mt-2 flex flex-col items-center">
                    <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded font-light mb-1">
                      Verified In Stock
                    </span>
                    {/* Price in Yellow/Gold */}
                    <span className="text-xs sm:text-sm font-normal text-[#FFB200]">
                      {formatNaira(item.price)}
                    </span>
                  </div>
                </div>
              ))}
            </CarouselContainer>
          </div>
        </section>
      )}

      {/* =========================================================================
          5. PROMOTIONAL DISCOUNT BANNER & LIVE COUNTDOWN (Africa/Lagos: Dec 15, 2026)
         ========================================================================= */}
      <PromoCountdownBanner
        title={livePromo?.title || "10% DISCOUNT ON HP ELITEBOOK 840 G3"}
        imageUrl={livePromo?.bannerUrl || "/images/ui/promo_laptop.jpg"}
        ctaLabel={livePromo?.ctaLabel || "SHOP ELITEBOOK COLLECTION"}
        ctaUrl={livePromo?.ctaUrl || "/shop?category=laptops"}
        targetDateIso={livePromo?.endAt ? new Date(livePromo.endAt).toISOString() : "2026-12-15T23:59:59+01:00"}
        isActive={livePromo?.isActive !== false}
      />

      {/* =========================================================================
          6. FOUR-COLUMN PRODUCT MATRIX (Mobile Tabs / Desktop 4-Column Grid)
         ========================================================================= */}
      <section className="py-10 sm:py-14 bg-white">
        <div className="max-w-[1240px] mx-auto px-3 sm:px-6">
          <HomepageMatrixMobile columns={matrixColumns} />
          <div className="hidden lg:grid lg:grid-cols-4 gap-8">
            {matrixColumns.map((col, colIdx) => (
              <div key={colIdx} className="space-y-4">
                <div className="pb-2 border-b border-slate-200">
                  <h3 className="text-xs font-light uppercase tracking-[0.18em] text-slate-700">
                    {col.title}
                  </h3>
                </div>

                <div className="space-y-2">
                  {col.items.map((prod: any, prodIdx: number) => (
                    <Link
                      key={prodIdx}
                      href={`/products/${prod.slug}`}
                      className="flex items-center gap-3 py-1.5 px-2 -mx-2 rounded hover:bg-slate-50 transition-colors group"
                    >
                      <div className="w-14 h-14 bg-white border border-[#EBEBEB] rounded p-1 flex items-center justify-center flex-shrink-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={prod.image}
                          alt={prod.name}
                          className="max-h-12 max-w-full object-contain group-hover:scale-105 transition-transform"
                        />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-xs font-light text-slate-700 group-hover:text-blue-600 transition-colors line-clamp-1">
                          {prod.name}
                        </span>
                        <span className="text-xs font-normal text-[#FFB200] mt-0.5">
                          {formatNaira(prod.price)}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =========================================================================
          7. LATEST POSTS (Hatched Header & Extra-Light Snippet Text)
         ========================================================================= */}
      <section className="py-14 bg-white border-t border-slate-100">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
          <div className="flex items-center gap-4 mb-8">
            <h2 className="text-xs sm:text-sm font-light tracking-[0.22em] uppercase text-slate-800 whitespace-nowrap">
              LATEST POSTS
            </h2>
            <div className="flex-1 h-3 bg-[repeating-linear-gradient(45deg,#E2E8F0,#E2E8F0_1px,transparent_1px,transparent_4px)] opacity-70"></div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {posts.map((post: any) => (
              <article
                key={post.id}
                itemScope
                itemType="https://schema.org/BlogPosting"
                className="bg-white border border-[#EBEBEB] rounded overflow-hidden flex flex-col justify-between group hover:border-amber-400 hover:shadow-xs transition-all"
              >
                <div>
                  <a
                    href={post.facebookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${post.title} — View full post on Facebook`}
                    className="block relative h-36 w-full overflow-hidden bg-slate-100"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={post.image}
                      alt={post.title}
                      itemProp="image"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <span className="absolute top-2 left-2 bg-[#FFB200] text-white font-light text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded shadow-xs">
                      {post.tag}
                    </span>
                    {/* Verified Facebook Icon badge */}
                    <span
                      className="absolute top-2 right-2 bg-blue-600 text-white p-1 rounded-full shadow-xs flex items-center justify-center opacity-90 group-hover:opacity-100 transition-opacity"
                      title="Direct Facebook Post"
                    >
                      <svg className="w-2.5 h-2.5 fill-current" viewBox="0 0 24 24">
                        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                      </svg>
                    </span>
                  </a>

                  <div className="p-4 space-y-2">
                    <a
                      href={post.facebookUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block"
                    >
                      <h3 itemProp="headline" className="text-xs font-normal text-slate-800 group-hover:text-blue-600 transition-colors line-clamp-2">
                        {post.title}
                      </h3>
                    </a>
                    <p itemProp="description" className="text-[11px] font-extralight text-slate-400 line-clamp-3 leading-relaxed">
                      {post.desc}
                    </p>
                  </div>
                </div>

                <div className="p-4 pt-0">
                  <a
                    href={post.facebookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-light text-[#FFB200] hover:text-amber-600 uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors"
                  >
                    <span>Read More</span>
                    <ArrowRight className="w-3 h-3" />
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* =========================================================================
          9. BRAND LOGOS ROW (Extra-Light Brand Tracking, Evenly Distributed)
         ========================================================================= */}
      <section className="py-12 bg-white border-t border-slate-100">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-6 opacity-40">
            {brandLogos.map((brand: string, i: number) => (
              <span
                key={i}
                className="text-base sm:text-lg font-extralight text-slate-400 tracking-[0.25em] uppercase hover:text-slate-700 transition-colors"
              >
                {brand}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* =========================================================================
          10. INSTAGRAM SHOWROOM GALLERY (Hatched Header & Dynamic Admin Links)
         ========================================================================= */}
      <section className="py-10 sm:py-12 bg-white border-t border-slate-100">
        <div className="max-w-[1240px] mx-auto px-3 sm:px-6">
          <div className="flex items-center gap-3 sm:gap-4 mb-6 sm:mb-8">
            <a
              href="https://www.instagram.com/guaranteed_tech/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs sm:text-sm font-light tracking-[0.14em] sm:tracking-[0.22em] uppercase text-slate-800 hover:text-pink-600 transition-colors flex items-center gap-1.5 group min-w-0"
            >
              <span className="truncate">INSTAGRAM @GUARANTEED_TECH</span>
              <ExternalLink className="w-3.5 h-3.5 flex-shrink-0 opacity-50 group-hover:opacity-100 group-hover:text-pink-600 transition-opacity" />
            </a>
            <div className="flex-1 h-3 bg-[repeating-linear-gradient(45deg,#E2E8F0,#E2E8F0_1px,transparent_1px,transparent_4px)] opacity-70 min-w-[16px]"></div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-2">
            {instagramItems.map((item: any) => (
              <a
                key={item.id}
                href={item.targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={`${item.title} — View on Instagram`}
                className="relative w-full aspect-square max-h-[340px] overflow-hidden rounded bg-slate-100 group border border-slate-100 block"
                itemScope
                itemType="https://schema.org/ImageObject"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.image}
                  alt={item.title}
                  itemProp="contentUrl"
                  className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
                />
                <meta itemProp="name" content={item.title} />
                <meta itemProp="caption" content={item.subtitle || item.title} />

                {/* Hover overlay with Instagram icon and caption */}
                <div className="absolute inset-0 bg-black/65 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex flex-col items-center justify-center p-2.5 text-center text-white">
                  <svg className="w-5 h-5 fill-current text-pink-400 mb-1" viewBox="0 0 24 24">
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                  </svg>
                  <span className="text-[10px] font-normal leading-tight line-clamp-2">
                    {item.title}
                  </span>
                  <span className="text-[8px] font-light text-pink-300 mt-1 uppercase tracking-wider">
                    View on Instagram &rarr;
                  </span>
                </div>
              </a>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
