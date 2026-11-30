import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const { action, productIds, payload } = await request.json();

    if (!Array.isArray(productIds) || productIds.length === 0) {
      return NextResponse.json({ success: false, error: "No products selected" }, { status: 400 });
    }

    if (action === "publish") {
      await prisma.product.updateMany({
        where: { id: { in: productIds } },
        data: { isPublished: true },
      });
      return NextResponse.json({ success: true, message: `Published ${productIds.length} products` });
    }

    if (action === "unpublish") {
      await prisma.product.updateMany({
        where: { id: { in: productIds } },
        data: { isPublished: false },
      });
      return NextResponse.json({ success: true, message: `Unpublished ${productIds.length} products` });
    }

    if (action === "archive") {
      await prisma.product.updateMany({
        where: { id: { in: productIds } },
        data: { isArchived: true, isPublished: false },
      });
      return NextResponse.json({ success: true, message: `Archived ${productIds.length} products` });
    }

    if (action === "delete") {
      // 1. Check which products have associated customer order items (to prevent FK constraint violation)
      const orderItems = await prisma.orderItem.findMany({
        where: { productId: { in: productIds } },
        select: { productId: true },
      });
      const productsWithOrders = Array.from(new Set(orderItems.map((item: { productId: string }) => item.productId)));
      const productsWithoutOrders = productIds.filter((id: string) => !productsWithOrders.includes(id));

      // 2. Products with existing customer orders must be archived to protect financial order history
      if (productsWithOrders.length > 0) {
        await prisma.product.updateMany({
          where: { id: { in: productsWithOrders } },
          data: { isArchived: true, isPublished: false },
        });
      }

      // 3. Products without any order history can be safely removed with all child relations
      if (productsWithoutOrders.length > 0) {
        await prisma.$transaction([
          prisma.productImage.deleteMany({ where: { productId: { in: productsWithoutOrders } } }),
          prisma.productSpecification.deleteMany({ where: { productId: { in: productsWithoutOrders } } }),
          prisma.branchInventory.deleteMany({ where: { productId: { in: productsWithoutOrders } } }),
          prisma.productVariant.deleteMany({ where: { productId: { in: productsWithoutOrders } } }),
          prisma.review.deleteMany({ where: { productId: { in: productsWithoutOrders } } }),
          prisma.wishlistItem.deleteMany({ where: { productId: { in: productsWithoutOrders } } }),
          prisma.relatedProduct.deleteMany({
            where: {
              OR: [
                { productId: { in: productsWithoutOrders } },
                { relatedProductId: { in: productsWithoutOrders } },
              ],
            },
          }),
          prisma.productEnquiry.deleteMany({ where: { productId: { in: productsWithoutOrders } } }),
          prisma.product.deleteMany({ where: { id: { in: productsWithoutOrders } } }),
        ]);
      }

      let message = "";
      if (productsWithOrders.length > 0 && productsWithoutOrders.length > 0) {
        message = `Deleted ${productsWithoutOrders.length} products permanently. ${productsWithOrders.length} product(s) with customer order records were safely archived.`;
      } else if (productsWithOrders.length > 0) {
        message = `${productsWithOrders.length} product(s) have customer order records attached. They have been archived and unlisted from the store instead of breaking order history.`;
      } else {
        message = `Deleted ${productsWithoutOrders.length} products permanently.`;
      }

      return NextResponse.json({ success: true, message });
    }

    if (action === "setCategory" && payload?.categoryId) {
      await prisma.product.updateMany({
        where: { id: { in: productIds } },
        data: { categoryId: payload.categoryId },
      });
      return NextResponse.json({ success: true, message: `Updated category for ${productIds.length} products` });
    }

    if (action === "setDiscount" && payload?.discountPercent !== undefined) {
      const discount = parseInt(payload.discountPercent, 10) || 0;
      await prisma.product.updateMany({
        where: { id: { in: productIds } },
        data: { discountPercent: discount, onSale: discount > 0 },
      });
      return NextResponse.json({ success: true, message: `Updated discount to ${discount}% for ${productIds.length} products` });
    }

    return NextResponse.json({ success: false, error: "Invalid action" }, { status: 400 });
  } catch (err: any) {
    console.error("Bulk action error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
