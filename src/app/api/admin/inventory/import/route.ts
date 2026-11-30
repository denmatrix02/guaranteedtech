import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import * as XLSX from "xlsx";

function slugify(text: string) {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\w\-]+/g, "")
    .replace(/\-\-+/g, "-")
    .replace(/^-+/, "")
    .replace(/-+$/, "");
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const mode = (formData.get("mode") as string) || "UPDATE_STOCK_ONLY";
    const adminEmail = (formData.get("adminEmail") as string) || "admin@guaranteedtech.com.ng";

    if (!file) {
      return NextResponse.json({ success: false, error: "No file uploaded" }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const workbook = XLSX.read(buffer, { type: "buffer" });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return NextResponse.json({ success: false, error: "Spreadsheet contains no sheets" }, { status: 400 });
    }

    const rawRows = XLSX.utils.sheet_to_json(workbook.Sheets[firstSheetName]);
    if (!rawRows || rawRows.length === 0) {
      return NextResponse.json({ success: false, error: "Spreadsheet is empty" }, { status: 400 });
    }

    // Query existing categories and brands for lookup
    const [categories, brands] = await Promise.all([
      prisma.category.findMany(),
      prisma.brand.findMany(),
    ]);

    const defaultCategory = categories[0] || (await prisma.category.create({ data: { name: "Laptops", slug: "laptops" } }));
    const defaultBrand = brands[0] || (await prisma.brand.create({ data: { name: "HP", slug: "hp" } }));

    let updatedCount = 0;
    let createdCount = 0;
    let skippedCount = 0;
    const errors: { row: number; sku: string; error: string }[] = [];

    for (let i = 0; i < rawRows.length; i++) {
      const row: any = rawRows[i];
      const rowIdx = i + 2; // Accounting for 1-based index and header

      // Extract fields with flexible column naming
      const sku = (row["SKU"] || row["sku"] || row["Hardware Code"] || "").toString().trim();
      const name = (row["Product Name"] || row["name"] || row["Product"] || row["System Name"] || "").toString().trim();
      const categoryName = (row["Category"] || row["category"] || "").toString().trim();
      const brandName = (row["Brand"] || row["brand"] || "").toString().trim();
      const rawPrice = row["Base Price (NGN)"] ?? row["Price"] ?? row["basePrice"] ?? row["price"];
      const rawQty = row["Stock Quantity"] ?? row["Quantity"] ?? row["stock"] ?? row["Qty"] ?? row["stockQuantity"];
      const condition = (row["Condition"] || row["condition"] || "REFURBISHED").toString().trim().toUpperCase();
      const rawAzikiwe = row["Azikiwe Showroom Stock"] ?? row["Azikiwe"] ?? row["azikiweStock"];
      const rawAsa = row["Asa Road Showroom Stock"] ?? row["Asa"] ?? row["asaRoadStock"];
      const shortDesc = (row["Short Description"] || row["description"] || "").toString().trim();

      if (!sku) {
        errors.push({ row: rowIdx, sku: "EMPTY", error: "Missing SKU" });
        skippedCount++;
        continue;
      }

      const price = rawPrice !== undefined && rawPrice !== null ? parseFloat(String(rawPrice)) : null;
      const qty = rawQty !== undefined && rawQty !== null ? parseInt(String(rawQty), 10) : null;
      const azikiweQty = rawAzikiwe !== undefined && rawAzikiwe !== null ? parseInt(String(rawAzikiwe), 10) : null;
      const asaQty = rawAsa !== undefined && rawAsa !== null ? parseInt(String(rawAsa), 10) : null;

      if (price !== null && (isNaN(price) || price < 0)) {
        errors.push({ row: rowIdx, sku, error: `Invalid price: ${rawPrice}` });
        skippedCount++;
        continue;
      }

      if (qty !== null && (isNaN(qty) || qty < 0)) {
        errors.push({ row: rowIdx, sku, error: `Invalid quantity: ${rawQty}` });
        skippedCount++;
        continue;
      }

      try {
        const existing = await prisma.product.findUnique({
          where: { sku },
          include: { branchStock: true },
        });

        if (existing) {
          // Update existing product
          const finalQty = qty !== null ? qty : existing.stockQuantity;
          const finalPrice = price !== null ? price : existing.basePrice;

          await prisma.product.update({
            where: { id: existing.id },
            data: {
              name: name || existing.name,
              basePrice: finalPrice,
              stockQuantity: finalQty,
              availabilityStatus: finalQty > 0 ? "IN_STOCK" : "OUT_OF_STOCK",
              shortDescription: shortDesc || existing.shortDescription,
            },
          });

          // Branch stock sync if provided
          if (azikiweQty !== null) {
            await prisma.branchInventory.upsert({
              where: { productId_branch: { productId: existing.id, branch: "AZIKIWE_ROAD" } },
              update: { quantity: azikiweQty },
              create: { productId: existing.id, branch: "AZIKIWE_ROAD", quantity: azikiweQty },
            });
          }

          if (asaQty !== null) {
            await prisma.branchInventory.upsert({
              where: { productId_branch: { productId: existing.id, branch: "ASA_ROAD" } },
              update: { quantity: asaQty },
              create: { productId: existing.id, branch: "ASA_ROAD", quantity: asaQty },
            });
          }

          updatedCount++;
        } else {
          // Product does not exist
          if (mode === "UPDATE_STOCK_ONLY") {
            skippedCount++;
            errors.push({ row: rowIdx, sku, error: "Product not found (Update Only mode active)" });
            continue;
          }

          // Add New Product
          if (!name) {
            errors.push({ row: rowIdx, sku, error: "Missing Product Name for new product" });
            skippedCount++;
            continue;
          }

          // Match category
          let matchedCategory = categories.find((c: any) => c.name.toLowerCase() === categoryName.toLowerCase());
          if (!matchedCategory && categoryName) {
            matchedCategory = await prisma.category.create({
              data: { name: categoryName, slug: slugify(categoryName) },
            });
          }
          const finalCategoryId = matchedCategory?.id || defaultCategory.id;

          // Match brand
          let matchedBrand = brands.find((b: any) => b.name.toLowerCase() === brandName.toLowerCase());
          if (!matchedBrand && brandName) {
            matchedBrand = await prisma.brand.create({
              data: { name: brandName, slug: slugify(brandName) },
            });
          }
          const finalBrandId = matchedBrand?.id || defaultBrand.id;

          let baseSlug = slugify(name);
          const slugExists = await prisma.product.findUnique({ where: { slug: baseSlug } });
          if (slugExists) {
            baseSlug = `${baseSlug}-${Date.now().toString(36)}`;
          }

          const finalStock = qty !== null ? qty : (azikiweQty || 0) + (asaQty || 0);

          const newProduct = await prisma.product.create({
            data: {
              sku,
              name,
              slug: baseSlug,
              basePrice: price !== null ? price : 250000,
              stockQuantity: finalStock,
              lowStockThreshold: 3,
              availabilityStatus: finalStock > 0 ? "IN_STOCK" : "OUT_OF_STOCK",
              condition: ["BRAND_NEW", "OPEN_BOX", "REFURBISHED"].includes(condition) ? (condition as any) : "REFURBISHED",
              shortDescription: shortDesc || `${name} — Inspected & Certified by GuaranteedTech Aba.`,
              categoryId: finalCategoryId,
              brandId: finalBrandId,
              isPublished: true,
            },
          });

          if (azikiweQty !== null) {
            await prisma.branchInventory.create({
              data: { productId: newProduct.id, branch: "AZIKIWE_ROAD", quantity: azikiweQty },
            });
          }

          if (asaQty !== null) {
            await prisma.branchInventory.create({
              data: { productId: newProduct.id, branch: "ASA_ROAD", quantity: asaQty },
            });
          }

          createdCount++;
        }
      } catch (rowErr: any) {
        errors.push({ row: rowIdx, sku, error: rowErr.message || "Database error on row" });
        skippedCount++;
      }
    }

    // Log the bulk import action
    await prisma.auditLog.create({
      data: {
        action: "BULK_INVENTORY_IMPORT",
        entity: "Inventory",
        details: JSON.stringify({
          fileName: file.name,
          fileSize: file.size,
          mode,
          totalRows: rawRows.length,
          updatedCount,
          createdCount,
          skippedCount,
          errorsCount: errors.length,
          adminEmail,
          timestamp: new Date().toISOString(),
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: `Processed ${rawRows.length} rows: ${updatedCount} updated, ${createdCount} created, ${skippedCount} skipped.`,
      stats: {
        totalRows: rawRows.length,
        updatedCount,
        createdCount,
        skippedCount,
      },
      errors: errors.slice(0, 20),
    });
  } catch (err: any) {
    console.error("Bulk inventory import error:", err);
    return NextResponse.json({ success: false, error: err.message || "Import failed" }, { status: 500 });
  }
}
