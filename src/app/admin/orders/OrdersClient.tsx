"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { formatNaira } from "@/lib/currency";
import {
  MessageSquare,
  ExternalLink,
  X,
  Search,
  CheckCircle2,
  AlertTriangle,
  Truck,
  MapPin,
  Phone,
  Mail,
  CreditCard,
  Clock,
  ChevronRight,
  FileText,
} from "lucide-react";

type StatusFilter =
  | "ALL"
  | "ATTENTION"
  | "PENDING"
  | "PROCESSING"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED";

const FILTER_TABS: Array<{ id: StatusFilter; label: string }> = [
  { id: "ALL", label: "All" },
  { id: "ATTENTION", label: "Needs Attention" },
  { id: "PENDING", label: "Pending" },
  { id: "PROCESSING", label: "Processing" },
  { id: "SHIPPED", label: "Shipped" },
  { id: "DELIVERED", label: "Delivered" },
  { id: "CANCELLED", label: "Cancelled" },
];

const statusBadgeStyle = (status: string) => {
  switch (status) {
    case "DELIVERED":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "SHIPPED":
    case "READY_FOR_FULFILMENT":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "PROCESSING":
    case "PAYMENT_CONFIRMED":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "ON_HOLD_STOCK_CONFLICT":
      return "bg-red-50 text-red-700 border-red-200";
    case "CANCELLED":
    case "RETURNED":
      return "bg-slate-100 text-slate-600 border-slate-200";
    default:
      return "bg-amber-50/70 text-amber-700 border-amber-200";
  }
};

const paymentBadgeStyle = (status: string) => {
  if (status === "PAID" || status === "SUCCESSFUL") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (status === "REFUNDED" || status === "PARTIALLY_REFUNDED") {
    return "bg-blue-50 text-blue-700 border-blue-200";
  }
  if (status === "FAILED") {
    return "bg-red-50 text-red-700 border-red-200";
  }
  return "bg-amber-50 text-amber-700 border-amber-200";
};

const fmtShortDate = (iso: string | Date | undefined) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

