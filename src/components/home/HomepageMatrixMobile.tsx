"use client";

import React, { useState } from "react";
import Link from "next/link";
import { formatNaira } from "@/lib/currency";

interface MatrixProduct {
  name: string;
  price: number;
  image: string;
  slug: string;
}

interface MatrixColumn {
  title: string;
  items: MatrixProduct[];
}

export function HomepageMatrixMobile({ columns }: { columns: MatrixColumn[] }) {
  const [activeIdx, setActiveIdx] = useState(0);
  const current = columns[activeIdx] || columns[0];

  if (!current) return null;

  return (
    <div className="lg:hidden space-y-4">
      <div className="overflow-x-auto no-scrollbar -mx-3 px-3">
        <div className="flex items-center gap-2 w-max pb-0.5">
          {columns.map((col, idx) => {
            const isActive = idx === activeIdx;
            return (
              <button
                key={col.title}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`min-h-[38px] px-3.5 rounded-full text-[11px] uppercase tracking-wider whitespace-nowrap border transition-colors ${
                  isActive
                    ? "bg-slate-900 text-white border-slate-900 font-medium"
                    : "bg-white text-slate-600 border-slate-200 font-light"
                }`}
              >
                {col.title}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2">
        {current.items.map((prod, idx) => (
          <Link
            key={`${current.title}-${prod.slug}-${idx}`}
            href={`/products/${prod.slug}`}
            className="flex items-center gap-3 p-2.5 bg-white border border-[#EBEBEB] rounded-lg hover:border-[#FFB200] transition-colors"
          >
            <div className="w-16 h-16 bg-white border border-slate-100 rounded p-1.5 flex items-center justify-center flex-shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={prod.image}
                alt={prod.name}
                loading="lazy"
                className="max-h-14 max-w-full object-contain"
              />
            </div>
            <div className="flex-1 min-w-0">
              <span className="text-xs font-normal text-slate-800 line-clamp-2 leading-snug block">
                {prod.name}
              </span>
              <span className="text-sm font-medium text-[#d99700] mt-0.5 block naira-currency">
                {formatNaira(prod.price)}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
