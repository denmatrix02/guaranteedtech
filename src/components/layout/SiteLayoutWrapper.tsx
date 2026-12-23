"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { Navbar } from "./Navbar";
import { Footer } from "./Footer";
import { MobileBottomNav } from "./MobileBottomNav";
import { MessageSquare } from "lucide-react";

export function SiteLayoutWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const isAdmin = pathname.startsWith("/admin");

  if (isAdmin) {
    // Admin portal: completely free of storefront header, storefront footer, and customer floating CTA
    return <main className="flex-1 min-h-screen w-full bg-[#FAFBFD]">{children}</main>;
  }

  const isProductDetail =
    pathname.startsWith("/products/") && !pathname.startsWith("/products/category/");
  const isCheckout = pathname.startsWith("/checkout");
  const hideMobileFab = isProductDetail || isCheckout;

  // Storefront customer layout
  return (
    <div className="flex flex-col min-h-screen pb-16 lg:pb-0">
      <Navbar />
      <main className="flex-1">{children}</main>
      <Footer />
      <MobileBottomNav />

      {/* Persistent Floating WhatsApp CTA Widget for Storefront Only */}
      <a
        href="https://wa.me/2348067150130?text=Hello%20GuaranteedTech%2C%20I%20am%20visiting%20your%20website%20and%20need%20assistance%20with%20a%20product."
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Direct WhatsApp Assistance"
        className={`fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-40 items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-3 rounded-full shadow-lg hover:shadow-xl transition-colors ${
          hideMobileFab ? "hidden lg:flex" : "flex"
        }`}
      >
        <MessageSquare className="w-5 h-5 fill-current" />
        <span className="text-xs font-semibold hidden sm:inline-block">Chat on WhatsApp</span>
      </a>
    </div>
  );
}
