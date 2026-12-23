"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Boxes,
  Menu,
  X,
  CreditCard,
  PlusCircle,
  Layers,
  Award,
  Sparkles,
  SlidersHorizontal,
  FileText,
  Share2,
  Briefcase,
  MessageSquare,
  Star,
  TrendingUp,
  Truck,
  BookOpen,
  Settings,
  LogOut,
  ExternalLink,
} from "lucide-react";

interface AdminMobileNavProps {
  operator: { name?: string; email?: string; role?: string } | null;
  onLogout: () => void;
}

export function AdminMobileNav({ operator, onLogout }: AdminMobileNavProps) {
  const pathname = usePathname() || "/admin";
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [moreOpen]);

  const primaryTabs = [
    {
      label: "Overview",
      href: "/admin",
      icon: LayoutDashboard,
      isActive: pathname === "/admin",
    },
    {
      label: "Orders",
      href: "/admin/orders",
      icon: ShoppingCart,
      isActive: pathname === "/admin/orders" || pathname.startsWith("/admin/orders/"),
    },
    {
      label: "Products",
      href: "/admin/products",
      icon: Package,
      isActive: pathname === "/admin/products" || pathname.startsWith("/admin/products/"),
    },
    {
      label: "Inventory",
      href: "/admin/inventory",
      icon: Boxes,
      isActive: pathname === "/admin/inventory" || pathname.startsWith("/admin/inventory/"),
    },
  ];

  const isMoreActive =
    moreOpen || !primaryTabs.some((t) => t.isActive);

  const moreGroups = [
    {
      title: "Finance & Operations",
      items: [
        { name: "Finance & Paystack", href: "/admin/finance", icon: CreditCard },
        { name: "Corporate RFQ", href: "/admin/rfq", icon: Briefcase },
        { name: "Customer Enquiries", href: "/admin/enquiries", icon: MessageSquare },
        { name: "Logistics", href: "/admin/logistics", icon: Truck },
        { name: "Search Demand", href: "/admin/search-demand", icon: TrendingUp },
      ],
    },
    {
      title: "Catalog & Promotions",
      items: [
        { name: "Add New Product", href: "/admin/products/new", icon: PlusCircle },
        { name: "Categories", href: "/admin/categories", icon: Layers },
        { name: "Brands", href: "/admin/brands", icon: Award },
        { name: "Promotions & Offers", href: "/admin/promotions", icon: Sparkles },
        { name: "Homepage Collections", href: "/admin/collections", icon: Boxes },
        { name: "Product Reviews", href: "/admin/reviews", icon: Star },
      ],
    },
    {
      title: "Content & Settings",
      items: [
        { name: "Homepage CMS", href: "/admin/cms", icon: SlidersHorizontal },
        { name: "Website Pages", href: "/admin/pages", icon: FileText },
        { name: "Navigation Menus", href: "/admin/menus", icon: Menu },
        { name: "Social Feed", href: "/admin/posts", icon: Share2 },
        { name: "Hardware Blog", href: "/admin/blog", icon: BookOpen },
        { name: "Business Settings", href: "/admin/settings", icon: Settings },
      ],
    },
  ];

  return (
    <>
      <nav
        aria-label="Admin mobile navigation"
        className="fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 pb-safe lg:hidden"
      >
        <div className="grid grid-cols-5 h-16">
          {primaryTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={tab.isActive ? "page" : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[56px] text-[10px] tracking-wide transition-colors ${
                  tab.isActive ? "text-slate-900 font-medium" : "text-slate-500 font-light"
                }`}
              >
                {tab.isActive && (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-[#FFB200] rounded-b" />
                )}
                <Icon
                  className={`w-5 h-5 ${
                    tab.isActive ? "text-[#E6A100] stroke-[2]" : "stroke-[1.6]"
                  }`}
                />
                <span className="leading-none">{tab.label}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-label="Open more admin sections"
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[56px] text-[10px] tracking-wide transition-colors ${
              isMoreActive ? "text-slate-900 font-medium" : "text-slate-500 font-light"
            }`}
          >
            {isMoreActive && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-[#FFB200] rounded-b" />
            )}
            <Menu
              className={`w-5 h-5 ${isMoreActive ? "text-[#E6A100] stroke-[2]" : "stroke-[1.6]"}`}
            />
            <span className="leading-none">More</span>
          </button>
        </div>
      </nav>

      {/* "More" Bottom Sheet */}
      {moreOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm"
            onClick={() => setMoreOpen(false)}
            aria-hidden="true"
          />

          <div
            role="dialog"
            aria-modal="true"
            aria-label="More Admin Tools"
            className="relative z-10 w-full max-h-[88vh] bg-white rounded-t-2xl shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-4 pt-3 pb-3 border-b border-slate-100 flex-shrink-0">
              <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mb-3" />
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {operator?.name || "Executive Admin"}
                  </p>
                  <p className="text-[11px] font-light text-slate-500 truncate">
                    {operator?.email || "support@guaranteedtech.org"}
                    {operator?.role ? ` • ${operator.role}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label="Close menu"
                  className="w-10 h-10 flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 flex-shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
              {moreGroups.map((group) => (
                <div key={group.title} className="space-y-2">
                  <h3 className="text-[10px] font-medium uppercase tracking-[0.18em] text-slate-400 px-1">
                    {group.title}
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setMoreOpen(false)}
                          className={`flex items-center gap-2 min-h-[44px] px-3 rounded-lg border text-xs transition-colors ${
                            active
                              ? "bg-amber-50 border-[#FFB200] text-slate-900 font-medium"
                              : "bg-slate-50/70 border-slate-200/80 text-slate-700 font-light"
                          }`}
                        >
                          <Icon
                            className={`w-4 h-4 flex-shrink-0 ${
                              active ? "text-[#E6A100]" : "text-slate-400"
                            }`}
                          />
                          <span className="truncate">{item.name}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="px-4 py-3 pb-safe border-t border-slate-200 bg-white flex items-center gap-2.5 flex-shrink-0">
              <Link
                href="/"
                target="_blank"
                className="flex-1 min-h-[44px] rounded-lg border border-slate-200 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Storefront
              </Link>
              <button
                type="button"
                onClick={onLogout}
                className="flex-1 min-h-[44px] rounded-lg border border-red-200 bg-red-50 text-red-700 text-xs font-medium flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
