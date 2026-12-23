"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";

interface PromoCountdownBannerProps {
  title?: string;
  imageUrl?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  targetDateIso?: string; // Africa/Lagos (WAT, UTC+1) target ISO string
  isActive?: boolean;
}

// Target: December 15, 2026, 23:59:59 Africa/Lagos (UTC+1)
const DEFAULT_DEADLINE_LAGOS = "2026-12-15T23:59:59+01:00";

export function PromoCountdownBanner({
  title = "10% DISCOUNT ON HP ELITEBOOK 840 G3",
  imageUrl = "/images/ui/promo_laptop.jpg",
  ctaLabel = "SHOP ELITEBOOK COLLECTION",
  ctaUrl = "/shop?category=laptops",
  targetDateIso = DEFAULT_DEADLINE_LAGOS,
  isActive = true,
}: PromoCountdownBannerProps) {
  // Compute initial remaining time
  const calculateRemaining = () => {
    const targetMs = new Date(targetDateIso || DEFAULT_DEADLINE_LAGOS).getTime();
    const nowMs = Date.now();
    const diff = targetMs - nowMs;

    if (diff <= 0) {
      return { days: 0, hours: 0, minutes: 0, seconds: 0, isExpired: true };
    }

    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
    const minutes = Math.floor((diff / (1000 * 60)) % 60);
    const seconds = Math.floor((diff / 1000) % 60);

    return {
      days: Math.max(0, days),
      hours: Math.max(0, hours),
      minutes: Math.max(0, minutes),
      seconds: Math.max(0, seconds),
      isExpired: false,
    };
  };

  const [timeLeft, setTimeLeft] = useState({
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
    isExpired: false,
  });
  const [hasMounted, setHasMounted] = useState(false);

  useEffect(() => {
    setHasMounted(true);
    // Recalculate immediately upon mount
    setTimeLeft(calculateRemaining());

    // Update countdown every second
    const interval = setInterval(() => {
      const remaining = calculateRemaining();
      setTimeLeft(remaining);
      if (remaining.isExpired) {
        clearInterval(interval);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [targetDateIso]);

  // If campaign is manually set inactive or has expired, stop presenting active promotion
  if (!isActive || (hasMounted && timeLeft.isExpired)) {
    return null;
  }

  return (
    <section className="py-10 sm:py-16 bg-[#F8F9FA] border-y border-slate-100 overflow-hidden">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left Laptop Visual */}
          <div className="lg:col-span-6 flex justify-center items-center">
            <div className="w-full max-w-md">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageUrl}
                alt={title}
                className="w-full h-auto max-h-[360px] object-contain hover:scale-105 transition-transform duration-300 drop-shadow-sm"
              />
            </div>
          </div>

          {/* Right Campaign Headline, Countdown & Button */}
          <div className="lg:col-span-6 space-y-6 text-center lg:text-left">
            <h2 className="text-xl sm:text-2xl lg:text-4xl font-normal text-slate-800 tracking-tight leading-snug sm:leading-tight uppercase break-words">
              {title}
            </h2>

            {/* Responsive Countdown Timer (Africa/Lagos Timezone: Dec 15, 2026) */}
            <div className="flex items-center justify-center lg:justify-start gap-2.5 sm:gap-4 select-none">
              <div className="flex flex-col items-center min-w-[48px]">
                <span className="text-xl sm:text-2xl lg:text-3xl font-light text-slate-800 font-mono">
                  {String(timeLeft.days).padStart(2, "0")}
                </span>
                <span className="text-[9px] sm:text-[10px] uppercase font-extralight text-slate-400 mt-0.5 tracking-widest">
                  Days
                </span>
              </div>
              <span className="text-lg sm:text-xl font-extralight text-slate-300 -mt-2.5 sm:-mt-3">:</span>
              <div className="flex flex-col items-center min-w-[48px]">
                <span className="text-xl sm:text-2xl lg:text-3xl font-light text-slate-800 font-mono">
                  {String(timeLeft.hours).padStart(2, "0")}
                </span>
                <span className="text-[9px] sm:text-[10px] uppercase font-extralight text-slate-400 mt-0.5 tracking-widest">
                  Hours
                </span>
              </div>
              <span className="text-lg sm:text-xl font-extralight text-slate-300 -mt-2.5 sm:-mt-3">:</span>
              <div className="flex flex-col items-center min-w-[48px]">
                <span className="text-xl sm:text-2xl lg:text-3xl font-light text-slate-800 font-mono">
                  {String(timeLeft.minutes).padStart(2, "0")}
                </span>
                <span className="text-[9px] sm:text-[10px] uppercase font-extralight text-slate-400 mt-0.5 tracking-widest">
                  Mins
                </span>
              </div>
              <span className="text-lg sm:text-xl font-extralight text-slate-300 -mt-2.5 sm:-mt-3">:</span>
              <div className="flex flex-col items-center min-w-[48px]">
                <span className="text-xl sm:text-2xl lg:text-3xl font-light text-slate-800 font-mono">
                  {String(timeLeft.seconds).padStart(2, "0")}
                </span>
                <span className="text-[9px] sm:text-[10px] uppercase font-extralight text-slate-400 mt-0.5 tracking-widest">
                  Secs
                </span>
              </div>
            </div>

            <div>
              <Link
                href={ctaUrl}
                prefetch={true}
                className="inline-flex items-center justify-center min-h-[44px] bg-[#FFB200] hover:bg-[#E6A100] text-slate-950 font-medium text-xs uppercase tracking-[0.14em] px-7 sm:px-8 rounded-full shadow-sm transition-colors cursor-pointer"
              >
                {ctaLabel}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
