import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { getAdminSession } from "@/lib/adminAuth";
import { formatNaira } from "@/lib/currency";
import { AdminTrendCharts, type DailyTrendPoint } from "@/components/admin/AdminTrendCharts";
import {
  TrendingUp,
  ShoppingCart,
  Package,
  AlertTriangle,
  ArrowRight,
  Plus,
  Sparkles,
  Briefcase,
  MessageSquare,
  Boxes,
  CheckCircle2,
  Clock,
  CreditCard,
} from "lucide-react";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const session = await getAdminSession();
  if (!session) {
    redirect("/admin/login");
  }

  const fourteenDaysAgo = new Date();
  fourteenDaysAgo.setHours(0, 0, 0, 0);
  fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 13);

  const [
    allStockRows,
    publishedProducts,
    draftProducts,
    totalCategories,
    totalBrands,
    activePromotions,
    totalOrders,
    pendingOrdersCount,
    completedOrdersCount,
    interventionOrdersCount,
    paidRevenueAgg,
    recentOrders,
    last14DayOrders,
    newEnquiriesCount,
    recentEnquiries,
    pendingRfqsCount,
    recentRfqs,
    newsletterCount,
    topProducts,
  ] = await Promise.all([
    prisma.product.findMany({
      where: { isArchived: false },
      select: {
        id: true,
        name: true,
        stockQuantity: true,
        lowStockThreshold: true,
        category: { select: { name: true } },
      },
    }),
    prisma.product.count({ where: { isPublished: true, isArchived: false } }),
    prisma.product.count({ where: { isPublished: false, isArchived: false } }),
    prisma.category.count(),
    prisma.brand.count(),
    prisma.promotion.count({ where: { isActive: true } }),
    prisma.order.count(),
    prisma.order.count({
      where: {
        status: {
          in: [
            "PENDING_PAYMENT",
            "PAYMENT_CONFIRMED",
            "PROCESSING",
            "READY_FOR_FULFILMENT",
            "ON_HOLD_STOCK_CONFLICT",
          ],
        },
      },
    }),
    prisma.order.count({ where: { status: "DELIVERED" } }),
    prisma.order.count({
      where: {
        OR: [{ needsIntervention: true }, { status: "ON_HOLD_STOCK_CONFLICT" }],
      },
    }),
    prisma.order.aggregate({
      where: { paymentStatus: { in: ["PAID", "SUCCESSFUL"] } },
      _sum: { totalAmount: true },
    }),
    prisma.order.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      include: { items: true },
    }),
    prisma.order.findMany({
      where: { createdAt: { gte: fourteenDaysAgo } },
      select: { createdAt: true, totalAmount: true, paymentStatus: true },
    }),
    prisma.productEnquiry.count({ where: { status: "PENDING" } }),
    prisma.productEnquiry.findMany({
      orderBy: { createdAt: "desc" },
      take: 4,
    }),
    prisma.corporateRfq.count({ where: { status: { in: ["NEW", "REVIEWING"] } } }),
    prisma.corporateRfq.findMany({
      orderBy: { createdAt: "desc" },
      take: 4,
    }),
    prisma.newsletterSubscriber.count(),
    prisma.product.findMany({
      where: { isArchived: false },
      orderBy: { salesCount: "desc" },
      take: 5,
      include: { category: true },
    }),
  ]);

  // Consistent per-product threshold matching /admin/inventory
  const totalProducts = allStockRows.length;
  const outOfStockRows = allStockRows.filter((p: any) => (p.stockQuantity || 0) <= 0);
  const lowStockRows = allStockRows.filter((p: any) => {
    const qty = p.stockQuantity || 0;
    const threshold = p.lowStockThreshold || 3;
    return qty > 0 && qty <= threshold;
  });
  const healthyStockCount = Math.max(0, totalProducts - outOfStockRows.length - lowStockRows.length);
  const lowStockProductsList = [...outOfStockRows, ...lowStockRows]
    .sort((a: any, b: any) => (a.stockQuantity || 0) - (b.stockQuantity || 0))
    .slice(0, 5);

  const totalRevenue = paidRevenueAgg._sum.totalAmount || 0;

  // Build real 14-day trend series
  const dailyMap = new Map<string, DailyTrendPoint>();
  for (let i = 0; i < 14; i++) {
    const d = new Date(fourteenDaysAgo);
    d.setDate(fourteenDaysAgo.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-NG", { day: "numeric", month: "short" });
    dailyMap.set(key, { dateKey: key, label, revenue: 0, orders: 0 });
  }
  for (const ord of last14DayOrders) {
    const key = new Date(ord.createdAt).toISOString().slice(0, 10);
    const bucket = dailyMap.get(key);
    if (bucket) {
      bucket.orders += 1;
      if (ord.paymentStatus === "PAID" || ord.paymentStatus === "SUCCESSFUL") {
        bucket.revenue += Number(ord.totalAmount || 0);
      }
    }
  }
  const dailySeries = Array.from(dailyMap.values());

  const isPaidStatus = (s: string) => s === "PAID" || s === "SUCCESSFUL";

  return (
    <div className="space-y-5 sm:space-y-7 font-sans">
      {/* 1. Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-2xl font-light text-slate-800 tracking-wide uppercase">
              Store Overview
            </h1>
            <span className="text-[10px] font-medium uppercase tracking-[0.14em] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              Live Data
            </span>
          </div>
          <p className="text-xs font-extralight text-slate-500 mt-0.5">
            Sales performance, active order alerts, and inventory status at a glance.
          </p>
        </div>

        <Link
          href="/admin/finance"
          className="hidden sm:inline-flex items-center gap-1.5 px-4 min-h-[38px] bg-white border border-slate-200 hover:border-[#FFB200] rounded-full text-xs font-light text-slate-700"
        >
          <CreditCard className="w-3.5 h-3.5 text-[#E6A100]" /> Finance &amp; Paystack
        </Link>
      </div>

      {/* 2. Quick Actions (Compact 2×2 on mobile, 4-col on desktop) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        <Link
          href="/admin/products/new"
          className="min-h-[44px] px-3 py-2.5 bg-[#FFB200] hover:bg-[#E6A100] text-slate-950 font-semibold text-xs rounded-lg flex items-center justify-center gap-1.5 transition-colors"
        >
          <Plus className="w-4 h-4 stroke-[2]" /> Add Product
        </Link>
        <Link
          href="/admin/inventory"
          className="min-h-[44px] px-3 py-2.5 bg-white border border-slate-200 hover:border-[#FFB200] text-slate-800 font-medium text-xs rounded-lg flex items-center justify-center gap-1.5 transition-colors"
        >
          <Boxes className="w-4 h-4 text-[#E6A100]" /> Inventory
        </Link>
        <Link
          href="/admin/orders"
          className="min-h-[44px] px-3 py-2.5 bg-white border border-slate-200 hover:border-[#FFB200] text-slate-800 font-medium text-xs rounded-lg flex items-center justify-center gap-1.5 transition-colors"
        >
          <ShoppingCart className="w-4 h-4 text-blue-600" /> View Orders
        </Link>
        <Link
          href="/admin/promotions"
          className="min-h-[44px] px-3 py-2.5 bg-white border border-slate-200 hover:border-[#FFB200] text-slate-800 font-medium text-xs rounded-lg flex items-center justify-center gap-1.5 transition-colors"
        >
          <Sparkles className="w-4 h-4 text-[#E6A100]" /> Promotion
        </Link>
      </div>

      {/* 3. Business Performance KPIs (2×2 on mobile, 4-col on desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-3.5 sm:p-5 rounded-lg border border-[#EBEBEB] space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500">Total Sales</span>
            <TrendingUp className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-semibold sm:font-normal text-slate-900 tracking-tight truncate naira-currency">
            {formatNaira(totalRevenue)}
          </div>
          <span className="text-[10px] sm:text-[11px] text-slate-400 font-light block truncate">
            Verified paid revenue
          </span>
        </div>

        <div className="bg-white p-3.5 sm:p-5 rounded-lg border border-[#EBEBEB] space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500">Orders</span>
            <ShoppingCart className="w-4 h-4 text-blue-600 flex-shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-semibold sm:font-normal text-slate-900 tracking-tight naira-currency">
            {totalOrders}
          </div>
          <span className="text-[10px] sm:text-[11px] text-slate-400 font-light block truncate">
            All recorded orders
          </span>
        </div>

        <div className="bg-white p-3.5 sm:p-5 rounded-lg border border-[#EBEBEB] space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500">Pending</span>
            <Clock className="w-4 h-4 text-amber-600 flex-shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-semibold sm:font-normal text-amber-700 tracking-tight naira-currency">
            {pendingOrdersCount}
          </div>
          <span className="text-[10px] sm:text-[11px] text-slate-400 font-light block truncate">
            Needs fulfillment
          </span>
        </div>

        <div className="bg-white p-3.5 sm:p-5 rounded-lg border border-[#EBEBEB] space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500">Delivered</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-semibold sm:font-normal text-emerald-700 tracking-tight naira-currency">
            {completedOrdersCount}
          </div>
          <span className="text-[10px] sm:text-[11px] text-slate-400 font-light block truncate">
            Completed orders
          </span>
        </div>
      </div>

      {/* 4. Operational Alerts Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <Link
          href="/admin/orders"
          className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            interventionOrdersCount > 0
              ? "bg-red-50 border-red-200 text-red-900"
              : "bg-white border-slate-200 text-slate-700"
          }`}
        >
          <span className="font-light truncate">Attention Needed</span>
          <span className={`font-semibold naira-currency ${interventionOrdersCount > 0 ? "text-red-700" : "text-slate-900"}`}>
            {interventionOrdersCount}
          </span>
        </Link>
        <Link
          href="/admin/inventory"
          className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            outOfStockRows.length > 0
              ? "bg-red-50/70 border-red-200 text-red-900"
              : "bg-white border-slate-200 text-slate-700"
          }`}
        >
          <span className="font-light truncate">Out of Stock</span>
          <span className="font-semibold text-red-600 naira-currency">{outOfStockRows.length}</span>
        </Link>
        <Link
          href="/admin/inventory"
          className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            lowStockRows.length > 0
              ? "bg-amber-50 border-amber-200 text-amber-900"
              : "bg-white border-slate-200 text-slate-700"
          }`}
        >
          <span className="font-light truncate">Low Stock</span>
          <span className="font-semibold text-amber-700 naira-currency">{lowStockRows.length}</span>
        </Link>
        <Link
          href="/admin/rfq"
          className="p-3 rounded-lg border bg-white border-slate-200 text-slate-700 text-xs flex items-center justify-between gap-2"
        >
          <span className="font-light truncate">RFQs / Enquiries</span>
          <span className="font-semibold text-purple-700 naira-currency">
            {pendingRfqsCount + newEnquiriesCount}
          </span>
        </Link>
      </div>

      {/* 5. Responsive 14-Day Trend Chart & Inventory Health */}
      <AdminTrendCharts
        dailySeries={dailySeries}
        inStockCount={healthyStockCount}
        lowStockCount={lowStockRows.length}
        outOfStockCount={outOfStockRows.length}
      />

      {/* 6. Recent Orders + Low Stock & Best Sellers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white rounded-lg border border-[#EBEBEB] p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="font-medium text-xs uppercase tracking-[0.14em] text-slate-800 flex items-center gap-2">
                <ShoppingCart className="w-3.5 h-3.5 text-[#FFB200]" /> Recent Orders
              </h3>
              <p className="text-[11px] font-extralight text-slate-400 mt-0.5">
                Storefront &amp; WhatsApp orders
              </p>
            </div>
            <Link
              href="/admin/orders"
              className="text-xs font-medium text-[#d99700] hover:underline inline-flex items-center gap-1 min-h-[36px]"
            >
              <span>View All</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          {/* Mobile Order Cards */}
          <div className="lg:hidden space-y-2.5">
            {recentOrders.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400 font-light">
                No customer orders recorded yet.
              </p>
            ) : (
              recentOrders.map((ord: any) => (
                <Link
                  key={ord.id}
                  href="/admin/orders"
                  className="block p-3 rounded-lg border border-slate-200 hover:border-[#FFB200] space-y-2 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-medium text-slate-900 truncate">
                      {ord.orderNumber}
                    </span>
                    <span className="text-xs font-semibold text-slate-900 naira-currency flex-shrink-0">
                      {formatNaira(ord.totalAmount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 min-w-0">
                    <span className="truncate">{ord.customerName}</span>
                    <span className="truncate flex-shrink-0">
                      {ord.deliveryCity ? `${ord.deliveryCity}, ${ord.deliveryState}` : ord.customerPhone}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] font-medium uppercase ${
                        isPaidStatus(ord.paymentStatus)
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-amber-50 text-amber-800 border border-amber-200"
                      }`}
                    >
                      {ord.paymentStatus.replace(/_/g, " ")}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-medium text-[9px] uppercase">
                      {ord.status.replace(/_/g, " ")}
                    </span>
                  </div>
                </Link>
              ))
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate-400 border-b border-slate-100 bg-slate-50/50">
                <tr>
                  <th className="py-2.5 px-3">Order #</th>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3">Amount (₦)</th>
                  <th className="py-2.5 px-3">Payment</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-light text-slate-600">
                {recentOrders.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400 italic font-extralight">
                      No customer orders recorded yet.
                    </td>
                  </tr>
                ) : (
                  recentOrders.map((ord: any) => (
                    <tr key={ord.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="py-3 px-3 font-mono text-slate-800 font-normal">
                        {ord.orderNumber}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-normal text-slate-800 block">{ord.customerName}</span>
                        <span className="text-[10px] font-extralight text-slate-400">
                          {ord.deliveryCity ? `${ord.deliveryCity}, ${ord.deliveryState}` : ord.customerPhone}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-800 naira-currency">
                        {formatNaira(ord.totalAmount)}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-medium uppercase tracking-wider ${
                            isPaidStatus(ord.paymentStatus)
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-amber-50 text-amber-800 border border-amber-200"
                          }`}
                        >
                          {ord.paymentStatus}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-medium text-[9px] uppercase tracking-wider">
                          {ord.status.replace(/_/g, " ")}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Low Stock Watchlist & Best Sellers */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-white rounded-lg border border-[#EBEBEB] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-medium text-xs uppercase tracking-[0.14em] text-red-600 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 stroke-[1.6]" /> Stock Watchlist
              </h3>
              <Link href="/admin/inventory" className="text-[11px] font-light text-slate-500 hover:text-slate-800">
                Manage &rarr;
              </Link>
            </div>
            <div className="space-y-2.5">
              {lowStockProductsList.length === 0 ? (
                <p className="text-xs text-slate-400 font-light py-3 text-center">
                  All active products are well stocked.
                </p>
              ) : (
                lowStockProductsList.map((p: any) => (
                  <div key={p.id} className="flex justify-between items-center gap-2 text-xs">
                    <div className="min-w-0">
                      <Link
                        href={`/admin/products/${p.id}/edit`}
                        className="text-slate-800 hover:text-amber-600 font-normal truncate block"
                      >
                        {p.name}
                      </Link>
                      <span className="text-[10px] font-light text-slate-400 block truncate">
                        {p.category?.name || "Hardware"}
                      </span>
                    </div>
                    <span
                      className={`font-medium px-2 py-0.5 rounded-full text-[10px] flex-shrink-0 ${
                        p.stockQuantity <= 0
                          ? "bg-red-50 text-red-600 border border-red-200"
                          : "bg-amber-50 text-amber-800 border border-amber-200"
                      }`}
                    >
                      {p.stockQuantity <= 0 ? "Out" : `${p.stockQuantity} left`}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white rounded-lg border border-[#EBEBEB] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-medium text-xs uppercase tracking-[0.14em] text-slate-800 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#FFB200]" /> Best Sellers
              </h3>
              <Link href="/admin/products" className="text-[11px] font-light text-slate-500 hover:text-slate-800">
                All &rarr;
              </Link>
            </div>
            <div className="space-y-3">
              {topProducts.map((p: any) => (
                <div key={p.id} className="flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <Link
                      href={`/admin/products/${p.id}/edit`}
                      className="font-normal text-slate-800 hover:text-amber-600 truncate block"
                    >
                      {p.name}
                    </Link>
                    <span className="text-slate-400 text-[10px] font-light block truncate naira-currency">
                      {p.sku} • {formatNaira(p.basePrice)}
                    </span>
                  </div>
                  <span className="font-semibold text-[#d99700] flex-shrink-0 naira-currency">
                    {p.salesCount} sold
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Secondary Storefront Stats */}
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-white p-3 rounded-lg border border-slate-200 text-center">
              <span className="text-[9px] uppercase text-slate-400 block">Live</span>
              <span className="text-sm font-semibold text-slate-800">{publishedProducts}</span>
              <span className="text-[9px] text-slate-400 block">{draftProducts} draft</span>
            </div>
            <div className="bg-white p-3 rounded-lg border border-slate-200 text-center">
              <span className="text-[9px] uppercase text-slate-400 block">Depts</span>
              <span className="text-sm font-semibold text-slate-800">{totalCategories}</span>
              <span className="text-[9px] text-slate-400 block">{totalBrands} brands</span>
            </div>
            <div className="bg-white p-3 rounded-lg border border-slate-200 text-center">
              <span className="text-[9px] uppercase text-slate-400 block">Promos</span>
              <span className="text-sm font-semibold text-emerald-700">{activePromotions}</span>
              <span className="text-[9px] text-slate-400 block">{newsletterCount} subs</span>
            </div>
          </div>
        </div>
      </div>

      {/* 7. Leads Pipeline (Corporate RFQs & Enquiries) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-lg border border-[#EBEBEB] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h3 className="font-medium text-xs uppercase tracking-[0.14em] text-slate-800 flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-purple-600" /> Recent Corporate RFQs
            </h3>
            <Link href="/admin/rfq" className="text-[11px] font-light text-slate-500 hover:text-slate-800">
              View All &rarr;
            </Link>
          </div>
          <div className="space-y-2.5">
            {recentRfqs.length === 0 ? (
              <p className="text-xs text-slate-400 font-light py-3 text-center">No corporate RFQs yet.</p>
            ) : (
              recentRfqs.map((r: any) => (
                <div key={r.id} className="flex items-center justify-between gap-2 text-xs min-w-0">
                  <div className="min-w-0">
                    <p className="font-normal text-slate-800 truncate">{r.companyName}</p>
                    <p className="text-[10px] font-light text-slate-400 truncate">{r.email}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 text-[9px] font-medium uppercase flex-shrink-0">
                    {r.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white rounded-lg border border-[#EBEBEB] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h3 className="font-medium text-xs uppercase tracking-[0.14em] text-slate-800 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-blue-600" /> Customer Enquiries
            </h3>
            <Link href="/admin/enquiries" className="text-[11px] font-light text-slate-500 hover:text-slate-800">
              View All &rarr;
            </Link>
          </div>
          <div className="space-y-2.5">
            {recentEnquiries.length === 0 ? (
              <p className="text-xs text-slate-400 font-light py-3 text-center">No recent enquiries.</p>
            ) : (
              recentEnquiries.map((eq: any) => (
                <div key={eq.id} className="flex items-center justify-between gap-2 text-xs min-w-0">
                  <div className="min-w-0">
                    <p className="font-normal text-slate-800 truncate">{eq.name || eq.customerName || "Customer"}</p>
                    <p className="text-[10px] font-light text-slate-400 truncate">
                      {eq.requestedProduct || eq.subject || eq.phone}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[9px] font-medium uppercase flex-shrink-0">
                    {eq.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
