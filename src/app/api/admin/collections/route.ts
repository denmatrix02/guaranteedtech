import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

// Standard 5 collections
const COLLECTION_KEYS = [
  { key: "featured_products", defaultTitle: "Featured Products", sectionType: "PRODUCT_GRID", defaultOrder: 1 },
  { key: "latest_items", defaultTitle: "Latest Items", sectionType: "PRODUCT_GRID", defaultOrder: 2 },
  { key: "best_reviewed", defaultTitle: "Best Reviewed", sectionType: "PRODUCT_GRID", defaultOrder: 3 },
  { key: "on_sale", defaultTitle: "On Sale", sectionType: "PRODUCT_GRID", defaultOrder: 4 },
  { key: "best_sellers", defaultTitle: "Best Selling Items", sectionType: "PRODUCT_GRID", defaultOrder: 5 },
];

export async function GET() {
  try {
    // 1. Ensure all 5 collection sections exist in database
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

    // 2. Fetch all collection sections
    const sections = await prisma.homepageSection.findMany({
      where: { sectionKey: { in: COLLECTION_KEYS.map((c) => c.key) } },
      orderBy: { displayOrder: "asc" },
    });

    // 3. Fetch all active catalog products for selection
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

    // Compute legitimate rating and review counts
    const mappedCatalog = allProducts.map((p: any) => {
      const revCount = p.reviews?.length || 0;
      const avgRating = revCount > 0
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

    // 4. Resolve products for each collection according to its configuration
    const collectionsWithProducts = sections.map((sec: any) => {
      let config: any = {};
      try {
        config = sec.configJson ? JSON.parse(sec.configJson) : {};
      } catch {
        config = {};
      }

      const mode = config.mode || (sec.sectionKey === "latest_items" ? "auto" : sec.sectionKey === "best_sellers" ? "sales_records" : "manual");
      const curatedIds: string[] = Array.isArray(config.productIds) ? config.productIds : [];

      let resolvedProducts: typeof mappedCatalog = [];

      if (curatedIds.length > 0) {
        // Use curated order
        resolvedProducts = curatedIds
          .map((id: string) => mappedCatalog.find((p: any) => p.id === id))
          .filter((p: any): p is typeof mappedCatalog[0] => Boolean(p));
      }

      // If manual mode has fewer items or is auto, fill according to criteria
      if (resolvedProducts.length === 0 || mode === "auto" || mode === "sales_records") {
        if (sec.sectionKey === "featured_products") {
          const featured = mappedCatalog.filter((p: any) => p.isFeatured);
          resolvedProducts = featured.length > 0 ? featured : mappedCatalog.slice(0, 4);
        } else if (sec.sectionKey === "latest_items") {
          // Latest published products (pinned items first if any)
          const pinned = curatedIds
            .map((id: string) => mappedCatalog.find((p: any) => p.id === id))
            .filter((p: any): p is typeof mappedCatalog[0] => Boolean(p));
          const remaining = mappedCatalog.filter((p: any) => !curatedIds.includes(p.id));
          resolvedProducts = [...pinned, ...remaining].slice(0, 8);
        } else if (sec.sectionKey === "best_reviewed") {
          // Products with genuine reviews first, then bestReviewed flag
          const withReviews = mappedCatalog
            .filter((p: any) => p.bestReviewed || (p.reviewCount && p.reviewCount > 0))
            .sort((a: any, b: any) => (b.rating || 0) - (a.rating || 0));
          resolvedProducts = withReviews.length > 0 ? withReviews.slice(0, 4) : mappedCatalog.slice(4, 8);
        } else if (sec.sectionKey === "on_sale") {
          const onSaleList = mappedCatalog.filter((p: any) => p.onSale || p.discountPercent > 0);
          resolvedProducts = onSaleList.length > 0 ? onSaleList.slice(0, 4) : mappedCatalog.slice(2, 6);
        } else if (sec.sectionKey === "best_sellers") {
          // Sort by actual sales records or isBestSeller flag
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

    return NextResponse.json({
      success: true,
      collections: collectionsWithProducts,
      catalog: mappedCatalog,
    });
  } catch (err: any) {
    console.error("Collections API GET error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const { sectionKey, isPublished, title, mode, productIds, discounts } = body;

    if (!sectionKey) {
      return NextResponse.json({ success: false, error: "sectionKey is required." }, { status: 400 });
    }

    const section = await prisma.homepageSection.findUnique({
      where: { sectionKey },
    });

    if (!section) {
      return NextResponse.json({ success: false, error: "Section not found." }, { status: 404 });
    }

    let existingConfig: any = {};
    try {
      existingConfig = section.configJson ? JSON.parse(section.configJson) : {};
    } catch {
      existingConfig = {};
    }

    const newConfig = {
      ...existingConfig,
      mode: mode || existingConfig.mode || "manual",
      productIds: Array.isArray(productIds) ? productIds : existingConfig.productIds || [],
      discounts: discounts || existingConfig.discounts || {},
      enabled: isPublished !== undefined ? isPublished : section.isPublished,
    };

    // Update Section
    const updatedSection = await prisma.homepageSection.update({
      where: { sectionKey },
      data: {
        ...(title ? { title } : {}),
        ...(isPublished !== undefined ? { isPublished } : {}),
        configJson: JSON.stringify(newConfig),
      },
    });

    // Synchronize product flags in the database if productIds provided
    if (Array.isArray(productIds)) {
      if (sectionKey === "featured_products") {
        await prisma.product.updateMany({
          where: { id: { in: productIds } },
          data: { isFeatured: true },
        });
      } else if (sectionKey === "best_sellers") {
        await prisma.product.updateMany({
          where: { id: { in: productIds } },
          data: { isBestSeller: true },
        });
      } else if (sectionKey === "best_reviewed") {
        await prisma.product.updateMany({
          where: { id: { in: productIds } },
          data: { bestReviewed: true },
        });
      } else if (sectionKey === "on_sale") {
        // Apply promotional discount and mark onSale: true
        for (const pid of productIds) {
          const discountPct = discounts?.[pid] || 10;
          const p = await prisma.product.findUnique({ where: { id: pid } });
          if (p) {
            const originalPrice = p.comparePrice || p.basePrice;
            const discountedPrice = Math.round(originalPrice * (1 - discountPct / 100));
            await prisma.product.update({
              where: { id: pid },
              data: {
                onSale: true,
                discountPercent: discountPct,
                comparePrice: originalPrice,
                basePrice: discountedPrice,
              },
            });
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: "Collection updated successfully.",
      section: updatedSection,
    });
  } catch (err: any) {
    console.error("Collections API PUT error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
