"use client";

import React, { useState } from "react";
import { formatNaira } from "@/lib/currency";

export interface DailyTrendPoint {
  dateKey: string;
  label: string;
  revenue: number;
  orders: number;
}

interface AdminTrendChartsProps {
  dailySeries: DailyTrendPoint[];
  inStockCount: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export function AdminTrendCharts({
  dailySeries,
  inStockCount,
  lowStockCount,
  outOfStockCount,
}: AdminTrendChartsProps) {
  const [metric, setMetric] = useState<"revenue" | "orders">("revenue");

  const maxValue = Math.max(
    1,
    ...dailySeries.map((d) => (metric === "revenue" ? d.revenue : d.orders))
  );
  const periodRevenue = dailySeries.reduce((s, d) => s + d.revenue, 0);
  const periodOrders = dailySeries.reduce((s, d) => s + d.orders, 0);

  const totalCatalog = Math.max(1, inStockCount + lowStockCount + outOfStockCount);
  const inPct = Math.round((inStockCount / totalCatalog) * 100);
  const lowPct = Math.round((lowStockCount / totalCatalog) * 100);
  const outPct = Math.max(0, 100 - inPct - lowPct);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
      {/* 14-Day Sales & Orders Trend Chart (Zero horizontal overflow) */}
      <div className="lg:col-span-8 bg-white rounded-lg border border-[#EBEBEB] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-slate-800">
              14-Day Performance Trend
            </h3>
            <p className="text-[11px] font-light text-slate-500 mt-0.5 naira-currency">
              {metric === "revenue"
                ? `${formatNaira(periodRevenue)} paid revenue (last 14 days)`
                : `${periodOrders} recorded orders (last 14 days)`}
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
            <button
              type="button"
              onClick={() => setMetric("revenue")}
              className={`px-3 min-h-[32px] rounded-md text-[11px] font-medium transition-colors ${
                metric === "revenue" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
              }`}
            >
              Revenue
            </button>
            <button
              type="button"
              onClick={() => setMetric("orders")}
              className={`px-3 min-h-[32px] rounded-md text-[11px] font-medium transition-colors ${
                metric === "orders" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
              }`}
            >
              Orders
            </button>
          </div>
        </div>

        <div className="grid grid-cols-14 gap-1 sm:gap-1.5 items-end h-32 pt-2" style={{ gridTemplateColumns: `repeat(${Math.max(1, dailySeries.length)}, minmax(0, 1fr))` }}>
          {dailySeries.map((pt, idx) => {
            const val = metric === "revenue" ? pt.revenue : pt.orders;
            const heightPct = val > 0 ? Math.max(8, Math.round((val / maxValue) * 100)) : 3;
            const showLabel = idx === 0 || idx === dailySeries.length - 1 || idx === Math.floor(dailySeries.length / 2);
            return (
              <div
                key={pt.dateKey}
                className="flex flex-col items-center justify-end h-full min-w-0"
                title={`${pt.label}: ${metric === "revenue" ? formatNaira(pt.revenue) : `${pt.orders} orders`}`}
              >
                <div className="w-full flex-1 flex items-end justify-center">
                  <div
                    style={{ height: `${heightPct}%` }}
                    className={`w-full max-w-[18px] rounded-t transition-all ${
                      val > 0
                        ? metric === "revenue"
                          ? "bg-[#FFB200]"
                          : "bg-slate-800"
                        : "bg-slate-100"
                    }`}
                  />
                </div>
                <span className="text-[9px] text-slate-400 mt-1.5 truncate w-full text-center">
                  {showLabel ? pt.label : "\u00A0"}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Inventory Health Breakdown Bar */}
      <div className="lg:col-span-4 bg-white rounded-lg border border-[#EBEBEB] p-4 sm:p-5 flex flex-col justify-between space-y-4">
        <div className="pb-3 border-b border-slate-100">
          <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-slate-800">
            Inventory Health
          </h3>
          <p className="text-[11px] font-light text-slate-500 mt-0.5">
            {inStockCount + lowStockCount + outOfStockCount} active catalog products
          </p>
        </div>

        <div className="space-y-4">
          <div className="w-full h-3.5 rounded-full overflow-hidden flex bg-slate-100">
            {inPct > 0 && <div style={{ width: `${inPct}%` }} className="bg-emerald-500 h-full" />}
            {lowPct > 0 && <div style={{ width: `${lowPct}%` }} className="bg-amber-400 h-full" />}
            {outPct > 0 && <div style={{ width: `${outPct}%` }} className="bg-red-500 h-full" />}
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-600 font-light">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Healthy Stock
              </span>
              <span className="font-medium text-slate-800 naira-currency">
                {inStockCount} ({inPct}%)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-600 font-light">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> Low Stock
              </span>
              <span className="font-medium text-amber-700 naira-currency">
                {lowStockCount} ({lowPct}%)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-slate-600 font-light">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Out of Stock
              </span>
              <span className="font-medium text-red-600 naira-currency">
                {outOfStockCount} ({outPct}%)
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
