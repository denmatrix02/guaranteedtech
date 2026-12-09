import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import prisma from "@/lib/prisma";
import { verifyOrderAccessToken } from "@/lib/orderToken";
import { getAdminSession } from "@/lib/adminAuth";

/**
 * Allows revoking a previously consented reusable card authorization (withdraw consent).
 * Protected by matching order access token or admin session.
 */
export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = (searchParams.get("id") || "").trim();
    const orderNumber = (searchParams.get("orderNumber") || "").trim();
    const token = (searchParams.get("token") || "").trim();

    if (!id) {
      return NextResponse.json({ success: false, error: "Authorization ID is required." }, { status: 400 });
    }

    const authRecord = await prisma.paymentAuthorization.findUnique({ where: { id } });
    if (!authRecord) {
      return NextResponse.json({ success: false, error: "Saved authorization not found." }, { status: 404 });
    }

    const admin = await getAdminSession();
    let allowed = Boolean(admin);

    if (!allowed && orderNumber) {
      const order = await prisma.order.findUnique({ where: { orderNumber } });
      const cookieStore = await cookies();
      const cookieToken = cookieStore.get(`gt_order_${orderNumber}`)?.value;
      if (
        order &&
        order.customerEmail.toLowerCase() === authRecord.customerEmail.toLowerCase() &&
        (verifyOrderAccessToken(token, order.accessTokenHash) ||
          verifyOrderAccessToken(cookieToken, order.accessTokenHash))
      ) {
        allowed = true;
      }
    }

    if (!allowed) {
      return NextResponse.json({ success: false, error: "Unauthorized revocation attempt." }, { status: 403 });
    }

    await prisma.paymentAuthorization.update({
      where: { id },
      data: { revokedAt: new Date(), reusable: false },
    });

    return NextResponse.json({ success: true, message: "Saved payment authorization consent withdrawn." });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
