import React from "react";
import prisma from "@/lib/prisma";
import { InventoryClient } from "./InventoryClient";

export const dynamic = "force-dynamic";

export default async function AdminInventoryPage() {
  const [products, categories, brands, recentAudits] = await Promise.all([
    prisma.product.findMany({
      where: { isArchived: false },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        name: true,
        sku: true,
        basePrice: true,
        condition: true,
        stockQuantity: true,
        lowStockThreshold: true,
        availabilityStatus: true,
        updatedAt: true,
        category: { select: { id: true, name: true, slug: true } },
        brand: { select: { id: true, name: true, slug: true } },
        images: {
          take: 1,
          orderBy: { displayOrder: "asc" },
          select: { url: true },
        },
        branchStock: true,
      },
    }),
    prisma.category.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, slug: true },
    }),
    prisma.brand.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, slug: true },
    }),
    prisma.auditLog.findMany({
      where: {
        action: { in: ["INVENTORY_ADJUSTMENT", "BULK_INVENTORY_IMPORT"] },
      },
      take: 10,
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const totalProducts = products.length;
  const totalUnits = products.reduce((acc: number, p: any) => acc + (p.stockQuantity || 0), 0);
  const lowStockCount = products.filter((p: any) => p.stockQuantity > 0 && p.stockQuantity <= (p.lowStockThreshold || 3)).length;
  const outOfStockCount = products.filter((p: any) => p.stockQuantity === 0).length;
  const totalValuation = products.reduce((acc: number, p: any) => acc + (Number(p.basePrice || 0) * (p.stockQuantity || 0)), 0);

  const initialStats = {
    totalProducts,
    totalUnits,
    lowStockCount,
    outOfStockCount,
    totalValuation,
  };

  return (
    <div className="space-y-6 font-sans">
      <div className="pb-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-light text-slate-800 tracking-wide uppercase">
            GuaranteedTech Inventory &amp; Stock Operations
          </h1>
          <p className="text-xs font-extralight text-slate-400 mt-1">
            Real-time business inventory control, multi-showroom unit balancing, spreadsheet bulk imports, and audit log tracking.
          </p>
        </div>
      </div>

      <InventoryClient
        initialProducts={products as any}
        initialStats={initialStats}
        categories={categories}
        brands={brands}
        recentAudits={recentAudits as any}
      />
    </div>
  );
}
