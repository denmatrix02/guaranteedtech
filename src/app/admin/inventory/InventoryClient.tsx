"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Boxes,
  Search,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ExternalLink,
  Package,
  DollarSign,
  XCircle,
  FileSpreadsheet,
  Download,
  Upload,
  History,
  SlidersHorizontal,
  ChevronRight,
  ArrowUpDown,
  Check,
  AlertCircle,
  Loader2,
  Eye,
  Plus,
} from "lucide-react";
import { formatNaira } from "@/lib/currency";

interface InventoryClientProps {
  initialProducts: any[];
  initialStats: {
    totalProducts: number;
    totalUnits: number;
    lowStockCount: number;
    outOfStockCount: number;
    totalValuation: number;
  };
  categories: { id: string; name: string; slug: string }[];
  brands: { id: string; name: string; slug: string }[];
  recentAudits: any[];
}

export function InventoryClient({
  initialProducts,
  initialStats,
  categories,
  brands,
  recentAudits,
}: InventoryClientProps) {
  const [products, setProducts] = useState(initialProducts);
  const [stats, setStats] = useState(initialStats);
  const [audits, setAudits] = useState(recentAudits);

  const [activeTab, setActiveTab] = useState<"table" | "import" | "audit">("table");

  // Filters & Search
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [brandFilter, setBrandFilter] = useState("ALL");
  const [stockFilter, setStockFilter] = useState("ALL");

  // Inline editing state: { [productId]: { azikiweStock, asaRoadStock, lowStockThreshold } }
  const [editedRows, setEditedRows] = useState<Record<string, any>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  // Dedicated Stock Adjustment Modal State
  const [adjustModalProduct, setAdjustModalProduct] = useState<any | null>(null);
  const [adjustBranch, setAdjustBranch] = useState<"TOTAL" | "AZIKIWE_ROAD" | "ASA_ROAD">("TOTAL");
  const [adjustQuantity, setAdjustQuantity] = useState<string>("");
  const [adjustReason, setAdjustReason] = useState<string>("INVENTORY_RECONCILIATION");
  const [adjustNotes, setAdjustNotes] = useState<string>("");
  const [isAdjusting, setIsAdjusting] = useState(false);

  // Import State
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importMode, setImportMode] = useState<"UPDATE_STOCK_ONLY" | "ADD_OR_UPDATE">("UPDATE_STOCK_ONLY");
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<any | null>(null);

  // Toast State
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const refreshStats = (currentProducts: any[]) => {
    const totalProducts = currentProducts.length;
    const totalUnits = currentProducts.reduce((acc, p) => acc + (p.stockQuantity || 0), 0);
    const lowStockCount = currentProducts.filter(
      (p) => p.stockQuantity > 0 && p.stockQuantity <= (p.lowStockThreshold || 3)
    ).length;
    const outOfStockCount = currentProducts.filter((p) => p.stockQuantity === 0).length;
    const totalValuation = currentProducts.reduce(
      (acc, p) => acc + Number(p.basePrice || 0) * (p.stockQuantity || 0),
      0
    );

    setStats({
      totalProducts,
      totalUnits,
      lowStockCount,
      outOfStockCount,
      totalValuation,
    });
  };

  // Inline Field Changes
  const handleFieldChange = (productId: string, field: string, val: string) => {
    setEditedRows((prev) => {
      const current = prev[productId] || {};
      return {
        ...prev,
        [productId]: {
          ...current,
          [field]: val,
        },
      };
    });
  };

  // Quick Save Single Row
  const handleSaveRow = async (p: any) => {
    const edits = editedRows[p.id];
    if (!edits) return;

    setSavingId(p.id);
    try {
      const azikiweCurrent = p.branchStock?.find((b: any) => b.branch === "AZIKIWE_ROAD")?.quantity || 0;
      const asaRoadCurrent = p.branchStock?.find((b: any) => b.branch === "ASA_ROAD")?.quantity || 0;

      const azikiweStock = edits.azikiweStock !== undefined ? parseInt(edits.azikiweStock, 10) || 0 : azikiweCurrent;
      const asaRoadStock = edits.asaRoadStock !== undefined ? parseInt(edits.asaRoadStock, 10) || 0 : asaRoadCurrent;
      const lowStockThreshold = edits.lowStockThreshold !== undefined ? parseInt(edits.lowStockThreshold, 10) || 3 : p.lowStockThreshold;

      const res = await fetch("/api/admin/inventory", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: p.id,
          azikiweStock,
          asaRoadStock,
          lowStockThreshold,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to update stock");

      const newTotal = azikiweStock + asaRoadStock;
      const nextProducts = products.map((item) =>
        item.id === p.id
          ? {
              ...item,
              stockQuantity: newTotal,
              lowStockThreshold,
              availabilityStatus: newTotal > 0 ? "IN_STOCK" : "OUT_OF_STOCK",
              branchStock: [
                { branch: "AZIKIWE_ROAD", quantity: azikiweStock },
                { branch: "ASA_ROAD", quantity: asaRoadStock },
              ],
            }
          : item
      );

      setProducts(nextProducts);
      refreshStats(nextProducts);

      setEditedRows((prev) => {
        const next = { ...prev };
        delete next[p.id];
        return next;
      });

      showToast("success", `Stock updated for ${p.name}`);
    } catch (err: any) {
      showToast("error", err.message || "Failed to save stock.");
    } finally {
      setSavingId(null);
    }
  };

  // Open Dedicated Adjustment Modal
  const openAdjustModal = (product: any) => {
    setAdjustModalProduct(product);
    setAdjustBranch("TOTAL");
    setAdjustQuantity(String(product.stockQuantity || 0));
    setAdjustReason("INVENTORY_RECONCILIATION");
    setAdjustNotes("");
  };

  // Submit Dedicated Stock Adjustment (with Audit Log)
  const handlePerformAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustModalProduct) return;

    setIsAdjusting(true);
    try {
      const res = await fetch("/api/admin/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: adjustModalProduct.id,
          branch: adjustBranch,
          newStockQuantity: adjustQuantity,
          reason: adjustReason,
          notes: adjustNotes,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to adjust stock");

      const updatedQty = data.product.stockQuantity;
      const adjustedNum = Math.max(0, parseInt(adjustQuantity, 10) || 0);
      const nextProducts = products.map((item) => {
        if (item.id !== adjustModalProduct.id) return item;
        let nextBranchStock = Array.isArray(item.branchStock) ? [...item.branchStock] : [];
        if (adjustBranch === "AZIKIWE_ROAD" || adjustBranch === "ASA_ROAD") {
          const exists = nextBranchStock.some((b: any) => b.branch === adjustBranch);
          if (exists) {
            nextBranchStock = nextBranchStock.map((b: any) =>
              b.branch === adjustBranch ? { ...b, quantity: adjustedNum } : b
            );
          } else {
            nextBranchStock.push({ branch: adjustBranch, quantity: adjustedNum });
          }
        }
        return {
          ...item,
          stockQuantity: updatedQty,
          updatedAt: data.product.updatedAt || new Date().toISOString(),
          availabilityStatus: updatedQty > 0 ? "IN_STOCK" : "OUT_OF_STOCK",
          branchStock: nextBranchStock,
        };
      });

      setProducts(nextProducts);
      refreshStats(nextProducts);

      if (data.audit) {
        setAudits((prev) => [data.audit, ...prev]);
      }

      showToast("success", `Stock successfully adjusted for ${adjustModalProduct.name}`);
      setAdjustModalProduct(null);
    } catch (err: any) {
      showToast("error", err.message || "Adjustment failed.");
    } finally {
      setIsAdjusting(false);
    }
  };

  // Execute Spreadsheet Import
  const handleExecuteImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile) {
      showToast("error", "Please select an Excel or CSV file to upload.");
      return;
    }

    setIsImporting(true);
    setImportResult(null);

    try {
      const formData = new FormData();
      formData.append("file", importFile);
      formData.append("mode", importMode);

      const res = await fetch("/api/admin/inventory/import", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Import failed");

      setImportResult(data);
      showToast("success", data.message || "Import completed successfully!");

      // Refresh inventory table data from backend
      const refreshRes = await fetch("/api/admin/inventory");
      const refreshData = await refreshRes.json();
      if (refreshData?.products) {
        setProducts(refreshData.products);
        refreshStats(refreshData.products);
      }
    } catch (err: any) {
      showToast("error", err.message || "Spreadsheet import error.");
    } finally {
      setIsImporting(false);
    }
  };

  // Filtered Products
  const filtered = products.filter((p) => {
    if (search.trim()) {
      const q = search.toLowerCase();
      if (!p.name.toLowerCase().includes(q) && !p.sku.toLowerCase().includes(q)) return false;
    }

    if (categoryFilter !== "ALL" && p.category?.slug !== categoryFilter) {
      return false;
    }

    if (brandFilter !== "ALL" && p.brand?.slug !== brandFilter) {
      return false;
    }

    if (stockFilter === "LOW_STOCK") {
      return p.stockQuantity > 0 && p.stockQuantity <= (p.lowStockThreshold || 3);
    }
    if (stockFilter === "OUT_OF_STOCK") {
      return p.stockQuantity === 0;
    }
    if (stockFilter === "IN_STOCK") {
      return p.stockQuantity > (p.lowStockThreshold || 3);
    }

    return true;
  });

  return (
    <div className="space-y-6 font-sans">
      {/* Toast Feedback */}
      {toast && (
        <div
          className={`p-3.5 rounded text-xs flex items-center justify-between gap-2 shadow-xs transition-all ${
            toast.type === "success"
              ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
              : "bg-red-50 border border-red-200 text-red-800"
          }`}
        >
          <span className="font-light">{toast.text}</span>
          <button onClick={() => setToast(null)} className="font-bold text-slate-400 cursor-pointer">
            &times;
          </button>
        </div>
      )}

      {/* 1. Real Business KPI Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <div className="bg-white p-4 rounded border border-[#EBEBEB]">
          <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400 block mb-1">
            Active Catalog Systems
          </span>
          <div className="flex items-center justify-between">
            <span className="text-xl font-normal text-slate-800">{stats.totalProducts}</span>
            <Package className="w-4 h-4 text-slate-400 stroke-[1.6]" />
          </div>
          <span className="text-[11px] font-extralight text-slate-400 mt-1 block">Live published items</span>
        </div>

        <div className="bg-white p-4 rounded border border-[#EBEBEB]">
          <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400 block mb-1">
            Total Units in Stock
          </span>
          <div className="flex items-center justify-between">
            <span className="text-xl font-normal text-blue-600">{stats.totalUnits}</span>
            <Boxes className="w-4 h-4 text-blue-500 stroke-[1.6]" />
          </div>
          <span className="text-[11px] font-extralight text-slate-400 mt-1 block">Across all showrooms</span>
        </div>

        <div className="bg-white p-4 rounded border border-[#EBEBEB]">
          <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400 block mb-1">
            Low Stock Alerts (&le; 3)
          </span>
          <div className="flex items-center justify-between">
            <span className="text-xl font-normal text-amber-600">{stats.lowStockCount}</span>
            <AlertTriangle className="w-4 h-4 text-amber-500 stroke-[1.6]" />
          </div>
          <span className="text-[11px] font-extralight text-slate-400 mt-1 block">Needs restocking</span>
        </div>

        <div className="bg-white p-4 rounded border border-[#EBEBEB]">
          <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400 block mb-1">
            Out of Stock (0 units)
          </span>
          <div className="flex items-center justify-between">
            <span className="text-xl font-normal text-red-600">{stats.outOfStockCount}</span>
            <XCircle className="w-4 h-4 text-red-500 stroke-[1.6]" />
          </div>
          <span className="text-[11px] font-extralight text-slate-400 mt-1 block">Depleted catalog items</span>
        </div>

        <div className="col-span-2 sm:col-span-1 bg-white p-4 rounded border border-[#EBEBEB]">
          <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400 block mb-1">
            Inventory Valuation
          </span>
          <div className="flex items-center justify-between">
            <span className="text-base sm:text-lg font-normal text-[#FFB200] truncate">
              {formatNaira(stats.totalValuation)}
            </span>
            <DollarSign className="w-4 h-4 text-[#FFB200] stroke-[1.6]" />
          </div>
          <span className="text-[11px] font-extralight text-slate-400 mt-1 block">Gross inventory value</span>
        </div>
      </div>

      {/* 2. Main Navigation Tabs */}
      <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto no-scrollbar border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab("table")}
          className={`flex items-center gap-2 px-3.5 sm:px-4 py-2.5 text-xs uppercase tracking-wider font-light whitespace-nowrap border-b-2 transition-colors cursor-pointer shrink-0 ${
            activeTab === "table"
              ? "border-[#FFB200] text-slate-900 font-normal bg-amber-50/40"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <Boxes className="w-3.5 h-3.5" />
          <span>Stock Balance ({products.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("import")}
          className={`flex items-center gap-2 px-3.5 sm:px-4 py-2.5 text-xs uppercase tracking-wider font-light whitespace-nowrap border-b-2 transition-colors cursor-pointer shrink-0 ${
            activeTab === "import"
              ? "border-[#FFB200] text-slate-900 font-normal bg-amber-50/40"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
          <span>Bulk Import</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("audit")}
          className={`flex items-center gap-2 px-3.5 sm:px-4 py-2.5 text-xs uppercase tracking-wider font-light whitespace-nowrap border-b-2 transition-colors cursor-pointer shrink-0 ${
            activeTab === "audit"
              ? "border-[#FFB200] text-slate-900 font-normal bg-amber-50/40"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <History className="w-3.5 h-3.5 text-blue-600" />
          <span>Audit Logs ({audits.length})</span>
        </button>
      </div>

      {/* =========================================================================
          TAB 1: SHOWROOM INVENTORY & STOCK TABLE
         ========================================================================= */}
      {activeTab === "table" && (
        <div className="space-y-4">
          {/* Search & Multi-Filters Toolbar */}
          <div className="bg-white p-3.5 sm:p-4 rounded-lg border border-[#EBEBEB] flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 stroke-[1.6]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search model, brand, or SKU..."
                className="w-full pl-9 pr-4 py-2.5 sm:py-2 bg-slate-50 border border-slate-200 rounded text-base sm:text-xs text-slate-800 focus:outline-none focus:border-[#FFB200]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 md:flex md:flex-wrap items-center gap-2">
              {/* Category Filter */}
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full md:w-auto px-3 py-2.5 sm:py-2 bg-slate-50 border border-slate-200 rounded text-base sm:text-xs text-slate-700 focus:outline-none focus:border-[#FFB200]"
              >
                <option value="ALL">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>

              {/* Brand Filter */}
              <select
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className="w-full md:w-auto px-3 py-2.5 sm:py-2 bg-slate-50 border border-slate-200 rounded text-base sm:text-xs text-slate-700 focus:outline-none focus:border-[#FFB200]"
              >
                <option value="ALL">All Brands</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.slug}>
                    {b.name}
                  </option>
                ))}
              </select>

              {/* Stock Level Filter */}
              <select
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value)}
                className="w-full md:w-auto px-3 py-2.5 sm:py-2 bg-slate-50 border border-slate-200 rounded text-base sm:text-xs text-slate-700 focus:outline-none focus:border-[#FFB200]"
              >
                <option value="ALL">All Stock Levels</option>
                <option value="LOW_STOCK">Low Stock (&le; 3)</option>
                <option value="OUT_OF_STOCK">Out of Stock (0)</option>
                <option value="IN_STOCK">In Stock (&gt; 3)</option>
              </select>
            </div>
          </div>

          {/* MOBILE INVENTORY CARDS (< lg) */}
          <div className="lg:hidden space-y-3">
            {filtered.length === 0 ? (
              <div className="bg-white rounded-lg border border-[#EBEBEB] p-8 text-center text-xs text-slate-400 italic">
                No inventory items matching current search and filters.
              </div>
            ) : (
              filtered.map((p) => {
                const edits = editedRows[p.id] || {};
                const azikiweCurrent = p.branchStock?.find((b: any) => b.branch === "AZIKIWE_ROAD")?.quantity || 0;
                const asaRoadCurrent = p.branchStock?.find((b: any) => b.branch === "ASA_ROAD")?.quantity || 0;
                const azikiweVal = edits.azikiweStock !== undefined ? edits.azikiweStock : String(azikiweCurrent);
                const asaRoadVal = edits.asaRoadStock !== undefined ? edits.asaRoadStock : String(asaRoadCurrent);
                const azNum = parseInt(azikiweVal, 10) || 0;
                const asaNum = parseInt(asaRoadVal, 10) || 0;
                const hasChanges = Boolean(editedRows[p.id]);
                const displayTotal = hasChanges ? azNum + asaNum : p.stockQuantity ?? azNum + asaNum;
                const threshold = p.lowStockThreshold || 3;

                return (
                  <div
                    key={p.id}
                    className={`bg-white rounded-lg border p-3.5 space-y-3 ${
                      hasChanges ? "border-amber-400 bg-amber-50/30" : "border-[#EBEBEB]"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-12 h-12 rounded bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                        {p.images?.[0]?.url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.images[0].url} alt={p.name} className="w-full h-full object-contain p-0.5" />
                        ) : (
                          <Package className="w-5 h-5 text-slate-300" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/admin/products/${p.id}/edit`}
                          className="text-sm font-normal text-slate-900 line-clamp-2 leading-snug"
                        >
                          {p.name}
                        </Link>
                        <p className="text-[11px] font-mono text-slate-400 mt-0.5 truncate">
                          SKU: {p.sku}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {p.category?.name || "General"}
                          {p.updatedAt
                            ? ` • Updated ${new Date(p.updatedAt).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}`
                            : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <div>
                        <span className="text-xs font-medium text-slate-900 block">
                          {formatNaira(p.basePrice)}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Total: <strong className="text-slate-800">{displayTotal}</strong> units
                        </span>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] uppercase tracking-wider border ${
                          displayTotal === 0
                            ? "bg-red-50 text-red-600 border-red-200"
                            : displayTotal <= threshold
                            ? "bg-amber-50 text-amber-700 border-amber-200"
                            : "bg-emerald-50 text-emerald-700 border-emerald-200"
                        }`}
                      >
                        {displayTotal === 0 ? "Out of Stock" : displayTotal <= threshold ? "Low Stock" : "In Stock"}
                      </span>
                    </div>

                    {/* Branch Steppers */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-2 space-y-1.5">
                        <span className="text-[10px] uppercase tracking-wider text-slate-500 block text-center">
                          Azikiwe Rd
                        </span>
                        <div className="flex items-center justify-between gap-1">
                          <button
                            type="button"
                            onClick={() => handleFieldChange(p.id, "azikiweStock", String(Math.max(0, azNum - 1)))}
                            className="w-9 h-9 rounded bg-white border border-slate-300 text-slate-700 font-bold text-base flex items-center justify-center"
                            aria-label="Decrease Azikiwe Road stock"
                          >
                            −
                          </button>
                          <span className="text-sm font-medium text-slate-900 tabular-nums">{azNum}</span>
                          <button
                            type="button"
                            onClick={() => handleFieldChange(p.id, "azikiweStock", String(azNum + 1))}
                            className="w-9 h-9 rounded bg-white border border-slate-300 text-slate-700 font-bold text-base flex items-center justify-center"
                            aria-label="Increase Azikiwe Road stock"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-2 space-y-1.5">
                        <span className="text-[10px] uppercase tracking-wider text-slate-500 block text-center">
                          Asa Rd
                        </span>
                        <div className="flex items-center justify-between gap-1">
                          <button
                            type="button"
                            onClick={() => handleFieldChange(p.id, "asaRoadStock", String(Math.max(0, asaNum - 1)))}
                            className="w-9 h-9 rounded bg-white border border-slate-300 text-slate-700 font-bold text-base flex items-center justify-center"
                            aria-label="Decrease Asa Road stock"
                          >
                            −
                          </button>
                          <span className="text-sm font-medium text-slate-900 tabular-nums">{asaNum}</span>
                          <button
                            type="button"
                            onClick={() => handleFieldChange(p.id, "asaRoadStock", String(asaNum + 1))}
                            className="w-9 h-9 rounded bg-white border border-slate-300 text-slate-700 font-bold text-base flex items-center justify-center"
                            aria-label="Increase Asa Road stock"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {hasChanges ? (
                        <button
                          type="button"
                          disabled={savingId === p.id}
                          onClick={() => handleSaveRow(p)}
                          className="flex-1 min-h-[40px] px-3 py-2 bg-[#FFB200] hover:bg-[#FFA500] text-slate-950 rounded-lg text-xs font-medium shadow-sm disabled:opacity-50"
                        >
                          {savingId === p.id ? "Saving..." : "Save Stock Changes"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openAdjustModal(p)}
                          className="flex-1 min-h-[40px] px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-medium"
                        >
                          Adjust with Audit Reason
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Product Inventory Table (Desktop lg+) */}
          <div className="hidden lg:block bg-white rounded-lg border border-[#EBEBEB] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] font-light uppercase tracking-[0.16em] text-slate-400 border-b border-slate-100">
                  <tr>
                    <th className="py-3 px-4 whitespace-nowrap">Hardware System</th>
                    <th className="py-3 px-4 whitespace-nowrap">Price (NGN)</th>
                    <th className="py-3 px-4 whitespace-nowrap">Azikiwe Rd Showroom</th>
                    <th className="py-3 px-4 whitespace-nowrap">Asa Rd Showroom</th>
                    <th className="py-3 px-4 whitespace-nowrap">Total Units</th>
                    <th className="py-3 px-4 whitespace-nowrap">Status</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-light text-slate-700">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400 font-light italic">
                        No inventory items matching current search and filters.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((p) => {
                      const edits = editedRows[p.id] || {};
                      const azikiweCurrent = p.branchStock?.find((b: any) => b.branch === "AZIKIWE_ROAD")?.quantity || 0;
                      const asaRoadCurrent = p.branchStock?.find((b: any) => b.branch === "ASA_ROAD")?.quantity || 0;

                      const azikiweVal = edits.azikiweStock !== undefined ? edits.azikiweStock : String(azikiweCurrent);
                      const asaRoadVal = edits.asaRoadStock !== undefined ? edits.asaRoadStock : String(asaRoadCurrent);
                      const hasChanges = Boolean(editedRows[p.id]);

                      const currentSum = hasChanges
                        ? (parseInt(azikiweVal, 10) || 0) + (parseInt(asaRoadVal, 10) || 0)
                        : p.stockQuantity ?? (parseInt(azikiweVal, 10) || 0) + (parseInt(asaRoadVal, 10) || 0);

                      return (
                        <tr
                          key={p.id}
                          className={`hover:bg-slate-50/70 transition-colors ${hasChanges ? "bg-amber-50/30" : ""}`}
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded bg-slate-100 border border-slate-200 overflow-hidden flex-shrink-0 flex items-center justify-center">
                                {p.images?.[0]?.url ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={p.images[0].url}
                                    alt={p.name}
                                    className="w-full h-full object-contain p-0.5"
                                  />
                                ) : (
                                  <Package className="w-4 h-4 text-slate-300" />
                                )}
                              </div>
                              <div>
                                <Link
                                  href={`/admin/products/${p.id}/edit`}
                                  className="font-normal text-slate-800 hover:text-blue-600 block line-clamp-1"
                                >
                                  {p.name}
                                </Link>
                                <span className="text-[10px] font-mono text-slate-400 block">
                                  SKU: {p.sku} • {p.brand?.name || "GTC"} • {p.category?.name || "General"}
                                </span>
                              </div>
                            </div>
                          </td>

                          {/* Price */}
                          <td className="py-3 px-4 font-normal text-slate-800 whitespace-nowrap">
                            {formatNaira(p.basePrice)}
                          </td>

                          {/* Azikiwe branch */}
                          <td className="py-3 px-4">
                            <input
                              type="number"
                              min="0"
                              value={azikiweVal}
                              onChange={(e) => handleFieldChange(p.id, "azikiweStock", e.target.value)}
                              className="w-20 px-2.5 py-1 bg-white border border-slate-300 rounded text-xs text-slate-800 font-normal focus:border-[#FFB200]"
                            />
                          </td>

                          {/* Asa road branch */}
                          <td className="py-3 px-4">
                            <input
                              type="number"
                              min="0"
                              value={asaRoadVal}
                              onChange={(e) => handleFieldChange(p.id, "asaRoadStock", e.target.value)}
                              className="w-20 px-2.5 py-1 bg-white border border-slate-300 rounded text-xs text-slate-800 font-normal focus:border-[#FFB200]"
                            />
                          </td>

                          {/* Total Stock */}
                          <td className="py-3 px-4">
                            <span
                              className={`font-normal text-xs ${
                                currentSum === 0 ? "text-red-600 font-medium" : "text-slate-800"
                              }`}
                            >
                              {currentSum} units
                            </span>
                          </td>

                          {/* Status */}
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9px] font-light uppercase tracking-wider ${
                                currentSum === 0
                                  ? "bg-red-50 text-red-600 border border-red-200"
                                  : currentSum <= 3
                                  ? "bg-amber-50 text-amber-700 border border-amber-200"
                                  : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              }`}
                            >
                              {currentSum === 0 ? "Out of Stock" : currentSum <= 3 ? "Low Stock" : "In Stock"}
                            </span>
                          </td>

                          {/* Actions */}
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-2">
                              {hasChanges ? (
                                <button
                                  type="button"
                                  disabled={savingId === p.id}
                                  onClick={() => handleSaveRow(p)}
                                  className="px-3 py-1 bg-[#FFB200] hover:bg-[#FFA500] text-slate-950 rounded text-xs font-normal shadow-xs transition-colors cursor-pointer"
                                >
                                  {savingId === p.id ? "Saving..." : "Save"}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openAdjustModal(p)}
                                  className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-light transition-colors cursor-pointer"
                                  title="Perform stock adjustment with audit log"
                                >
                                  Adjust
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 2: SPREADSHEET BULK INVENTORY IMPORT
         ========================================================================= */}
      {activeTab === "import" && (
        <div className="space-y-6 bg-white p-6 rounded border border-[#EBEBEB]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-normal text-slate-800 uppercase tracking-wide">
                Bulk Excel &amp; CSV Inventory Import
              </h2>
              <p className="text-xs font-extralight text-slate-400 mt-0.5">
                Upload a spreadsheet to update stock quantities and prices, or create new hardware records in bulk.
              </p>
            </div>

            {/* Template Download Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/api/admin/inventory/template?format=xlsx"
                download="GuaranteedTech_Inventory_Template.xlsx"
                className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-light flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .XLSX Template</span>
              </a>
              <a
                href="/api/admin/inventory/template?format=csv"
                download="GuaranteedTech_Inventory_Template.csv"
                className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-light flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .CSV Template</span>
              </a>
            </div>
          </div>

          <form onSubmit={handleExecuteImport} className="space-y-6">
            {/* Mode Selection */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Import Operation Mode
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label
                  className={`p-4 rounded border cursor-pointer transition-all flex items-start gap-3 ${
                    importMode === "UPDATE_STOCK_ONLY"
                      ? "border-amber-500 bg-amber-50/40"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <input
                    type="radio"
                    name="importMode"
                    value="UPDATE_STOCK_ONLY"
                    checked={importMode === "UPDATE_STOCK_ONLY"}
                    onChange={() => setImportMode("UPDATE_STOCK_ONLY")}
                    className="mt-0.5 text-amber-500 focus:ring-amber-400"
                  />
                  <div>
                    <span className="text-xs font-medium text-slate-800 block">
                      Mode A: Update Stock &amp; Prices Only (Recommended)
                    </span>
                    <span className="text-[11px] font-extralight text-slate-500 mt-0.5 block leading-relaxed">
                      Matches existing systems by SKU. Updates stock counts and prices. Skips unknown SKUs without creating unwanted products.
                    </span>
                  </div>
                </label>

                <label
                  className={`p-4 rounded border cursor-pointer transition-all flex items-start gap-3 ${
                    importMode === "ADD_OR_UPDATE"
                      ? "border-amber-500 bg-amber-50/40"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <input
                    type="radio"
                    name="importMode"
                    value="ADD_OR_UPDATE"
                    checked={importMode === "ADD_OR_UPDATE"}
                    onChange={() => setImportMode("ADD_OR_UPDATE")}
                    className="mt-0.5 text-amber-500 focus:ring-amber-400"
                  />
                  <div>
                    <span className="text-xs font-medium text-slate-800 block">
                      Mode B: Add New &amp; Update Existing Systems
                    </span>
                    <span className="text-[11px] font-extralight text-slate-500 mt-0.5 block leading-relaxed">
                      Updates existing systems and creates new catalog systems for any unfamiliar SKUs with provided category and brand names.
                    </span>
                  </div>
                </label>
              </div>
            </div>

            {/* File Dropzone */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Upload Completed Spreadsheet (.xlsx or .csv)
              </label>
              <div className="border-2 border-dashed border-slate-300 rounded p-6 bg-slate-50/50 hover:bg-slate-50 text-center transition-colors">
                <input
                  type="file"
                  id="spreadsheet-file"
                  accept=".xlsx, .xls, .csv"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      setImportFile(e.target.files[0]);
                      setImportResult(null);
                    }
                  }}
                  className="hidden"
                />
                <label htmlFor="spreadsheet-file" className="cursor-pointer block">
                  <FileSpreadsheet className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                  <span className="text-xs font-medium text-slate-800 block">
                    {importFile ? importFile.name : "Click to browse or drag & drop spreadsheet here"}
                  </span>
                  <span className="text-[11px] font-extralight text-slate-400 mt-1 block">
                    Supports Microsoft Excel (.xlsx, .xls) and Comma-Separated Values (.csv) up to 10MB
                  </span>
                </label>
              </div>
            </div>

            {/* Submit Button */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
              <button
                type="submit"
                disabled={isImporting || !importFile}
                className="px-6 py-2.5 bg-[#FFB200] hover:bg-[#FFA500] text-slate-950 rounded text-xs font-normal uppercase tracking-wider flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
              >
                {isImporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Processing Spreadsheet...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    <span>Execute Bulk Import</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Import Result Feedback */}
          {importResult && (
            <div className="mt-6 p-4 rounded bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center gap-2 text-emerald-700 font-medium text-xs">
                <Check className="w-4 h-4 text-emerald-600" />
                <span>{importResult.message}</span>
              </div>

              {importResult.stats && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                  <div className="p-2 bg-white rounded border border-slate-200">
                    <span className="text-[10px] text-slate-400 uppercase block">Total Rows</span>
                    <span className="text-sm font-normal text-slate-800">{importResult.stats.totalRows}</span>
                  </div>
                  <div className="p-2 bg-white rounded border border-slate-200">
                    <span className="text-[10px] text-emerald-600 uppercase block">Updated</span>
                    <span className="text-sm font-normal text-emerald-700">{importResult.stats.updatedCount}</span>
                  </div>
                  <div className="p-2 bg-white rounded border border-slate-200">
                    <span className="text-[10px] text-blue-600 uppercase block">Created</span>
                    <span className="text-sm font-normal text-blue-700">{importResult.stats.createdCount}</span>
                  </div>
                  <div className="p-2 bg-white rounded border border-slate-200">
                    <span className="text-[10px] text-amber-600 uppercase block">Skipped</span>
                    <span className="text-sm font-normal text-amber-700">{importResult.stats.skippedCount}</span>
                  </div>
                </div>
              )}

              {importResult.errors && importResult.errors.length > 0 && (
                <div className="mt-3">
                  <span className="text-[11px] font-medium text-red-700 block mb-1">
                    Issues / Warnings Encountered ({importResult.errors.length}):
                  </span>
                  <div className="max-h-36 overflow-y-auto space-y-1 text-[11px] text-slate-600 font-mono">
                    {importResult.errors.map((err: any, idx: number) => (
                      <div key={idx} className="bg-red-50 p-1.5 rounded text-red-800">
                        Row {err.row} (SKU: {err.sku}): {err.error}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          TAB 3: RECENT AUDIT LOGS
         ========================================================================= */}
      {activeTab === "audit" && (
        <div className="bg-white rounded border border-[#EBEBEB] p-6 space-y-4">
          <div className="pb-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-normal text-slate-800 uppercase tracking-wide">
                Inventory Adjustment &amp; Import Audit Trail
              </h2>
              <p className="text-xs font-extralight text-slate-400 mt-0.5">
                Permanent system log of manual stock revisions, showroom transfers, and spreadsheet uploads.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {audits.length === 0 ? (
              <p className="text-xs font-extralight text-slate-400 italic py-6 text-center">
                No recent inventory adjustments recorded.
              </p>
            ) : (
              audits.map((a: any) => {
                let parsed: any = {};
                try {
                  parsed = a.details ? JSON.parse(a.details) : {};
                } catch {
                  parsed = {};
                }

                return (
                  <div
                    key={a.id}
                    className="p-3.5 rounded border border-slate-100 bg-slate-50/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-normal text-slate-800">
                          {parsed.productName || a.action}
                        </span>
                        {parsed.sku && (
                          <span className="font-mono text-[10px] text-slate-400 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                            {parsed.sku}
                          </span>
                        )}
                        {parsed.change && (
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                              parsed.change.startsWith("+")
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-red-50 text-red-700"
                            }`}
                          >
                            {parsed.change} units
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-extralight text-slate-500 mt-1">
                        Reason: <strong>{parsed.reason || a.action}</strong>
                        {parsed.notes ? ` — "${parsed.notes}"` : ""}
                        {parsed.totalRows ? ` — ${parsed.totalRows} rows processed` : ""}
                      </p>
                    </div>

                    <div className="text-right flex-shrink-0">
                      <span className="text-[11px] text-slate-400 font-light block">
                        {new Date(a.createdAt).toLocaleString()}
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono block">
                        {parsed.adminEmail || "Admin"}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* =========================================================================
          STOCK ADJUSTMENT MODAL (Audit Reason Dialog)
         ========================================================================= */}
      {adjustModalProduct && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-normal text-slate-800 uppercase tracking-wide">
                  Adjust Inventory Stock
                </h3>
                <span className="text-xs text-slate-500 font-light block truncate max-w-xs">
                  {adjustModalProduct.name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAdjustModalProduct(null)}
                className="text-slate-400 hover:text-slate-600 text-lg font-light cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handlePerformAdjustment} className="space-y-4 text-xs">
              {/* Branch */}
              <div>
                <label className="block text-[10px] font-medium uppercase tracking-wider text-slate-500 mb-1">
                  Location / Branch Allocation
                </label>
                <select
                  value={adjustBranch}
                  onChange={(e) => setAdjustBranch(e.target.value as any)}
                  className="w-full px-3 py-2.5 sm:py-2 bg-slate-50 border border-slate-200 rounded text-base sm:text-xs text-slate-800 focus:outline-none focus:border-[#FFB200]"
                >
                  <option value="TOTAL">Total Catalog Stock (All Showrooms)</option>
                  <option value="AZIKIWE_ROAD">Azikiwe Road Showroom</option>
                  <option value="ASA_ROAD">No. 2 Asa Road Showroom</option>
                </select>
              </div>

              {/* New Quantity */}
              <div>
                <label className="block text-[10px] font-medium uppercase tracking-wider text-slate-500 mb-1">
                  New Unit Count *
                </label>
                <input
                  type="number"
                  min="0"
                  inputMode="numeric"
                  required
                  value={adjustQuantity}
                  onChange={(e) => setAdjustQuantity(e.target.value)}
                  className="w-full px-3 py-2.5 sm:py-2 bg-slate-50 border border-slate-200 rounded text-base sm:text-xs text-slate-800 focus:outline-none focus:border-[#FFB200]"
                />
              </div>

              {/* Reason */}
              <div>
                <label className="block text-[10px] font-medium uppercase tracking-wider text-slate-500 mb-1">
                  Adjustment Reason (Required for Audit) *
                </label>
                <select
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="w-full px-3 py-2.5 sm:py-2 bg-slate-50 border border-slate-200 rounded text-base sm:text-xs text-slate-800 focus:outline-none focus:border-[#FFB200]"
                >
                  <option value="RESTOCK">Restock / Supplier Shipment Received</option>
                  <option value="WALK_IN_SALE">In-Store Walk-in / Direct Purchase</option>
                  <option value="INVENTORY_RECONCILIATION">Physical Count Reconciliation</option>
                  <option value="DAMAGED_HARDWARE">Defective / Damaged Hardware</option>
                  <option value="RETURN_SUPPLIER">Return to Distributor / Supplier</option>
                  <option value="OTHER">Other Custom Adjustment</option>
                </select>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-[10px] font-medium uppercase tracking-wider text-slate-500 mb-1">
                  Reference Note / PO Number
                </label>
                <input
                  type="text"
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                  placeholder="e.g. Batch shipment #GTC-2026-11"
                  className="w-full px-3 py-2.5 sm:py-2 bg-slate-50 border border-slate-200 rounded text-base sm:text-xs text-slate-800 focus:outline-none focus:border-[#FFB200]"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAdjustModalProduct(null)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded text-xs transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isAdjusting}
                  className="px-5 py-2 bg-[#FFB200] hover:bg-[#FFA500] text-slate-950 font-medium rounded text-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isAdjusting ? "Recording..." : "Save & Record Audit"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
