import React from "react";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import prisma from "@/lib/prisma";
import { formatNaira } from "@/lib/currency";
import { ProductCard } from "@/components/ui/ProductCard";
import { ProductDetailClient } from "./ProductDetailClient";
import {
  ShieldCheck,
  Truck,
  RotateCcw,
  CheckCircle2,
  ChevronRight,
  Sparkles,
  FileText,
} from "lucide-react";

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

export const dynamic = "force-dynamic";

export default async function ProductDetailPage({ params }: ProductPageProps) {
  const { slug } = await params;

  let product = await prisma.product.findUnique({
    where: { slug },
    include: {
      brand: true,
      category: {
        include: { parent: true },
      },
      images: { orderBy: { displayOrder: "asc" } },
      variants: { orderBy: { priceAdjustment: "asc" } },
      specifications: { orderBy: { displayOrder: "asc" } },
      reviews: {
        where: { isApproved: true },
        orderBy: { createdAt: "desc" },
      },
      sourceRelations: {
        include: {
          relatedProduct: {
            include: {
              brand: true,
              category: true,
              images: { orderBy: { displayOrder: "asc" } },
            },
          },
        },
      },
    },
  });

  if (!product) {
    // Attempt fallback match for historical or slightly altered slugs
    const cleanPrefix = slug.replace(/-ssd$/, "").split("-").slice(0, 4).join("-");
    product = await prisma.product.findFirst({
      where: {
        OR: [
          { slug: { startsWith: cleanPrefix } },
          { slug: { contains: cleanPrefix } },
        ],
      },
      include: {
        brand: true,
        category: {
          include: { parent: true },
        },
        images: { orderBy: { displayOrder: "asc" } },
        variants: { orderBy: { priceAdjustment: "asc" } },
        specifications: { orderBy: { displayOrder: "asc" } },
        reviews: {
          where: { isApproved: true },
          orderBy: { createdAt: "desc" },
        },
        sourceRelations: {
          include: {
            relatedProduct: {
              include: {
                brand: true,
                category: true,
                images: { orderBy: { displayOrder: "asc" } },
              },
            },
          },
        },
      },
    });
  }

  if (!product) {
    notFound();
  }

  // Increment view counter in background
  prisma.product
    .update({
      where: { id: product.id },
      data: { viewCount: { increment: 1 } },
    })
    .catch(() => {});

  // Extract related alternative products and accessories
  const alternativeProducts = product.sourceRelations
    .filter((rel: any) => rel.relationType === "ALTERNATIVE")
    .map((rel: any) => rel.relatedProduct);

  const accessoryProducts = product.sourceRelations
    .filter(
      (rel: any) =>
        rel.relationType === "ACCESSORY" ||
        rel.relationType === "FREQUENTLY_BOUGHT_TOGETHER"
    )
    .map((rel: any) => rel.relatedProduct);

  const activeSpecs = (product.specifications || []).filter(
    (spec: any) => spec.specValue && spec.specValue.trim().length > 0
  );

  return (
    <div className="bg-white min-h-screen pt-4 pb-24 lg:py-10 border-t border-slate-100">
      <div className="max-w-[1240px] mx-auto px-3 sm:px-6">
        {/* Breadcrumbs */}
        <nav className="flex items-center gap-1.5 text-xs font-light text-slate-400 mb-4 flex-wrap">
          <Link href="/" className="hover:text-slate-800 transition-colors">Home</Link>
          <ChevronRight className="w-3 h-3 text-slate-300" />
          <Link href="/shop" className="hover:text-slate-800 transition-colors">Shop</Link>
          {product.category?.parent && (
            <>
              <ChevronRight className="w-3 h-3 text-slate-300" />
              <Link
                href={`/shop?category=${product.category.parent.slug}`}
                className="hover:text-slate-800 transition-colors"
              >
                {product.category.parent.name}
              </Link>
            </>
          )}
          <ChevronRight className="w-3 h-3 text-slate-300" />
          <Link
            href={`/shop?category=${product.category.slug}`}
            className="hover:text-slate-800 transition-colors"
          >
            {product.category.name}
          </Link>
          <ChevronRight className="w-3 h-3 text-slate-300" />
          <span className="text-slate-800 font-normal line-clamp-1">{product.name}</span>
        </nav>

        {/* Main Product Interactive Box (Client Component for Gallery, Variants & Add to Cart) */}
        <ProductDetailClient product={product as any} />

        {/* Full Product Description & Technical Overview */}
        {product.fullDescription && (
          <div className="mt-12 bg-white rounded border border-[#EBEBEB] p-6 sm:p-8">
            <div className="flex items-center gap-2 mb-6 pb-4 border-b border-slate-100">
              <FileText className="w-4 h-4 text-[#FFB200]" />
              <h2 className="text-sm sm:text-base font-light uppercase tracking-[0.16em] text-slate-800">
                Product Overview &amp; Full Details
              </h2>
            </div>
            <div className="text-xs sm:text-sm font-extralight text-slate-600 leading-relaxed whitespace-pre-line space-y-4">
              {product.fullDescription}
            </div>
          </div>
        )}

        {/* Technical Specifications Matrix */}
        <div className="mt-8 sm:mt-12 bg-white rounded-lg border border-[#EBEBEB] p-4 sm:p-8">
          <div className="flex items-center gap-2 mb-4 pb-3 border-b border-slate-100">
            <Sparkles className="w-4 h-4 text-[#FFB200]" />
            <h2 className="text-sm sm:text-base font-medium sm:font-light uppercase tracking-[0.14em] text-slate-800">
              Technical Specifications
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-1">
            {activeSpecs.length > 0 ? (
              activeSpecs.map((spec: any) => (
                <div
                  key={spec.id}
                  className="flex flex-col sm:flex-row sm:justify-between sm:items-baseline gap-0.5 sm:gap-4 py-2.5 border-b border-slate-100 text-xs min-w-0"
                >
                  <span className="font-light text-slate-500 flex-shrink-0">{spec.specKey}</span>
                  <span className="font-normal text-slate-800 sm:text-right break-words min-w-0">
                    {spec.specValue}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-xs font-extralight text-slate-400 italic">
                Standard enterprise configuration. Contact our technical team for custom RAM/SSD expansion.
              </p>
            )}
          </div>
        </div>

        {/* Customer Reviews (only when approved reviews exist in DB) */}
        {product.reviews && product.reviews.length > 0 && (
          <div className="mt-8 sm:mt-12 bg-white rounded-lg border border-[#EBEBEB] p-4 sm:p-8">
            <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100">
              <h2 className="text-sm sm:text-base font-medium sm:font-light uppercase tracking-[0.14em] text-slate-800">
                Customer Reviews ({product.reviews.length})
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {product.reviews.map((rev: any) => (
                <div key={rev.id} className="p-3.5 rounded-lg bg-slate-50 border border-slate-100 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-800">{rev.reviewerName}</span>
                    <span className="text-[11px] font-medium text-[#d99700]">
                      {"★".repeat(Math.max(1, Math.min(5, rev.rating || 5)))}
                    </span>
                  </div>
                  {rev.title && <p className="text-xs font-medium text-slate-700">{rev.title}</p>}
                  <p className="text-xs font-light text-slate-600 leading-relaxed">{rev.comment}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Verified Alternative Recommendations */}
        {alternativeProducts.length > 0 && (
          <div className="mt-8 sm:mt-12">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm sm:text-base font-medium sm:font-light uppercase tracking-[0.14em] text-slate-800">
                  Alternative Recommendations
                </h2>
                <p className="text-xs font-extralight text-slate-500 mt-0.5">
                  Comparable enterprise hardware in the same performance tier and price range.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-5">
              {alternativeProducts.map((alt: any) => (
                <ProductCard
                  key={alt.id}
                  product={alt as any}
                  recommendationReason={{
                    badge: `Alternative ${alt.brand?.name || "System"}`,
                    explanation: "Tested equivalent specifications with matching performance and reliability.",
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {/* Frequently Bought Together Accessories */}
        {accessoryProducts.length > 0 && (
          <div className="mt-8 sm:mt-12">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm sm:text-base font-medium sm:font-light uppercase tracking-[0.14em] text-slate-800">
                  Frequently Bought Together
                </h2>
                <p className="text-xs font-extralight text-slate-500 mt-0.5">
                  Essential peripherals, docks, and power solutions tested for this item.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-5">
              {accessoryProducts.map((acc: any) => (
                <ProductCard key={acc.id} product={acc as any} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

