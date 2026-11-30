import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const product = await prisma.product.findUnique({
      where: { id },
      include: {
        brand: true,
        category: true,
        images: { orderBy: { displayOrder: "asc" } },
        specifications: { orderBy: { displayOrder: "asc" } },
        branchStock: true,
        variants: true,
      },
    });

    if (!product) {
      return NextResponse.json({ success: false, error: "Product not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, product });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();

    // Verify product exists first
    const existing = await prisma.product.findUnique({
      where: { id },
      include: {
        brand: true,
        category: true,
      },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Product not found in catalog." },
        { status: 404 }
      );
    }

    const {
      name,
      subtitle,
      slug,
      sku,
      brandId,
      customBrandName,
      categoryId,
      series,
      modelNumber,
      condition,
      conditionDetails,
      basePrice,
      comparePrice,
      costPrice,
      discountPercent,
      stockQuantity,
      lowStockThreshold,
      availabilityStatus,
      warrantyMonths,
      warrantyProvider,
      warrantyType,
      warrantyDetails,
      warrantyTerms,
      shortDescription,
      fullDescription,
      intendedUsage,
      videoUrl,
      isFeatured,
      isBestSeller,
      isNewArrival,
      isSpecialOffer,
      onSale,
      bestReviewed,
      enableAddToCart,
      enableBuyNow,
      enableEnquiries,
      isPublished,
      isArchived,
      seoTitle,
      seoDescription,
      focusKeywords,
      canonicalUrl,
      images,
      specifications,
      branchStock,
    } = body;

    // Build updateData object dynamically so that both partial updates (e.g. { isPublished: true/false })
    // and full product editing work flawlessly without NaN or undefined errors.
    const updateData: any = {};

    // 1. Name & Subtitle
    if (name !== undefined) updateData.name = name.trim();
    if (subtitle !== undefined) updateData.subtitle = subtitle ? subtitle.trim() : null;

    // 2. Slug Resolution (Auto-deduplicate on conflict with other products)
    if (slug !== undefined) {
      const rawSlug = (slug || name || existing.slug || "product")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");

      let cleanSlug = rawSlug || `item-${Date.now()}`;

      // Check collision with other products
      const slugConflict = await prisma.product.findFirst({
        where: {
          slug: cleanSlug,
          id: { not: id },
        },
      });

      if (slugConflict) {
        cleanSlug = `${cleanSlug}-${Math.floor(Math.random() * 899 + 100)}`;
      }

      updateData.slug = cleanSlug;
    }

    // 3. SKU Uniqueness check
    if (sku !== undefined && sku.trim()) {
      const cleanSku = sku.trim();
      const skuConflict = await prisma.product.findFirst({
        where: {
          sku: cleanSku,
          id: { not: id },
        },
      });
      if (skuConflict) {
        return NextResponse.json(
          {
            success: false,
            error: `SKU "${cleanSku}" is already assigned to "${skuConflict.name}". Please provide a unique SKU.`,
          },
          { status: 400 }
        );
      }
      updateData.sku = cleanSku;
    }

    // 4. Brand Resolution: support custom on-the-fly or selected brand
    if (brandId !== undefined) {
      let resolvedBrandId = brandId;
      if (
        (brandId === "CUSTOM" || !brandId || brandId === "OTHER") &&
        customBrandName &&
        typeof customBrandName === "string" &&
        customBrandName.trim().length > 0
      ) {
        const trimmedBrand = customBrandName.trim();
        const brandSlug = trimmedBrand.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

        let matchedBrand = await prisma.brand.findFirst({
          where: {
            OR: [
              { name: { equals: trimmedBrand, mode: "insensitive" } },
              { slug: brandSlug },
            ],
          },
        });

        if (!matchedBrand) {
          matchedBrand = await prisma.brand.create({
            data: {
              name: trimmedBrand,
              slug: brandSlug || `brand-${Date.now()}`,
              isPublished: true,
            },
          });
        }
        resolvedBrandId = matchedBrand.id;
      }

      if (resolvedBrandId && resolvedBrandId !== "CUSTOM" && resolvedBrandId !== "OTHER") {
        updateData.brandId = resolvedBrandId;
      }
    }

    // 5. Category
    if (categoryId !== undefined && categoryId.trim()) {
      updateData.categoryId = categoryId;
    }

    // 6. Series & Model
    if (series !== undefined) updateData.series = series ? series.trim() : null;
    if (modelNumber !== undefined) updateData.modelNumber = modelNumber ? modelNumber.trim() : null;

    // 7. Condition
    if (condition !== undefined) updateData.condition = condition;
    if (conditionDetails !== undefined) updateData.conditionDetails = conditionDetails;

    // 8. Pricing & Auto-discount
    if (basePrice !== undefined) {
      const parsedPrice = parseFloat(basePrice);
      if (!isNaN(parsedPrice)) {
        updateData.basePrice = parsedPrice;
      }
    }

    if (comparePrice !== undefined) {
      const parsedCompare = comparePrice ? parseFloat(comparePrice) : null;
      updateData.comparePrice = parsedCompare && !isNaN(parsedCompare) ? parsedCompare : null;
    }

    if (costPrice !== undefined) {
      const parsedCost = costPrice ? parseFloat(costPrice) : null;
      updateData.costPrice = parsedCost && !isNaN(parsedCost) ? parsedCost : null;
    }

    if (discountPercent !== undefined) {
      updateData.discountPercent = parseInt(String(discountPercent), 10) || 0;
    } else if (basePrice !== undefined || comparePrice !== undefined) {
      const effectiveBase = updateData.basePrice ?? existing.basePrice;
      const effectiveCompare = updateData.comparePrice ?? existing.comparePrice;
      if (effectiveCompare && effectiveBase && effectiveCompare > effectiveBase) {
        updateData.discountPercent = Math.round(((effectiveCompare - effectiveBase) / effectiveCompare) * 100);
      } else {
        updateData.discountPercent = 0;
      }
    }

    // 9. Stock & Availability
    if (stockQuantity !== undefined) {
      const parsedStock = parseInt(String(stockQuantity), 10) || 0;
      updateData.stockQuantity = parsedStock;
      if (availabilityStatus === undefined) {
        updateData.availabilityStatus = parsedStock > 0 ? "IN_STOCK" : "OUT_OF_STOCK";
      }
    }

    if (lowStockThreshold !== undefined) {
      updateData.lowStockThreshold = parseInt(String(lowStockThreshold), 10) || 3;
    }

    if (availabilityStatus !== undefined) {
      updateData.availabilityStatus = availabilityStatus;
    }

    // 10. Warranty
    if (warrantyMonths !== undefined) {
      updateData.warrantyMonths = parseInt(String(warrantyMonths), 10) || 3;
    }
    if (warrantyProvider !== undefined) updateData.warrantyProvider = warrantyProvider;
    if (warrantyType !== undefined) updateData.warrantyType = warrantyType;
    if (warrantyDetails !== undefined) updateData.warrantyDetails = warrantyDetails;
    if (warrantyTerms !== undefined) updateData.warrantyTerms = warrantyTerms;

    // 11. Descriptions & Usage
    if (shortDescription !== undefined) updateData.shortDescription = shortDescription;
    if (fullDescription !== undefined) updateData.fullDescription = fullDescription;
    if (intendedUsage !== undefined) {
      updateData.intendedUsage = Array.isArray(intendedUsage)
        ? intendedUsage.join(",")
        : (intendedUsage || null);
    }
    if (videoUrl !== undefined) updateData.videoUrl = videoUrl;

    // 12. Visibility, Merchandising & Storefront Toggles
    if (isFeatured !== undefined) updateData.isFeatured = Boolean(isFeatured);
    if (isBestSeller !== undefined) updateData.isBestSeller = Boolean(isBestSeller);
    if (isNewArrival !== undefined) updateData.isNewArrival = Boolean(isNewArrival);
    if (isSpecialOffer !== undefined) updateData.isSpecialOffer = Boolean(isSpecialOffer);
    if (onSale !== undefined) updateData.onSale = Boolean(onSale);
    if (bestReviewed !== undefined) updateData.bestReviewed = Boolean(bestReviewed);
    if (enableAddToCart !== undefined) updateData.enableAddToCart = Boolean(enableAddToCart);
    if (enableBuyNow !== undefined) updateData.enableBuyNow = Boolean(enableBuyNow);
    if (enableEnquiries !== undefined) updateData.enableEnquiries = Boolean(enableEnquiries);
    if (isPublished !== undefined) updateData.isPublished = Boolean(isPublished);
    if (isArchived !== undefined) updateData.isArchived = Boolean(isArchived);

    // 13. SEO
    if (seoTitle !== undefined) updateData.seoTitle = seoTitle;
    if (seoDescription !== undefined) updateData.seoDescription = seoDescription;
    if (focusKeywords !== undefined) updateData.focusKeywords = focusKeywords;
    if (canonicalUrl !== undefined) updateData.canonicalUrl = canonicalUrl;

    // Update main product entity
    const updated = await prisma.product.update({
      where: { id },
      data: updateData,
    });

    // Replace images only if images array is explicitly provided
    if (images !== undefined && Array.isArray(images)) {
      await prisma.productImage.deleteMany({ where: { productId: id } });
      if (images.length > 0) {
        await prisma.productImage.createMany({
          data: images.map((img: any, idx: number) => ({
            productId: id,
            url: img.url,
            altText: img.altText || updated.name,
            isPrimary: img.isPrimary !== undefined ? img.isPrimary : idx === 0,
            displayOrder: img.displayOrder || idx + 1,
          })),
        });
      }
    }

    // Replace specifications only if specifications array is explicitly provided
    if (specifications !== undefined && Array.isArray(specifications)) {
      await prisma.productSpecification.deleteMany({ where: { productId: id } });
      if (specifications.length > 0) {
        await prisma.productSpecification.createMany({
          data: specifications.map((spec: any, idx: number) => ({
            productId: id,
            category: spec.category || "GENERAL",
            specKey: spec.name || spec.specKey || "Specification",
            specValue: spec.value || spec.specValue || "",
            displayOrder: spec.displayOrder || idx + 1,
          })),
        });
      }
    }

    // Upsert branchStock only if branchStock array is explicitly provided
    if (branchStock !== undefined && Array.isArray(branchStock)) {
      for (const b of branchStock) {
        if (!b.branch) continue;
        await prisma.branchInventory.upsert({
          where: {
            productId_branch: {
              productId: id,
              branch: b.branch,
            },
          },
          update: {
            quantity: parseInt(String(b.quantity), 10) || 0,
            lowStockThreshold: parseInt(String(b.lowStockThreshold), 10) || 2,
          },
          create: {
            productId: id,
            branch: b.branch,
            quantity: parseInt(String(b.quantity), 10) || 0,
            lowStockThreshold: parseInt(String(b.lowStockThreshold), 10) || 2,
          },
        });
      }
    }

    const fullProduct = await prisma.product.findUnique({
      where: { id },
      include: {
        brand: true,
        category: true,
        images: { orderBy: { displayOrder: "asc" } },
        specifications: { orderBy: { displayOrder: "asc" } },
        branchStock: true,
      },
    });

    return NextResponse.json({ success: true, product: fullProduct });
  } catch (err: any) {
    console.error("Update product error:", err);
    return NextResponse.json({ success: false, error: err.message || "Failed to update product" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const product = await prisma.product.findUnique({
      where: { id },
      select: { id: true, name: true },
    });

    if (!product) {
      return NextResponse.json({ success: false, error: "Product not found." }, { status: 404 });
    }

    // Check if product is referenced in customer orders
    const orderItemsCount = await prisma.orderItem.count({
      where: { productId: id },
    });

    if (orderItemsCount > 0) {
      // Archive instead of breaking customer order records
      await prisma.product.update({
        where: { id },
        data: { isArchived: true, isPublished: false },
      });

      return NextResponse.json({
        success: true,
        message: `Product "${product.name}" is attached to ${orderItemsCount} customer order(s). It was safely archived and unlisted from the store instead of breaking order history.`,
      });
    }

    // Safely delete relations and product in a transaction
    await prisma.$transaction([
      prisma.productImage.deleteMany({ where: { productId: id } }),
      prisma.productSpecification.deleteMany({ where: { productId: id } }),
      prisma.branchInventory.deleteMany({ where: { productId: id } }),
      prisma.productVariant.deleteMany({ where: { productId: id } }),
      prisma.review.deleteMany({ where: { productId: id } }),
      prisma.wishlistItem.deleteMany({ where: { productId: id } }),
      prisma.relatedProduct.deleteMany({
        where: {
          OR: [{ productId: id }, { relatedProductId: id }],
        },
      }),
      prisma.productEnquiry.deleteMany({ where: { productId: id } }),
      prisma.product.delete({ where: { id } }),
    ]);

    return NextResponse.json({ success: true, message: `Product "${product.name}" deleted permanently.` });
  } catch (err: any) {
    console.error("Delete product error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
