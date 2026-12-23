"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, LayoutGrid, Search, ShoppingBag, User } from "lucide-react";
import { useCart } from "@/context/CartContext";

export function MobileBottomNav() {
  const pathname = usePathname() || "/";
  const { totalItems } = useCart();

  const tabs = [
    {
      label: "Home",
      href: "/",
      icon: Home,
      isActive: pathname === "/",
    },
    {
      label: "Shop",
      href: "/shop",
      icon: LayoutGrid,
      isActive:
        pathname === "/shop" ||
        pathname.startsWith("/shop/") ||
        pathname.startsWith("/products/"),
    },
    {
      label: "Search",
      href: "/search",
      icon: Search,
      isActive: pathname.startsWith("/search"),
    },
    {
      label: "Cart",
      href: "/cart",
      icon: ShoppingBag,
      isActive: pathname.startsWith("/cart") || pathname.startsWith("/checkout"),
      badge: totalItems > 0 ? (totalItems > 99 ? "99+" : String(totalItems)) : null,
    },
    {
      label: "Account",
      href: "/account",
      icon: User,
      isActive:
        pathname.startsWith("/account") ||
        pathname.startsWith("/orders/") ||
        pathname.startsWith("/track-order"),
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-sm border-t border-slate-200 pb-safe lg:hidden"
    >
      <div className="grid grid-cols-5 h-16">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={tab.isActive ? "page" : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[56px] text-[10px] tracking-wide transition-colors ${
                tab.isActive
                  ? "text-slate-900 font-medium"
                  : "text-slate-500 font-light hover:text-slate-800"
              }`}
            >
              {tab.isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-[#FFB200] rounded-b"
                />
              )}
              <span className="relative flex items-center justify-center">
                <Icon
                  className={`w-5 h-5 ${
                    tab.isActive ? "text-[#E6A100] stroke-[2]" : "stroke-[1.6]"
                  }`}
                />
                {tab.badge && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FFB200] text-slate-950 text-[9px] font-semibold flex items-center justify-center leading-none">
                    {tab.badge}
                  </span>
                )}
              </span>
              <span className="leading-none">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
