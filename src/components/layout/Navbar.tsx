"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Search,
  ShoppingCart,
  Heart,
  User,
  Menu,
  X,
} from "lucide-react";
import { useCart } from "@/context/CartContext";
import { CartDrawer } from "@/components/cart/CartDrawer";

export function Navbar() {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isScrolled, setIsScrolled] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const { totalItems, setIsCartOpen } = useCart();

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Auto-close mobile drawer & search bar on route changes
  useEffect(() => {
    setIsMobileMenuOpen(false);
    setIsSearchOpen(false);
  }, [pathname]);

  // Lock body scroll while mobile drawer is open
  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isMobileMenuOpen]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
      setIsSearchOpen(false);
      setIsMobileMenuOpen(false);
    }
  };

  const navLinks = [
    { name: "HOME", href: "/" },
    { name: "SHOP", href: "/shop" },
    { name: "SERVICES", href: "/enquiries" },
    { name: "SMART FINDER", href: "/smart-finder" },
    { name: "CONTACT", href: "/contact" },
  ];

  const secondaryMobileLinks = [
    { name: "About Us", href: "/about" },
    { name: "Corporate Procurement", href: "/procurement" },
    { name: "Support & Enquiries", href: "/enquiries" },
    { name: "Contact Showrooms", href: "/contact" },
    { name: "Track Your Order", href: "/track-order" },
    { name: "Saved Wishlist", href: "/wishlist" },
    { name: "Return & Refund Policy", href: "/returns" },
    { name: "Warranty Policy", href: "/warranty" },
    { name: "Terms of Service", href: "/terms" },
    { name: "Privacy Policy", href: "/privacy" },
  ];

  return (
    <>
      {/* 1. TOP UTILITY BAR */}
      <div className="bg-white border-b border-slate-100 text-[11px] font-extralight text-slate-500 tracking-wide">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 md:grid-cols-3 items-center py-2">
            {/* Col 1: Need Help */}
            <div className="font-light text-slate-500 text-left md:pr-6 md:border-r md:border-slate-100 hidden md:block">
              Need help? Call us{" "}
              <a
                href="https://wa.me/2348067150130"
                target="_blank"
                rel="noopener noreferrer"
                className="text-slate-700 font-light hover:text-amber-600 transition-colors"
              >
                +234 806715 0130
              </a>
            </div>

            {/* Col 2: Fulfillment Banner */}
            <div className="text-center font-light text-slate-600 md:px-6 md:border-r md:border-slate-100 truncate">
              Nationwide GIG Logistics &bull; Pay on Collection or Paystack
            </div>

            {/* Col 3: Delivery Promise */}
            <div className="text-right font-extralight text-slate-500 md:pl-6 hidden md:block">
              Certified Hardware &bull; Tiered Warranty Protection
            </div>
          </div>
        </div>
      </div>

      {/* 2. MAIN HEADER */}
      <header
        className={`sticky top-0 z-40 bg-white transition-all duration-200 ${
          isScrolled ? "shadow-sm border-b border-slate-200" : "border-b border-slate-100"
        }`}
      >
        <div className="max-w-[1240px] mx-auto px-3 sm:px-6">
          <div className="relative flex items-center justify-between h-14 lg:h-20">
            {/* Logo */}
            <Link href="/" className="flex items-center flex-shrink-0 min-h-[44px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/ui/guaranteed_brand_logo.png"
                alt="GuaranteedTech"
                className="h-7 lg:h-9 w-auto object-contain"
              />
            </Link>

            {/* Desktop Navigation Links */}
            <nav className="hidden lg:flex items-center gap-8 text-[12px] font-light tracking-[0.16em] absolute left-1/2 -translate-x-1/2">
              {navLinks.map((link) => {
                const isActive = pathname === link.href;
                return (
                  <Link
                    key={link.name}
                    href={link.href}
                    prefetch={true}
                    className={`transition-colors py-1 ${
                      isActive
                        ? "text-[#FFB200] font-normal"
                        : "text-slate-800 hover:text-[#FFB200]"
                    }`}
                  >
                    {link.name}
                  </Link>
                );
              })}
            </nav>

            {/* Right Action Icons with 44px touch targets */}
            <div className="flex items-center gap-0.5 sm:gap-2 text-slate-700 flex-shrink-0">
              <button
                type="button"
                onClick={() => setIsSearchOpen(!isSearchOpen)}
                aria-label="Search Catalog"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-slate-50 hover:text-amber-600 transition-colors cursor-pointer"
              >
                <Search className="w-[18px] h-[18px] stroke-[1.6]" />
              </button>

              <Link
                href="/account"
                prefetch={true}
                aria-label="Account"
                className="hidden sm:flex min-w-[44px] min-h-[44px] items-center justify-center rounded-full hover:bg-slate-50 hover:text-amber-600 transition-colors"
              >
                <User className="w-[18px] h-[18px] stroke-[1.6]" />
              </Link>

              <Link
                href="/wishlist"
                prefetch={true}
                aria-label="Wishlist"
                className="hidden md:flex min-w-[44px] min-h-[44px] items-center justify-center rounded-full hover:bg-slate-50 hover:text-amber-600 transition-colors"
              >
                <Heart className="w-[18px] h-[18px] stroke-[1.6]" />
              </Link>

              <button
                type="button"
                onClick={() => setIsCartOpen(true)}
                aria-label="Open Cart"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-slate-50 hover:text-amber-600 transition-colors relative cursor-pointer"
              >
                <ShoppingCart className="w-[18px] h-[18px] stroke-[1.6]" />
                {totalItems > 0 && (
                  <span className="absolute top-1.5 right-1 bg-[#FFB200] text-slate-950 font-semibold text-[9px] min-w-[16px] h-4 px-1 rounded-full flex items-center justify-center leading-none">
                    {totalItems > 99 ? "99+" : totalItems}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                aria-label={isMobileMenuOpen ? "Close Menu" : "Open Menu"}
                className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-700 hover:bg-slate-50 hover:text-slate-900"
              >
                {isMobileMenuOpen ? <X className="w-5 h-5 stroke-[1.6]" /> : <Menu className="w-5 h-5 stroke-[1.6]" />}
              </button>
            </div>
          </div>

          {/* Expandable Search Input */}
          {isSearchOpen && (
            <div className="py-3 px-1 border-t border-slate-100 bg-slate-50/70">
              <form onSubmit={handleSearchSubmit} className="relative max-w-xl mx-auto">
                <input
                  type="search"
                  placeholder="Search HP EliteBook, ThinkPad, MacBook, Printer..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  autoFocus
                  className="w-full bg-white border border-slate-300 rounded-full pl-10 pr-24 py-2.5 text-base sm:text-sm font-light text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-sm"
                />
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 stroke-[1.5]" />
                <button
                  type="submit"
                  className="absolute right-1.5 top-1.5 bottom-1.5 px-4 bg-[#FFB200] hover:bg-[#FFA500] text-slate-950 font-medium tracking-wide text-xs rounded-full transition-colors"
                >
                  Search
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Mobile Secondary Menu Drawer with Backdrop */}
        {isMobileMenuOpen && (
          <>
            <div
              className="fixed inset-0 top-14 bg-slate-950/40 z-30 lg:hidden"
              onClick={() => setIsMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-40 lg:hidden border-t border-slate-200 bg-white px-4 pt-3 pb-8 max-h-[calc(100vh-3.5rem)] overflow-y-auto shadow-lg">
              <div className="space-y-1">
                <p className="px-3 pt-1 pb-1 text-[10px] font-medium uppercase tracking-[0.2em] text-slate-400">
                  Browse
                </p>
                {navLinks.map((link) => {
                  const isActive = pathname === link.href;
                  return (
                    <Link
                      key={link.name}
                      href={link.href}
                      prefetch={true}
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={`flex items-center px-3 min-h-[44px] rounded text-xs tracking-[0.14em] ${
                        isActive
                          ? "bg-amber-50 text-amber-800 font-medium"
                          : "text-slate-700 font-light hover:bg-slate-50"
                      }`}
                    >
                      {link.name}
                    </Link>
                  );
                })}
              </div>

              <div className="mt-4 pt-4 border-t border-slate-100 space-y-1">
                <p className="px-3 pb-1 text-[10px] font-medium uppercase tracking-[0.2em] text-slate-400">
                  Help &amp; Policies
                </p>
                {secondaryMobileLinks.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="flex items-center px-3 min-h-[42px] rounded text-xs font-light text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  >
                    {link.name}
                  </Link>
                ))}
              </div>

              <div className="mt-4 pt-4 border-t border-slate-100">
                <a
                  href="https://wa.me/2348067150130"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 w-full min-h-[44px] rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium tracking-wider uppercase"
                >
                  WhatsApp Support: +234 806 715 0130
                </a>
              </div>
            </div>
          </>
        )}
      </header>

      {/* Cart Drawer Component */}
      <CartDrawer />
    </>
  );
}