export function OrdersClient({
  initialOrders,
  products,
}: {
  initialOrders: any[];
  products: any[];
}) {
  const [orders, setOrders] = useState<any[]>(initialOrders);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Manual WhatsApp Order Form State
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryState, setDeliveryState] = useState("Lagos");
  const [deliveryCity, setDeliveryCity] = useState("Ikeja");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [selectedProductId, setSelectedProductId] = useState(products[0]?.id || "");
  const [quantity, setQuantity] = useState(1);
  const [internalNotes, setInternalNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  const attentionCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.needsIntervention ||
          o.status === "ON_HOLD_STOCK_CONFLICT" ||
          o.status === "PENDING_PAYMENT"
      ).length,
    [orders]
  );

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((ord) => {
      if (q) {
        const hay = [
          ord.orderNumber,
          ord.customerName,
          ord.customerPhone,
          ord.customerEmail,
          ord.deliveryCity,
          ord.deliveryState,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (statusFilter === "ATTENTION") {
        return (
          ord.needsIntervention ||
          ord.status === "ON_HOLD_STOCK_CONFLICT" ||
          ord.status === "PENDING_PAYMENT"
        );
      }
      if (statusFilter === "PENDING") {
        return ord.status === "PENDING_PAYMENT" || ord.status === "PAYMENT_CONFIRMED";
      }
      if (statusFilter === "PROCESSING") {
        return ord.status === "PROCESSING" || ord.status === "READY_FOR_FULFILMENT";
      }
      if (statusFilter === "SHIPPED") {
        return ord.status === "SHIPPED";
      }
      if (statusFilter === "DELIVERED") {
        return ord.status === "DELIVERED";
      }
      if (statusFilter === "CANCELLED") {
        return ord.status === "CANCELLED" || ord.status === "RETURNED";
      }
      return true;
    });
  }, [orders, search, statusFilter]);

  // Status Update Handler
  const handleStatusChange = async (
    orderId: string,
    newStatus: string,
    newPaymentStatus?: string
  ) => {
    setUpdatingOrderId(orderId);
    try {
      const res = await fetch("/api/admin/orders", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_STATUS",
          orderId,
          newStatus,
          newPaymentStatus: newPaymentStatus || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to update order status.");
      }

      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: newStatus,
                paymentStatus: newPaymentStatus || o.paymentStatus,
              }
            : o
        )
      );
      showToast(
        "success",
        newPaymentStatus
          ? `Payment set to ${newPaymentStatus.replace(/_/g, " ")}.`
          : `Order updated to ${newStatus.replace(/_/g, " ")}.`
      );
    } catch (err: any) {
      console.error(err);
      showToast("error", err.message || "Could not update order status.");
    } finally {
      setUpdatingOrderId(null);
    }
  };

  // Submit Manual WhatsApp Order
  const handleCreateWhatsAppOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/admin/orders", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_WHATSAPP_ORDER",
          customerName,
          customerPhone,
          deliveryState,
          deliveryCity,
          deliveryAddress,
          items: [{ productId: selectedProductId, quantity }],
          internalNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to create manual order.");
      }

      setOrders((prev) => [data.order, ...prev]);
      setIsModalOpen(false);
      setCustomerName("");
      setCustomerPhone("");
      setDeliveryAddress("");
      setInternalNotes("");
      setQuantity(1);
      showToast("success", `WhatsApp order ${data.order?.orderNumber || ""} created.`);
    } catch (err: any) {
      console.error(err);
      showToast("error", err.message || "Could not create WhatsApp order.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Feedback Toast */}
      {toast && (
        <div
          className={`p-3.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            toast.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-1 text-slate-400 hover:text-slate-700"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-light text-slate-700 bg-white px-3 py-1.5 rounded-full border border-[#EBEBEB]">
            Total: <strong className="font-medium text-slate-900">{orders.length}</strong>
          </span>
          <span className="text-xs font-light text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-full border border-emerald-200">
            Processing:{" "}
            <strong className="font-medium">
              {orders.filter((o) => o.status === "PROCESSING").length}
            </strong>
          </span>
          {attentionCount > 0 && (
            <span className="text-xs font-light text-amber-800 bg-amber-50 px-3 py-1.5 rounded-full border border-amber-200">
              Attention: <strong className="font-medium">{attentionCount}</strong>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="w-full sm:w-auto min-h-[42px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-normal text-xs uppercase tracking-[0.12em] rounded-full flex items-center justify-center gap-2 shadow-sm transition-colors"
        >
          <MessageSquare className="w-4 h-4 stroke-[1.75]" />
          <span>New WhatsApp Order</span>
        </button>
      </div>

      {/* Search & Status Filter Pills */}
      <div className="bg-white p-3.5 sm:p-4 rounded-lg border border-[#EBEBEB] space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #, customer name, phone, email, or city..."
            className="w-full pl-9 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#FFB200]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {FILTER_TABS.map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-full text-xs whitespace-nowrap border transition-colors shrink-0 ${
                  active
                    ? "bg-slate-900 text-white border-slate-900 font-normal"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 font-light"
                }`}
              >
                {tab.label}
                {tab.id === "ATTENTION" && attentionCount > 0 ? ` (${attentionCount})` : ""}
              </button>
            );
          })}
        </div>
      </div>

      {/* MOBILE ORDER CARDS (< lg) */}
      <div className="lg:hidden space-y-3">
        {filteredOrders.length === 0 ? (
          <div className="bg-white rounded-lg border border-[#EBEBEB] p-8 text-center text-xs text-slate-400">
            No orders match your current search or filter.
          </div>
        ) : (
          filteredOrders.map((ord) => (
            <button
              key={ord.id}
              type="button"
              onClick={() => setSelectedOrderId(ord.id)}
              className="w-full text-left bg-white rounded-lg border border-[#EBEBEB] p-4 space-y-3 active:bg-slate-50 transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-medium text-slate-900">
                      {ord.orderNumber}
                    </span>
                    <span
                      className={`text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                        ord.channel === "WHATSAPP"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-slate-100 text-slate-600 border-slate-200"
                      }`}
                    >
                      {ord.channel}
                    </span>
                  </div>
                  <p className="text-sm font-normal text-slate-900 mt-1 truncate">
                    {ord.customerName}
                  </p>
                  <p className="text-[11px] font-light text-slate-500">
                    {fmtShortDate(ord.createdAt)} &bull; {ord.deliveryCity}, {ord.deliveryState}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-sm font-medium text-slate-900 block">
                    {formatNaira(ord.totalAmount)}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[11px] text-amber-700 mt-1">
                    Manage <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                <span
                  className={`px-2 py-0.5 rounded-full border text-[10px] uppercase tracking-wider ${paymentBadgeStyle(
                    ord.paymentStatus
                  )}`}
                >
                  {ord.paymentStatus.replace(/_/g, " ")}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full border text-[10px] uppercase tracking-wider ${statusBadgeStyle(
                    ord.status
                  )}`}
                >
                  {ord.status.replace(/_/g, " ")}
                </span>
                {ord.needsIntervention && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-red-50 text-red-700 border-red-200 text-[10px]">
                    <AlertTriangle className="w-3 h-3" /> Action Needed
                  </span>
                )}
              </div>
            </button>
          ))
        )}
      </div>

      {/* DESKTOP ORDERS TABLE (lg+) */}
      <div className="hidden lg:block bg-white rounded-lg border border-[#EBEBEB] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-light uppercase tracking-[0.16em] text-slate-400 border-b border-slate-100">
              <tr>
                <th className="py-3 px-4">Order / Channel</th>
                <th className="py-3 px-4">Customer &amp; Location</th>
                <th className="py-3 px-4">Items Summary</th>
                <th className="py-3 px-4">Total (₦)</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4">Fulfillment Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-light text-slate-700">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400 italic">
                    No orders match your current search or filter.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="py-3.5 px-4">
                      <span className="font-mono font-normal text-slate-800 block">
                        {ord.orderNumber}
                      </span>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span
                          className={`text-[9px] font-light uppercase tracking-wider px-2 py-0.5 rounded-full inline-block ${
                            ord.channel === "WHATSAPP"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-slate-100 text-slate-700 border border-slate-200"
                          }`}
                        >
                          {ord.channel}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {fmtShortDate(ord.createdAt)}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <span className="font-normal text-slate-800 block">{ord.customerName}</span>
                      <span className="text-[11px] font-extralight text-slate-400 block">
                        {ord.customerPhone}
                      </span>
                      <span className="text-[11px] font-light text-slate-500">
                        {ord.deliveryCity}, {ord.deliveryState}
                      </span>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="space-y-0.5 max-w-xs text-slate-600">
                        {ord.items?.map((it: any) => (
                          <div key={it.id} className="text-[11px] line-clamp-1">
                            • {it.quantity}x {it.productName}
                          </div>
                        ))}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 font-normal text-slate-800 whitespace-nowrap">
                      {formatNaira(ord.totalAmount)}
                    </td>

                    <td className="py-3.5 px-4">
                      {ord.paymentMethod === "PAYSTACK" ? (
                        <div className="space-y-1">
                          <span
                            className={`inline-block px-2.5 py-1 rounded text-[10px] font-light uppercase tracking-wider border ${paymentBadgeStyle(
                              ord.paymentStatus
                            )}`}
                          >
                            {ord.paymentStatus}
                          </span>
                          <Link
                            href="/admin/finance"
                            className="block text-[10px] text-slate-400 hover:text-amber-600 underline"
                          >
                            Paystack Verified Flow
                          </Link>
                        </div>
                      ) : (
                        <select
                          value={ord.paymentStatus}
                          disabled={updatingOrderId === ord.id}
                          onChange={(e) =>
                            handleStatusChange(ord.id, ord.status, e.target.value)
                          }
                          className={`px-2.5 py-1 rounded text-[10px] font-light uppercase tracking-wider border ${paymentBadgeStyle(
                            ord.paymentStatus
                          )}`}
                        >
                          <option value="COD_PENDING">COD PENDING</option>
                          <option value="UNPAID">UNPAID</option>
                          <option value="PENDING_VERIFICATION">VERIFYING</option>
                          <option value="PAID">PAID</option>
                          <option value="REFUNDED">REFUNDED</option>
                        </select>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      <select
                        value={ord.status}
                        disabled={updatingOrderId === ord.id}
                        onChange={(e) => handleStatusChange(ord.id, e.target.value)}
                        className="px-2 py-1.5 rounded text-[11px] font-medium border border-slate-300 bg-white"
                      >
                        <option value="PENDING_PAYMENT">PENDING PAYMENT</option>
                        <option value="PAYMENT_CONFIRMED">PAYMENT CONFIRMED</option>
                        <option value="PROCESSING">PROCESSING</option>
                        <option value="READY_FOR_FULFILMENT">READY FOR FULFILMENT</option>
                        <option value="SHIPPED">SHIPPED</option>
                        <option value="DELIVERED">DELIVERED</option>
                        <option value="ON_HOLD_STOCK_CONFLICT">ON HOLD (STOCK CONFLICT)</option>
                        <option value="CANCELLED">CANCELLED</option>
                        <option value="RETURNED">RETURNED</option>
                      </select>
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedOrderId(ord.id)}
                          className="px-2.5 py-1.5 text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition-colors"
                        >
                          Details
                        </button>
                        <Link
                          href={`/orders/${ord.orderNumber}`}
                          target="_blank"
                          className="p-1.5 hover:bg-slate-100 rounded text-slate-500 hover:text-slate-900 inline-block"
                          title="View Customer Receipt"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ORDER DETAIL SLIDE-OVER / BOTTOM SHEET */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end lg:items-center justify-center lg:justify-end p-0 lg:p-0"
          onClick={() => setSelectedOrderId(null)}
        >
          <div
            className="bg-white w-full lg:max-w-lg max-h-[90vh] lg:h-full lg:max-h-screen rounded-t-2xl lg:rounded-none shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-mono text-sm font-medium text-slate-900">
                    {selectedOrder.orderNumber}
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] uppercase tracking-wider ${statusBadgeStyle(
                      selectedOrder.status
                    )}`}
                  >
                    {selectedOrder.status.replace(/_/g, " ")}
                  </span>
                </div>
                <p className="text-[11px] font-light text-slate-500 mt-1 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  Placed {fmtShortDate(selectedOrder.createdAt)} &bull; {selectedOrder.channel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderId(null)}
                className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 shrink-0"
                aria-label="Close order details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-5 text-xs flex-1 pb-safe">
              {selectedOrder.needsIntervention && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium">Attention Required</p>
                    <p className="font-light text-[11px] mt-0.5">
                      {selectedOrder.interventionReason || "Stock conflict or payment check required."}
                    </p>
                  </div>
                </div>
              )}

              {/* Quick Status Actions */}
              <div className="bg-slate-50 rounded-lg border border-slate-200 p-3.5 space-y-3">
                <h4 className="text-[10px] uppercase tracking-[0.14em] text-slate-500 font-medium">
                  Order Actions
                </h4>
                <div className="space-y-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      Fulfillment Status
                    </label>
                    <select
                      value={selectedOrder.status}
                      disabled={updatingOrderId === selectedOrder.id}
                      onChange={(e) => handleStatusChange(selectedOrder.id, e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg border border-slate-300 bg-white text-base sm:text-xs font-medium text-slate-900"
                    >
                      <option value="PENDING_PAYMENT">PENDING PAYMENT</option>
                      <option value="PAYMENT_CONFIRMED">PAYMENT CONFIRMED</option>
                      <option value="PROCESSING">PROCESSING</option>
                      <option value="READY_FOR_FULFILMENT">READY FOR FULFILMENT</option>
                      <option value="SHIPPED">SHIPPED</option>
                      <option value="DELIVERED">DELIVERED</option>
                      <option value="ON_HOLD_STOCK_CONFLICT">ON HOLD (STOCK CONFLICT)</option>
                      <option value="CANCELLED">CANCELLED</option>
                      <option value="RETURNED">RETURNED</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      Payment Status ({selectedOrder.paymentMethod})
                    </label>
                    {selectedOrder.paymentMethod === "PAYSTACK" ? (
                      <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg p-2.5">
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] uppercase ${paymentBadgeStyle(
                            selectedOrder.paymentStatus
                          )}`}
                        >
                          {selectedOrder.paymentStatus}
                        </span>
                        <Link
                          href="/admin/finance"
                          className="text-[11px] text-amber-700 hover:underline font-medium"
                        >
                          Manage in Finance Hub
                        </Link>
                      </div>
                    ) : (
                      <select
                        value={selectedOrder.paymentStatus}
                        disabled={updatingOrderId === selectedOrder.id}
                        onChange={(e) =>
                          handleStatusChange(
                            selectedOrder.id,
                            selectedOrder.status,
                            e.target.value
                          )
                        }
                        className="w-full px-3 py-2.5 rounded-lg border border-slate-300 bg-white text-base sm:text-xs font-medium text-slate-900"
                      >
                        <option value="COD_PENDING">COD PENDING</option>
                        <option value="UNPAID">UNPAID</option>
                        <option value="PENDING_VERIFICATION">VERIFYING</option>
                        <option value="PAID">PAID</option>
                        <option value="REFUNDED">REFUNDED</option>
                      </select>
                    )}
                  </div>
                </div>
              </div>

              {/* Customer & Delivery */}
              <div className="space-y-2">
                <h4 className="text-[10px] uppercase tracking-[0.14em] text-slate-500 font-medium">
                  Customer &amp; Delivery
                </h4>
                <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-2 text-slate-700">
                  <p className="text-sm font-normal text-slate-900">
                    {selectedOrder.customerName}
                  </p>
                  {selectedOrder.customerPhone && (
                    <a
                      href={`tel:${selectedOrder.customerPhone}`}
                      className="flex items-center gap-2 text-slate-600 hover:text-slate-900"
                    >
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      <span>{selectedOrder.customerPhone}</span>
                    </a>
                  )}
                  {selectedOrder.customerEmail && (
                    <a
                      href={`mailto:${selectedOrder.customerEmail}`}
                      className="flex items-center gap-2 text-slate-600 hover:text-slate-900 break-all"
                    >
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{selectedOrder.customerEmail}</span>
                    </a>
                  )}
                  <div className="flex items-start gap-2 text-slate-600 pt-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>
                      {selectedOrder.deliveryAddress}
                      <br />
                      {selectedOrder.deliveryCity}, {selectedOrder.deliveryState}
                    </span>
                  </div>
                </div>
              </div>

              {/* Shipment Info */}
              {selectedOrder.shipment && (
                <div className="space-y-2">
                  <h4 className="text-[10px] uppercase tracking-[0.14em] text-slate-500 font-medium flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-blue-600" />
                    Shipment Tracking
                  </h4>
                  <div className="bg-blue-50/50 border border-blue-100 rounded-lg p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600">Carrier</span>
                      <span className="font-medium text-slate-900">
                        {selectedOrder.shipment.carrier}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600">Waybill / Ref</span>
                      <span className="font-mono text-slate-900 break-all">
                        {selectedOrder.shipment.trackingNumber || "Pending Booking"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600">Status</span>
                      <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px]">
                        {selectedOrder.shipment.status}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Items */}
              <div className="space-y-2">
                <h4 className="text-[10px] uppercase tracking-[0.14em] text-slate-500 font-medium">
                  Order Items ({selectedOrder.items?.length || 0})
                </h4>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {selectedOrder.items?.map((it: any) => (
                    <div key={it.id} className="p-3 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-normal text-slate-800">{it.productName}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Qty {it.quantity} &times; {formatNaira(it.unitPrice)}
                        </p>
                      </div>
                      <span className="font-medium text-slate-900 shrink-0">
                        {formatNaira(it.totalPrice)}
                      </span>
                    </div>
                  ))}
                  <div className="p-3 bg-slate-50 flex items-center justify-between">
                    <span className="text-slate-600">Order Total</span>
                    <span className="text-sm font-medium text-[#d99700]">
                      {formatNaira(selectedOrder.totalAmount)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Payment References */}
              {selectedOrder.payments && selectedOrder.payments.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-[10px] uppercase tracking-[0.14em] text-slate-500 font-medium flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-emerald-600" />
                    Payment References
                  </h4>
                  <div className="space-y-1.5">
                    {selectedOrder.payments.map((pm: any) => (
                      <div
                        key={pm.id}
                        className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2"
                      >
                        <span className="font-mono text-[11px] text-slate-800 break-all">
                          {pm.reference}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border text-[9px] shrink-0 ${paymentBadgeStyle(
                            pm.status
                          )}`}
                        >
                          {pm.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Internal Notes */}
              {selectedOrder.internalNotes && (
                <div className="space-y-2">
                  <h4 className="text-[10px] uppercase tracking-[0.14em] text-slate-500 font-medium flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-slate-500" />
                    Staff Notes
                  </h4>
                  <p className="p-3 bg-amber-50/60 border border-amber-200 rounded-lg text-slate-700 leading-relaxed">
                    {selectedOrder.internalNotes}
                  </p>
                </div>
              )}

              <div className="pt-2">
                <Link
                  href={`/orders/${selectedOrder.orderNumber}`}
                  target="_blank"
                  className="w-full min-h-[44px] px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs uppercase tracking-wider flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Customer Receipt</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Manual WhatsApp Order Creator Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="bg-white rounded-t-2xl sm:rounded-2xl p-5 sm:p-7 max-w-lg w-full max-h-[90vh] overflow-y-auto space-y-4 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-sm sm:text-base font-medium text-slate-900 flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-emerald-600" />
                <span>Create Manual WhatsApp Order</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-9 h-9 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateWhatsAppOrder} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Customer Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Kolawole Davies"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    WhatsApp Phone *
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="080XXXXXXXX"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  Select Product *
                </label>
                <select
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatNaira(p.basePrice)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Quantity
                  </label>
                  <input
                    type="number"
                    min="1"
                    inputMode="numeric"
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    State
                  </label>
                  <input
                    type="text"
                    value={deliveryState}
                    onChange={(e) => setDeliveryState(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    City
                  </label>
                  <input
                    type="text"
                    value={deliveryCity}
                    onChange={(e) => setDeliveryCity(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  Delivery Address *
                </label>
                <input
                  type="text"
                  required
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="Street and house number"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  Internal Staff Notes (Optional)
                </label>
                <input
                  type="text"
                  value={internalNotes}
                  onChange={(e) => setInternalNotes(e.target.value)}
                  placeholder="e.g. Paid via bank transfer..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs"
                />
              </div>

              <div className="pt-3 flex flex-col-reverse sm:flex-row justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 bg-slate-100 text-slate-700 font-medium text-xs rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="min-h-[42px] px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs rounded-lg shadow-sm disabled:opacity-50"
                >
                  {isSubmitting ? "Creating..." : "Generate GIG Waybill & Order"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
