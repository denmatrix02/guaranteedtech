import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdminSession } from "@/lib/adminAuth";

// GET: Retrieve a specific draft by ID or fetch the most recent draft
export async function GET(request: Request) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const draftId = searchParams.get("id");

    if (draftId) {
      const draft = await prisma.product.findUnique({
        where: { id: draftId },
        include: {
          brand: true,
          category: true,
          images: { orderBy: { displayOrder: "asc" } },
          specifications: { orderBy: { displayOrder: "asc" } },
          branchStock: true,
        },
      });

      if (!draft) {
        return NextResponse.json({ success: false, error: "Draft not found." }, { status: 404 });
      }

      return NextResponse.json({ success: true, draft });
    }

    // Fetch the most recent active draft
    const latestDraft = await prisma.product.findFirst({
      where: {
        isArchived: false,
        isPublished: false,
        availabilityStatus: "DRAFT",
      },
      orderBy: { updatedAt: "desc" },
      include: {
        brand: true,
        category: true,
        images: { orderBy: { displayOrder: "asc" } },
        specifications: { orderBy: { displayOrder: "asc" } },
        branchStock: true,
      },
    });

    return NextResponse.json({ success: true, draft: latestDraft || null });
  } catch (err: any) {
    console.error("Draft GET error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// POST: Debounced upsert of draft product with stable ID
export async function POST(request: Request) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const {
      id: draftId,
      name,
      subtitle,
      slug: userSlug,
      sku: userSku,
      brandId,
      customBrandName,
      categoryId,
      series,
      modelNumber,
      condition = "REFURBISHED",
      conditionDetails,
      basePrice,
      comparePrice,
      costPrice,
      discountPercent,
      stockQuantity = 5,
      lowStockThreshold = 3,
      warrantyMonths,
      warrantyProvider,
      warrantyType,
      warrantyDetails,
      warrantyTerms,
      shortDescription,
      fullDescription,
      intendedUsage,
      videoUrl,
      seoTitle,
      seoDescription,
      focusKeywords,
      canonicalUrl,
      images = [],
      specifications = [],
      branchStock = [],
    } = body;

    // Resolve Brand fallback
    let resolvedBrandId = brandId;
    if ((brandId === "CUSTOM" || !brandId || brandId === "OTHER") && customBrandName?.trim()) {
      const trimmed = customBrandName.trim();
      const brandSlug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
      let b = await prisma.brand.findFirst({
        where: { OR: [{ name: { equals: trimmed, mode: "insensitive" } }, { slug: brandSlug }] },
      });
      if (!b) {
        b = await prisma.brand.create({
          data: { name: trimmed, slug: brandSlug || `brand-${Date.now()}`, isPublished: true },
        });
      }
      resolvedBrandId = b.id;
    }

    if (!resolvedBrandId || resolvedBrandId === "CUSTOM" || resolvedBrandId === "OTHER") {
      const defaultBrand = await prisma.brand.findFirst();
      resolvedBrandId = defaultBrand?.id;
    }

    // Resolve Category fallback
    let resolvedCategoryId = categoryId;
    if (!resolvedCategoryId || resolvedCategoryId === "ALL") {
      const defaultCat = await prisma.category.findFirst({ where: { parentId: null } });
      resolvedCategoryId = defaultCat?.id;
    }

    const priceNum = basePrice ? parseFloat(String(basePrice)) || 0 : 0;
    const comparePriceNum = comparePrice ? parseFloat(String(comparePrice)) || null : null;
    const costPriceNum = costPrice ? parseFloat(String(costPrice)) || null : null;
    const stockQtyNum = stockQuantity ? parseInt(String(stockQuantity), 10) || 0 : 0;
    const lowStockNum = lowStockThreshold ? parseInt(String(lowStockThreshold), 10) || 3 : 3;
    const warrantyMonthsNum = warrantyMonths ? parseInt(String(warrantyMonths), 10) || 3 : 3;

    // 1. If draftId exists, check if product already in DB
    let existingProduct = null;
    if (draftId) {
      existingProduct = await prisma.product.findUnique({
        where: { id: draftId },
        include: { specifications: true, images: true, branchStock: true },
      });
    }

    if (existingProduct) {
      // UPDATE existing draft
      // Clean SKU if provided, else keep existing
      let cleanSku = existingProduct.sku;
      if (userSku && userSku.trim()) {
        const testSku = userSku.trim().toUpperCase();
        // check uniqueness if different
        if (testSku !== existingProduct.sku) {
          const skuOccupied = await prisma.product.findUnique({ where: { sku: testSku } });
          if (!skuOccupied) {
            cleanSku = testSku;
          }
        }
      }

      const updated = await prisma.$transaction(async (tx: any) => {
        // Update product record
        const p = await tx.product.update({
          where: { id: draftId },
          data: {
            name: name?.trim() || existingProduct.name,
            subtitle: subtitle || null,
            sku: cleanSku,
            series: series || null,
            modelNumber: modelNumber || null,
            condition: condition || existingProduct.condition,
            conditionDetails: conditionDetails || null,
            basePrice: priceNum,
            comparePrice: comparePriceNum,
            costPrice: costPriceNum,
            discountPercent: discountPercent ? parseInt(String(discountPercent), 10) || 0 : 0,
            stockQuantity: stockQtyNum,
            lowStockThreshold: lowStockNum,
            warrantyMonths: warrantyMonthsNum,
            warrantyProvider: warrantyProvider || "GuaranteedTech",
            warrantyType: warrantyType || "Comprehensive Hardware Replacement & Repair",
            warrantyDetails: warrantyDetails || null,
            warrantyTerms: warrantyTerms || null,
            shortDescription: shortDescription || null,
            fullDescription: fullDescription || null,
            intendedUsage: Array.isArray(intendedUsage) ? intendedUsage.join(",") : intendedUsage || null,
            videoUrl: videoUrl || null,
            seoTitle: seoTitle || null,
            seoDescription: seoDescription || null,
            focusKeywords: focusKeywords || null,
            canonicalUrl: canonicalUrl || null,
            ...(resolvedBrandId ? { brandId: resolvedBrandId } : {}),
            ...(resolvedCategoryId ? { categoryId: resolvedCategoryId } : {}),
            updatedAt: new Date(),
          },
        });

        // Sync images if provided
        if (Array.isArray(images)) {
          await tx.productImage.deleteMany({ where: { productId: draftId } });
          if (images.length > 0) {
            await tx.productImage.createMany({
              data: images.map((img: any, idx: number) => ({
                productId: draftId,
                url: img.url,
                altText: img.altText || p.name,
                displayOrder: idx,
                isPrimary: idx === 0 || Boolean(img.isPrimary),
              })),
            });
          }
        }

        // Sync specifications if provided
        if (Array.isArray(specifications)) {
          await tx.productSpecification.deleteMany({ where: { productId: draftId } });
          const validSpecs = specifications.filter((s: any) => s.name?.trim());
          if (validSpecs.length > 0) {
            await tx.productSpecification.createMany({
              data: validSpecs.map((s: any, idx: number) => ({
                productId: draftId,
                category: s.category || "GENERAL",
                specKey: s.name.trim(),
                specValue: s.value?.trim() || "",
                displayOrder: idx,
              })),
            });
          }
        }

        return p;
      });

      return NextResponse.json({
        success: true,
        draftId: updated.id,
        draft: { id: updated.id, name: updated.name },
        savedAt: new Date().toISOString(),
      });
    }

    // 2. CREATE new draft product record
    const draftName = name?.trim() || "Untitled Product Draft";
    const timestamp = Date.now();
    const tempSku = userSku?.trim()?.toUpperCase() || `DRAFT-${timestamp.toString().slice(-6)}`;
    const tempSlug = userSlug?.trim() || `draft-${timestamp}-${Math.floor(Math.random() * 1000)}`;

    const newDraft = await prisma.$transaction(async (tx: any) => {
      const p = await tx.product.create({
        data: {
          name: draftName,
          subtitle: subtitle || null,
          slug: tempSlug,
          sku: tempSku,
          brandId: resolvedBrandId,
          categoryId: resolvedCategoryId,
          series: series || null,
          modelNumber: modelNumber || null,
          condition: condition || "REFURBISHED",
          conditionDetails: conditionDetails || null,
          basePrice: priceNum,
          comparePrice: comparePriceNum,
          costPrice: costPriceNum,
          discountPercent: discountPercent ? parseInt(String(discountPercent), 10) || 0 : 0,
          stockQuantity: stockQtyNum,
          lowStockThreshold: lowStockNum,
          availabilityStatus: "DRAFT",
          isPublished: false,
          isArchived: false,
          warrantyMonths: warrantyMonthsNum,
          warrantyProvider: warrantyProvider || "GuaranteedTech",
          warrantyType: warrantyType || "Comprehensive Hardware Replacement & Repair",
          warrantyDetails: warrantyDetails || null,
          warrantyTerms: warrantyTerms || null,
          shortDescription: shortDescription || null,
          fullDescription: fullDescription || null,
          intendedUsage: Array.isArray(intendedUsage) ? intendedUsage.join(",") : intendedUsage || null,
          videoUrl: videoUrl || null,
          seoTitle: seoTitle || null,
          seoDescription: seoDescription || null,
          focusKeywords: focusKeywords || null,
          canonicalUrl: canonicalUrl || null,
        },
      });

      // Insert images if present
      if (Array.isArray(images) && images.length > 0) {
        await tx.productImage.createMany({
          data: images.map((img: any, idx: number) => ({
            productId: p.id,
            url: img.url,
            altText: img.altText || p.name,
            displayOrder: idx,
            isPrimary: idx === 0 || Boolean(img.isPrimary),
          })),
        });
      }

      // Insert specifications if present
      if (Array.isArray(specifications)) {
        const validSpecs = specifications.filter((s: any) => s.name?.trim());
        if (validSpecs.length > 0) {
          await tx.productSpecification.createMany({
            data: validSpecs.map((s: any, idx: number) => ({
              productId: p.id,
              category: s.category || "GENERAL",
              specKey: s.name.trim(),
              specValue: s.value?.trim() || "",
              displayOrder: idx,
            })),
          });
        }
      }

      return p;
    });

    return NextResponse.json({
      success: true,
      draftId: newDraft.id,
      draft: { id: newDraft.id, name: newDraft.name },
      savedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error("Draft POST error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// DELETE: Discard an active draft
export async function DELETE(request: Request) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const draftId = searchParams.get("id");

    if (!draftId) {
      return NextResponse.json({ success: false, error: "Draft ID required." }, { status: 400 });
    }

    await prisma.product.update({
      where: { id: draftId },
      data: { isArchived: true, isPublished: false, availabilityStatus: "DRAFT" },
    });

    return NextResponse.json({ success: true, message: "Draft discarded." });
  } catch (err: any) {
    console.error("Draft DELETE error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
