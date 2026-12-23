import React from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import prisma from "@/lib/prisma";
import { formatNaira } from "@/lib/currency";
import { formatKoboAsNaira } from "@/lib/money";
import { verifyOrderAccessToken, maskAddress, maskEmail, maskPhone } from "@/lib/orderToken";
import { getAdminSession } from "@/lib/adminAuth";
import { PayNowRetryButton } from "@/components/orders/PayNowRetryButton";
import {
  CheckCircle2,
  Truck,
  MessageSquare,
  ShieldCheck,
  Clock,
  AlertTriangle,
  RotateCcw,
} from "lucide-react";

interface OrderPageProps {
  params: Promise<{ orderNumber: string }>;
  searchParams: Promise<{ token?: string }>;
}

export const dynamic = "force-dynamic";

export default async function OrderConfirmationPage({ params, searchParams }: OrderPageProps) {
  const { orderNumber } = await params;
  const query = await searchParams;

  const order = await prisma.order.findUnique({
    where: { orderNumber },
    include: {
      items: true,
      shipment: true,
      payments: { orderBy: { createdAt: "desc" } },
      refunds: { orderBy: { createdAt: "desc" } },
    },
  });

  if (!order) {
    notFound();
  }

  // IDOR protection: expose full customer PII only with valid order access token cookie/param or admin session
  const cookieStore = await cookies();
  const cookieToken = cookieStore.get(`gt_order_${order.orderNumber}`)?.value;
  const adminSession = await getAdminSession();
  const hasFullAccess =
    Boolean(adminSession) ||
    verifyOrderAccessToken(query.token, order.accessTokenHash) ||
    verifyOrderAccessToken(cookieToken, order.accessTokenHash) ||
    !order.accessTokenHash; // legacy orders created prior to token rollout

  const latestPayment = order.payments?.[0] || null;
  const isPaid = order.paymentStatus === "SUCCESSFUL" || order.paymentStatus === "PAID";
  const isCodPickup = order.paymentMethod === "CASH_ON_DELIVERY";
  const needsPaystackPayment = order.paymentMethod === "PAYSTACK" && !isPaid;

  const displayName = hasFullAccess ? order.customerName : order.customerName.split(" ")[0];
  const displayPhone = hasFullAccess ? order.customerPhone : maskPhone(order.customerPhone);
  const displayEmail = hasFullAccess ? order.customerEmail : maskEmail(order.customerEmail);
  const displayAddress = hasFullAccess ? order.deliveryAddress : maskAddress(order.deliveryAddress);

  const whatsappMessage = encodeURIComponent(
    `Hello GuaranteedTech, I am checking on order ${order.orderNumber} (${formatNaira(order.totalAmount)}).`
  );
  const whatsappUrl = `https://wa.me/2348067150130?text=${whatsappMessage}`;

  return (
    <div className="bg-white min-h-screen py-10 sm:py-16 border-t border-slate-100">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 space-y-8">
        {/* Status Banner */}
        <div className="bg-white rounded border border-[#EBEBEB] p-8 text-center space-y-4">
          <div
            className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto border ${
              isPaid || isCodPickup
                ? "bg-emerald-50 text-emerald-600 border-emerald-100"
                : "bg-amber-50 text-amber-600 border-amber-200"
            }`}
          >
            {isPaid || isCodPickup ? (
              <CheckCircle2 className="w-8 h-8 stroke-[1.5]" />
            ) : (
              <Clock className="w-8 h-8 stroke-[1.5]" />
            )}
          </div>
          <div>
            <span className="text-xs font-light text-[#FFB200] uppercase tracking-[0.16em]">
              {isPaid
                ? "Payment Verified & Confirmed"
                : isCodPickup
                ? "Order Confirmed • Pay on Collection"
                : "Awaiting Online Payment Verification"}
            </span>
            <h1 className="text-2xl sm:text-3xl font-light text-slate-800 tracking-wide uppercase mt-1">
              {isPaid || isCodPickup
                ? `Thank you, ${order.customerName.split(" ")[0]}!`
                : `Complete Order ${order.orderNumber}`}
            </h1>
            <p className="text-xs sm:text-sm font-extralight text-slate-400 mt-2 max-w-md mx-auto">
              Order reference{" "}
              <strong className="text-slate-800 font-mono font-normal">{order.orderNumber}</strong> &bull; Status:{" "}
              <span className="text-slate-700 font-normal">{order.status.replace(/_/g, " ")}</span>
            </p>
          </div>

          {!hasFullAccess && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded text-[11px] font-light text-slate-500">
              Customer contact and street address details are masked for privacy protection on public lookup.
            </div>
          )}

          {order.needsIntervention && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900 flex items-center justify-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 flex-shrink-0" />
              <span>
                Your payment succeeded and is protected. Our inventory team is reviewing stock allocation and will reach
                out shortly.
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-light text-xs uppercase tracking-wider rounded inline-flex items-center gap-2 shadow-xs transition-colors"
            >
              <MessageSquare className="w-3.5 h-3.5" /> Contact Support on WhatsApp
            </a>

            <Link
              href="/shop"
              className="px-5 py-2.5 bg-slate-50 hover:bg-slate-100 text-slate-700 font-light text-xs uppercase tracking-wider rounded inline-flex items-center gap-2 transition-colors border border-slate-200"
            >
              Continue Shopping
            </Link>
          </div>
        </div>

        {/* GIG Logistics Tracking Card */}
        {order.shipment && (
          <div className="bg-white rounded border border-blue-100 p-6 sm:p-8 space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-4 border-b border-slate-100 gap-2">
              <div className="flex items-center gap-2.5">
                <Truck className="w-5 h-5 text-blue-600 stroke-[1.5]" />
                <div>
                  <h3 className="font-normal text-xs uppercase tracking-wider text-slate-800">
                    GIG Logistics Shipment Manifest
                  </h3>
                  <span className="text-[11px] font-extralight text-blue-700">
                    Carrier: {order.shipment.carrier}
                  </span>
                </div>
              </div>

              <div className="text-right">
                <span className="text-[10px] font-extralight text-slate-400 block">Waybill / Tracking No.</span>
                <span className="font-mono font-normal text-xs text-slate-800">
                  {order.shipment.trackingNumber || "Pending Booking"}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pt-1">
              <div>
                <span className="text-slate-400 font-extralight block mb-0.5">Shipment Status:</span>
                <span className="inline-block px-2 py-0.5 rounded bg-blue-50 text-blue-900 font-light text-[10px] border border-blue-200">
                  {order.shipment.status}
                </span>
              </div>

              <div className="sm:col-span-2">
                <span className="text-slate-400 font-extralight block mb-0.5">Status Description:</span>
                <span className="font-light text-slate-700">
                  {order.shipment.statusDescription || "Awaiting dispatch from Aba showroom central hub"}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Payment & Delivery Terms Card */}
        {isCodPickup ? (
          <div className="bg-emerald-50/60 rounded border border-emerald-200 p-6 sm:p-8 space-y-3.5">
            <div className="flex items-center gap-2 text-emerald-900">
              <Truck className="w-4 h-4 text-emerald-700 stroke-[1.5]" />
              <h3 className="font-normal text-xs uppercase tracking-wider">
                GIG Pickup Centre &bull; Payment on Collection
              </h3>
            </div>
            <p className="text-xs font-extralight text-emerald-950 leading-relaxed">
              Your order has been booked for <strong className="font-normal text-emerald-900">Payment on Collection</strong>{" "}
              at the designated GIG Logistics Station. Zero upfront product payment was charged. You will pay{" "}
              <strong className="font-normal text-slate-900">{formatNaira(order.totalAmount)}</strong> at the station
              after inspecting your hardware.
            </p>
          </div>
        ) : isPaid ? (
          <div className="bg-emerald-50/60 rounded border border-emerald-200 p-6 sm:p-8 space-y-3">
            <div className="flex items-center gap-2 text-emerald-900">
              <ShieldCheck className="w-4 h-4 text-emerald-700 stroke-[1.5]" />
              <h3 className="font-normal text-xs uppercase tracking-wider">
                Paystack Upfront Payment Verified
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-emerald-950">
              <div>
                <span className="text-[11px] font-extralight text-emerald-800 block">Transaction Reference</span>
                <span className="font-mono font-normal break-all">{latestPayment?.reference || "Verified"}</span>
              </div>
              <div>
                <span className="text-[11px] font-extralight text-emerald-800 block">Payment Channel</span>
                <span className="uppercase font-normal">{latestPayment?.channel || "Paystack"}</span>
              </div>
              <div>
                <span className="text-[11px] font-extralight text-emerald-800 block">Verified Amount</span>
                <span className="font-normal">{formatNaira(order.totalAmount)}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-amber-50/70 rounded border border-amber-200 p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-2 text-amber-900">
              <ShieldCheck className="w-4 h-4 text-amber-700 stroke-[1.5]" />
              <h3 className="font-normal text-xs uppercase tracking-wider">
                Upfront Paystack Payment Pending ({order.paymentStatus})
              </h3>
            </div>
            <p className="text-xs font-extralight text-amber-950 leading-relaxed">
              Your order requires verified upfront Paystack payment of{" "}
              <strong className="font-normal text-slate-900">{formatNaira(order.totalAmount)}</strong> before dispatch
              can begin.
            </p>
            {needsPaystackPayment && hasFullAccess && (
              <PayNowRetryButton
                orderNumber={order.orderNumber}
                token={query.token}
                amountFormatted={formatNaira(order.totalAmount)}
              />
            )}
          </div>
        )}

        {/* Refunds Status History (when applicable) */}
        {order.refunds && order.refunds.length > 0 && (
          <div className="bg-white rounded border border-[#EBEBEB] p-6 space-y-3">
            <h3 className="font-normal text-xs uppercase tracking-[0.16em] text-slate-800 flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-[#FFB200]" /> Refund Status Updates
            </h3>
            <div className="divide-y divide-slate-100 text-xs">
              {order.refunds.map((rf: any) => (
                <div key={rf.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-slate-800 block break-all">{rf.refundReference}</span>
                    <span className="text-[11px] font-extralight text-slate-500">{rf.reason}</span>
                  </div>
                  <div className="text-right">
                    <span className="font-normal text-slate-800 block">{formatKoboAsNaira(rf.amountKobo)}</span>
                    <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px]">
                      {rf.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Itemized Receipt */}
        <div className="bg-white rounded border border-[#EBEBEB] p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 gap-2">
              <h3 className="font-normal text-xs uppercase tracking-[0.16em] text-slate-800">Itemized Order Receipt</h3>
              <span className="text-[11px] font-mono font-extralight text-slate-400 shrink-0">
                Placed {new Date(order.createdAt).toLocaleDateString("en-NG")}
              </span>
            </div>

          <div className="divide-y divide-slate-100">
            {order.items.map((item: any) => (
              <div key={item.id} className="py-2.5 flex justify-between items-center text-xs">
                <div>
                  <h4 className="font-light text-slate-800">{item.productName}</h4>
                  {item.variantName && <span className="text-[10px] font-light text-amber-700">{item.variantName}</span>}
                  <span className="text-slate-400 font-extralight block mt-0.5">
                    Qty: {item.quantity} × {formatNaira(item.unitPrice)}
                  </span>
                </div>
                <span className="font-normal text-slate-800 text-xs sm:text-sm">{formatNaira(item.totalPrice)}</span>
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600">
              <span className="font-light">Subtotal:</span>
              <span className="font-normal text-slate-800">{formatNaira(order.subtotal)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span className="font-light">GIG Delivery Fee:</span>
              <span className="font-normal text-slate-800">{formatNaira(order.deliveryFee)}</span>
            </div>
            <div className="pt-2 border-t border-slate-100 flex justify-between text-sm">
              <span className="font-light text-slate-800">Total Amount:</span>
              <span className="font-normal text-lg text-[#FFB200]">{formatNaira(order.totalAmount)}</span>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-slate-400 font-extralight block mb-1">Customer Delivery Address:</span>
              <p className="font-light text-slate-700 leading-relaxed">
                {displayName}
                <br />
                {displayAddress}
                <br />
                {order.deliveryCity}, {order.deliveryState} State
                <br />
                Phone: {displayPhone}
                <br />
                <span className="break-all">Email: {displayEmail}</span>
              </p>
            </div>
            <div>
              <span className="text-slate-400 font-extralight block mb-1">Payment Method &amp; Status:</span>
              <p className="font-light text-slate-700 leading-relaxed">
                Method:{" "}
                <strong>
                  {order.paymentMethod === "CASH_ON_DELIVERY"
                    ? "Payment on Collection (GIG Station)"
                    : order.paymentMethod}
                </strong>
                <br />
                Status: <span className="text-[#FFB200] font-normal">{order.paymentStatus}</span>
                <br />
                Order Channel: {order.channel}
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-slate-500 font-extralight">
            <span>
              Order questions or payment verification? Contact our fulfillment desk at{" "}
              <a
                href="mailto:support@guaranteedtech.org"
                className="font-normal text-slate-700 underline hover:text-amber-600"
              >
                support@guaranteedtech.org
              </a>
            </span>
            <span className="font-mono text-slate-400 break-all">Ref: {order.orderNumber}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
