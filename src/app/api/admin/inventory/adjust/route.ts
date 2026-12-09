import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdminSession, INVENTORY_ADMIN_ROLES } from "@/lib/adminAuth";

export async function POST(request: Request) {
  const auth = await requireAdminSession(INVENTORY_ADMIN_ROLES);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const { productId, newStockQuantity, branch = "TOTAL", reason, notes, adminEmail = "admin@guaranteedtech.com.ng" } = body;

    if (!productId) {
      return NextResponse.json({ success: false, error: "Product ID is required" }, { status: 400 });
    }

    if (newStockQuantity === undefined || isNaN(Number(newStockQuantity)) || Number(newStockQuantity) < 0) {
      return NextResponse.json({ success: false, error: "Valid non-negative stock quantity is required" }, { status: 400 });
    }

    const qty = parseInt(String(newStockQuantity), 10);

    const product = await prisma.product.findUnique({
      where: { id: productId },
      include: { branchStock: true },
    });

    if (!product) {
      return NextResponse.json({ success: false, error: "Product not found" }, { status: 404 });
    }

    const previousStock = product.stockQuantity;
    const diff = qty - previousStock;

    let updatedProduct;

    if (branch === "AZIKIWE_ROAD") {
      const azikiweCurrent = product.branchStock?.find((b: any) => b.branch === "AZIKIWE_ROAD")?.quantity || 0;
      const asaCurrent = product.branchStock?.find((b: any) => b.branch === "ASA_ROAD")?.quantity || 0;
      const newTotal = qty + asaCurrent;

      await prisma.branchInventory.upsert({
        where: { productId_branch: { productId, branch: "AZIKIWE_ROAD" } },
        update: { quantity: qty },
        create: { productId, branch: "AZIKIWE_ROAD", quantity: qty },
      });

      updatedProduct = await prisma.product.update({
        where: { id: productId },
        data: {
          stockQuantity: newTotal,
          availabilityStatus: newTotal > 0 ? "IN_STOCK" : "OUT_OF_STOCK",
        },
      });
    } else if (branch === "ASA_ROAD") {
      const azikiweCurrent = product.branchStock?.find((b: any) => b.branch === "AZIKIWE_ROAD")?.quantity || 0;
      const newTotal = azikiweCurrent + qty;

      await prisma.branchInventory.upsert({
        where: { productId_branch: { productId, branch: "ASA_ROAD" } },
        update: { quantity: qty },
        create: { productId, branch: "ASA_ROAD", quantity: qty },
      });

      updatedProduct = await prisma.product.update({
        where: { id: productId },
        data: {
          stockQuantity: newTotal,
          availabilityStatus: newTotal > 0 ? "IN_STOCK" : "OUT_OF_STOCK",
        },
      });
    } else {
      // Direct total update
      updatedProduct = await prisma.product.update({
        where: { id: productId },
        data: {
          stockQuantity: qty,
          availabilityStatus: qty > 0 ? "IN_STOCK" : "OUT_OF_STOCK",
        },
      });
    }

    // Record audit log
    const audit = await prisma.auditLog.create({
      data: {
        action: "INVENTORY_ADJUSTMENT",
        entity: "Product",
        entityId: productId,
        details: JSON.stringify({
          productName: product.name,
          sku: product.sku,
          branch,
          previousStock,
          newStock: updatedProduct.stockQuantity,
          change: diff > 0 ? `+${diff}` : `${diff}`,
          reason: reason || "Manual Inventory Reconciliation",
          notes: notes || "",
          adminEmail,
          timestamp: new Date().toISOString(),
        }),
      },
    });

    return NextResponse.json({
      success: true,
      product: updatedProduct,
      audit,
      message: `Stock successfully adjusted for ${product.name}`,
    });
  } catch (err: any) {
    console.error("Inventory adjustment error:", err);
    return NextResponse.json({ success: false, error: err.message || "Failed to adjust stock" }, { status: 500 });
  }
}
