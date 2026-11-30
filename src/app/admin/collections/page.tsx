import React from "react";
import prisma from "@/lib/prisma";
import { CollectionsClient } from "./CollectionsClient";

export const dynamic = "force-dynamic";

const COLLECTION_KEYS = [
  { key: "featured_products", defaultTitle: "Featured Products", sectionType: "PRODUCT_GRID", defaultOrder: 1 },
  { key: "latest_items", defaultTitle: "Latest Items", sectionType: "PRODUCT_GRID", defaultOrder: 2 },
  { key: "best_reviewed", defaultTitle: "Best Reviewed", sectionType: "PRODUCT_GRID", defaultOrder: 3 },
  { key: "on_sale", defaultTitle: "On Sale", sectionType: "PRODUCT_GRID", defaultOrder: 4 },
  { key: "best_sellers", defaultTitle: "Best Selling Items", sectionType: "PRODUCT_GRID", defaultOrder: 5 },
];

export default async function AdminCollectionsPage() {
  // 1. Ensure sections exist
  for (const def of COLLECTION_KEYS) {
    const existing = await prisma.homepageSection.findUnique({
      where: { sectionKey: def.key },
    });
    if (!existing) {
      await prisma.homepageSection.create({
        data: {
          sectionKey: def.key,
          title: def.defaultTitle,
          sectionType: def.sectionType,
          displayOrder: def.defaultOrder,
          isPublished: true,
          configJson: JSON.stringify({
            mode: def.key === "latest_items" ? "auto" : def.key === "best_sellers" ? "sales_records" : "manual",
            productIds: [],
            enabled: true,
          }),
        },
      });
    }
  }

  // 2. Fetch sections
  const sections = await prisma.homepageSection.findMany({
    where: { sectionKey: { in: COLLECTION_KEYS.map((c) => c.key) } },
    orderBy: { displayOrder: "asc" },
  });

  // 3. Fetch active catalog products
  const allProducts = await prisma.product.findMany({
    where: { isArchived: false, isPublished: true },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      sku: true,
      basePrice: true,
      comparePrice: true,
      discountPercent: true,
      onSale: true,
      isFeatured: true,
      isBestSeller: true,
      isNewArrival: true,
      isSpecialOffer: true,
      bestReviewed: true,
      salesCount: true,
      stockQuantity: true,
      images: {
        take: 1,
        orderBy: { displayOrder: "asc" },
        select: { url: true },
      },
      reviews: {
        where: { isApproved: true },
        select: { rating: true },
      },
    },
  });

  const mappedCatalog = allProducts.map((p: any) => {
    const revCount = p.reviews?.length || 0;
    const avgRating =
      revCount > 0
        ? Number((p.reviews.reduce((sum: number, r: any) => sum + r.rating, 0) / revCount).toFixed(1))
        : null;

    return {
      id: p.id,
      name: p.name,
      sku: p.sku,
      basePrice: p.basePrice,
      comparePrice: p.comparePrice,
      discountPercent: p.discountPercent || 0,
      onSale: p.onSale,
      isFeatured: p.isFeatured,
      isBestSeller: p.isBestSeller,
      isNewArrival: p.isNewArrival,
      isSpecialOffer: p.isSpecialOffer,
      bestReviewed: p.bestReviewed,
      salesCount: p.salesCount || 0,
      stockQuantity: p.stockQuantity,
      imageUrl: p.images?.[0]?.url || "/images/ui/bestseller_1.jpg",
      reviewCount: revCount,
      rating: avgRating,
    };
  });

  // 4. Resolve products for each collection
  const resolvedCollections = sections.map((sec: any) => {
    let config: any = {};
    try {
      config = sec.configJson ? JSON.parse(sec.configJson) : {};
    } catch {
      config = {};
    }

    const mode =
      config.mode ||
      (sec.sectionKey === "latest_items"
        ? "auto"
        : sec.sectionKey === "best_sellers"
        ? "sales_records"
        : "manual");
    const curatedIds: string[] = Array.isArray(config.productIds) ? config.productIds : [];

    let resolvedProducts: typeof mappedCatalog = [];

    if (curatedIds.length > 0) {
      resolvedProducts = curatedIds
        .map((id: string) => mappedCatalog.find((p: any) => p.id === id))
        .filter((p: any): p is typeof mappedCatalog[0] => Boolean(p));
    }

    if (resolvedProducts.length === 0 || mode === "auto" || mode === "sales_records") {
      if (sec.sectionKey === "featured_products") {
        const featured = mappedCatalog.filter((p: any) => p.isFeatured);
        resolvedProducts = featured.length > 0 ? featured : mappedCatalog.slice(0, 4);
      } else if (sec.sectionKey === "latest_items") {
        const pinned = curatedIds
          .map((id: string) => mappedCatalog.find((p: any) => p.id === id))
          .filter((p: any): p is typeof mappedCatalog[0] => Boolean(p));
        const remaining = mappedCatalog.filter((p: any) => !curatedIds.includes(p.id));
        resolvedProducts = [...pinned, ...remaining].slice(0, 8);
      } else if (sec.sectionKey === "best_reviewed") {
        const withReviews = mappedCatalog
          .filter((p: any) => p.bestReviewed || (p.reviewCount && p.reviewCount > 0))
          .sort((a: any, b: any) => (b.rating || 0) - (a.rating || 0));
        resolvedProducts = withReviews.length > 0 ? withReviews.slice(0, 4) : mappedCatalog.slice(4, 8);
      } else if (sec.sectionKey === "on_sale") {
        const onSaleList = mappedCatalog.filter((p: any) => p.onSale || p.discountPercent > 0);
        resolvedProducts = onSaleList.length > 0 ? onSaleList.slice(0, 4) : mappedCatalog.slice(2, 6);
      } else if (sec.sectionKey === "best_sellers") {
        const sorted = [...mappedCatalog].sort((a: any, b: any) => {
          if (b.salesCount !== a.salesCount) return b.salesCount - a.salesCount;
          if (b.isBestSeller && !a.isBestSeller) return 1;
          if (!b.isBestSeller && a.isBestSeller) return -1;
          return 0;
        });
        resolvedProducts = sorted.slice(0, 8);
      }
    }

    return {
      id: sec.id,
      sectionKey: sec.sectionKey,
      title: sec.title,
      subtitle: sec.subtitle,
      isPublished: sec.isPublished,
      displayOrder: sec.displayOrder,
      mode,
      curatedIds,
      products: resolvedProducts,
    };
  });

  return (
    <div className="space-y-6">
      <div className="pb-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-light text-slate-800 tracking-wide uppercase">
            Homepage Product Collections Manager
          </h1>
          <p className="text-xs font-extralight text-slate-400 mt-1">
            Curate and control Featured, Latest Items, Best Reviewed, On Sale, and Best Selling Carousel collections.
          </p>
        </div>
      </div>

      <CollectionsClient initialCollections={resolvedCollections} catalog={mappedCatalog} />
    </div>
  );
}
