"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  CreditCard,
  DollarSign,
  Info,
  Landmark,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  Webhook,
  X,
} from "lucide-react";

type TabId = "overview" | "transactions" | "refunds" | "transfers" | "settings";

interface AdminUserSummary {
  userId: string;
  email: string;
  role: string;
}

interface OverviewPayload {
  environment: {
    mode: "test" | "live";
    publicKeyConfigured: boolean;
    checkoutEnabled: boolean;
    transfersEnabled: boolean;
  };
  summary: {
    grossConfirmedNaira: number;
    netVerifiedRevenueNaira: number;
    confirmedCount: number;
    pendingPaymentsNaira: number;
    pendingCount: number;
    failedPaymentsNaira: number;
    failedCount: number;
    totalRefundedNaira: number;
    pendingRefundsNaira: number;
    successfulTransfersNaira: number;
    pendingTransfersNaira: number;
  };
  channelBreakdown: Array<{ channel: string; count: number; amountNaira: number }>;
  recentTransactions: any[];
  recentWebhooks: any[];
}

interface PaystackBank {
  name: string;
  code: string;
  slug?: string;
}

const fmtNaira = (val: number | string | null | undefined) => {
  const num = Number(val || 0);
  return `₦${num.toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const fmtDate = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-NG", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const badgeClass = (status: string) => {
  const s = String(status || "").toUpperCase();
  if (["SUCCESSFUL", "SUCCESS", "PROCESSED", "PAID", "VERIFIED"].includes(s)) {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (["PENDING", "PROCESSING", "AWAITING_APPROVAL", "PARTIALLY_REFUNDED"].includes(s)) {
    return "bg-amber-50 text-amber-800 border-amber-200";
  }
  if (["FAILED", "ABANDONED", "REVERSED", "REJECTED", "NEEDS_ATTENTION"].includes(s)) {
    return "bg-red-50 text-red-700 border-red-200";
  }
  if (s === "REFUNDED") {
    return "bg-slate-100 text-slate-700 border-slate-200";
  }
  return "bg-slate-50 text-slate-600 border-slate-200";
};

export default function FinanceHubClient({
  currentUser,
}: {
  currentUser: AdminUserSummary;
}) {
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Overview state
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);

  // Transactions state
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loadingTx, setLoadingTx] = useState(false);
  const [txQuery, setTxQuery] = useState("");
  const [txStatus, setTxStatus] = useState("ALL");
  const [txFrom, setTxFrom] = useState("");
  const [txTo, setTxTo] = useState("");
  const [reverifyingRef, setReverifyingRef] = useState<string | null>(null);

  // Refunds state & modal
  const [refunds, setRefunds] = useState<any[]>([]);
  const [loadingRefunds, setLoadingRefunds] = useState(false);
  const [syncingRefundId, setSyncingRefundId] = useState<string | null>(null);
  const [refundModalTx, setRefundModalTx] = useState<any | null>(null);
  const [refundType, setRefundType] = useState<"FULL" | "PARTIAL">("FULL");
  const [refundAmountNaira, setRefundAmountNaira] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundCustomerNote, setRefundCustomerNote] = useState("");
  const [refundAdminNote, setRefundAdminNote] = useState("");
  const [refundConfirmed, setRefundConfirmed] = useState(false);
  const [submittingRefund, setSubmittingRefund] = useState(false);

  // Transfers & Banking state
  const [banks, setBanks] = useState<PaystackBank[]>([]);
  const [loadingBanks, setLoadingBanks] = useState(false);
  const [recipients, setRecipients] = useState<any[]>([]);
  const [transfers, setTransfers] = useState<any[]>([]);
  const [loadingTransfers, setLoadingTransfers] = useState(false);
  const [selectedBankCode, setSelectedBankCode] = useState("");
  const [accountNumberInput, setAccountNumberInput] = useState("");
  const [resolvedAccount, setResolvedAccount] = useState<{
    accountName: string;
    bankCode: string;
    bankName: string;
    maskedAccountNumber: string;
    accountNumber: string;
  } | null>(null);
  const [resolvingAccount, setResolvingAccount] = useState(false);
  const [confirmRecipientCheck, setConfirmRecipientCheck] = useState(false);
  const [creatingRecipient, setCreatingRecipient] = useState(false);

  const [transferRecipientId, setTransferRecipientId] = useState("");
  const [transferAmountNaira, setTransferAmountNaira] = useState("");
  const [transferReason, setTransferReason] = useState("");
  const [transferPassword, setTransferPassword] = useState("");
  const [transferConfirmed, setTransferConfirmed] = useState(false);
  const [submittingTransfer, setSubmittingTransfer] = useState(false);
  const [syncingTransferId, setSyncingTransferId] = useState<string | null>(null);

  // Dual approval modal
  const [approvalTarget, setApprovalTarget] = useState<any | null>(null);
  const [approvalDecision, setApprovalDecision] = useState<"APPROVE" | "REJECT">("APPROVE");
  const [approvalPassword, setApprovalPassword] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [submittingApproval, setSubmittingApproval] = useState(false);

  // Settings & Webhooks state
  const [opsSettings, setOpsSettings] = useState<any | null>(null);
  const [envStatus, setEnvStatus] = useState<any | null>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [webhookLogs, setWebhookLogs] = useState<any[]>([]);
  const [loadingSettings, setLoadingSettings] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  const canPerformActions = ["SUPER_ADMIN", "FINANCE_ADMIN"].includes(currentUser.role);

  const notify = (type: "success" | "error", text: string) => {
    setBanner({ type, text });
  };

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const res = await fetch("/api/admin/finance/overview", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify("error", data.error || "Unable to load financial overview.");
      } else {
        setOverview(data);
      }
    } catch {
      notify("error", "Network error loading financial overview.");
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const loadTransactions = useCallback(async () => {
    setLoadingTx(true);
    try {
      const params = new URLSearchParams();
      if (txQuery.trim()) params.set("q", txQuery.trim());
      if (txStatus !== "ALL") params.set("status", txStatus);
      if (txFrom) params.set("from", txFrom);
      if (txTo) params.set("to", txTo);

      const res = await fetch(`/api/admin/finance/transactions?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setTransactions(data.transactions || []);
      } else {
        notify("error", data.error || "Failed to load transactions.");
      }
    } catch {
      notify("error", "Network error loading transactions.");
    } finally {
      setLoadingTx(false);
    }
  }, [txQuery, txStatus, txFrom, txTo]);

  const loadRefunds = useCallback(async () => {
    setLoadingRefunds(true);
    try {
      const res = await fetch("/api/admin/finance/refunds", { cache: "no-store" });
      const data = await res.json();
      if (res.ok && data.success) {
        setRefunds(data.refunds || []);
      }
    } finally {
      setLoadingRefunds(false);
    }
  }, []);

  const loadTransfersAndBanking = useCallback(async () => {
    setLoadingTransfers(true);
    try {
      const [recRes, trRes] = await Promise.all([
        fetch("/api/admin/finance/recipients", { cache: "no-store" }),
        canPerformActions
          ? fetch("/api/admin/finance/transfers", { cache: "no-store" })
          : Promise.resolve(null),
      ]);
      const recData = await recRes.json();
      if (recRes.ok && recData.success) {
        setRecipients(recData.recipients || []);
      }
      if (trRes) {
        const trData = await trRes.json();
        if (trRes.ok && trData.success) {
          setTransfers(trData.transfers || []);
        }
      }
    } finally {
      setLoadingTransfers(false);
    }
  }, [canPerformActions]);

  const loadBanks = useCallback(async (forceRefresh = false) => {
    setLoadingBanks(true);
    try {
      const res = await fetch(`/api/admin/finance/banks${forceRefresh ? "?refresh=1" : ""}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setBanks(data.banks || []);
      } else if (data.error) {
        notify("error", data.error);
      }
    } catch {
      notify("error", "Unable to fetch Nigerian bank list.");
    } finally {
      setLoadingBanks(false);
    }
  }, []);

  const loadSettings = useCallback(async () => {
    setLoadingSettings(true);
    try {
      const res = await fetch("/api/admin/finance/settings", { cache: "no-store" });
      const data = await res.json();
      if (res.ok && data.success) {
        setOpsSettings(data.operations);
        setEnvStatus(data.environmentStatus);
        setAuditLogs(data.auditLogs || []);
        setWebhookLogs(data.webhookLogs || []);
      }
    } finally {
      setLoadingSettings(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeTab === "transactions") loadTransactions();
    if (activeTab === "refunds") {
      loadRefunds();
      loadTransactions();
    }
    if (activeTab === "transfers") {
      loadTransfersAndBanking();
      if (banks.length === 0) loadBanks(false);
    }
    if (activeTab === "settings") {
      loadSettings();
    }
  }, [
    activeTab,
    loadTransactions,
    loadRefunds,
    loadTransfersAndBanking,
    loadBanks,
    banks.length,
    loadSettings,
  ]);

  const handleReverify = async (reference: string) => {
    setReverifyingRef(reference);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/admin/finance/transactions/${encodeURIComponent(reference)}/reverify`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify("error", data.error || `Re-verification failed for ${reference}.`);
      } else {
        notify(
          "success",
          `${reference}: ${data.message} (Payment: ${data.paymentStatus}, Order: ${data.orderStatus})`
        );
        loadTransactions();
        loadOverview();
      }
    } catch {
      notify("error", "Network error during Paystack re-verification.");
    } finally {
      setReverifyingRef(null);
    }
  };

  const openRefundModal = (tx: any) => {
    setRefundModalTx(tx);
    setRefundType("FULL");
    setRefundAmountNaira("");
    setRefundReason("");
    setRefundCustomerNote("");
    setRefundAdminNote("");
    setRefundConfirmed(false);
  };

  const handleSubmitRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundModalTx) return;
    setSubmittingRefund(true);
    setBanner(null);

    try {
      const refundReference = `RF-UI-${Date.now().toString(36).toUpperCase()}`;
      const res = await fetch("/api/admin/finance/refunds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: refundModalTx.order?.id,
          paymentTransactionId: refundModalTx.id,
          refundType,
          amountNaira: refundType === "PARTIAL" ? Number(refundAmountNaira) : undefined,
          reason: refundReason,
          customerNote: refundCustomerNote,
          adminNote: refundAdminNote,
          confirmRefund: refundConfirmed,
          refundReference,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify("error", data.error || "Refund initiation failed.");
      } else {
        notify(
          "success",
          `Refund recorded (${data.refund?.refundReference || refundReference}). Status: ${data.refund?.status}.`
        );
        setRefundModalTx(null);
        loadRefunds();
        loadTransactions();
        loadOverview();
      }
    } catch {
      notify("error", "Network error initiating refund.");
    } finally {
      setSubmittingRefund(false);
    }
  };

  const handleSyncRefund = async (refundId: string) => {
    setSyncingRefundId(refundId);
    try {
      const res = await fetch("/api/admin/finance/refunds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SYNC_STATUS", refundId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify("error", data.error || "Unable to sync refund status.");
      } else {
        notify("success", `Refund status synced: ${data.refund?.status}`);
        loadRefunds();
      }
    } finally {
      setSyncingRefundId(null);
    }
  };

  const handleResolveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setResolvingAccount(true);
    setResolvedAccount(null);
    setConfirmRecipientCheck(false);
    setBanner(null);

    const bankObj = banks.find((b) => b.code === selectedBankCode);
    try {
      const res = await fetch("/api/admin/finance/banks/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankCode: selectedBankCode,
          accountNumber: accountNumberInput.replace(/\D/g, ""),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify("error", data.error || "Account resolution failed.");
      } else {
        setResolvedAccount({
          accountName: data.accountName,
          bankCode: data.bankCode,
          bankName: bankObj?.name || data.bankCode,
          maskedAccountNumber: data.maskedAccountNumber,
          accountNumber: accountNumberInput.replace(/\D/g, ""),
        });
      }
    } catch {
      notify("error", "Network error resolving bank account.");
    } finally {
      setResolvingAccount(false);
    }
  };

  const handleCreateRecipient = async () => {
    if (!resolvedAccount) return;
    setCreatingRecipient(true);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/finance/recipients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankCode: resolvedAccount.bankCode,
          bankName: resolvedAccount.bankName,
          accountNumber: resolvedAccount.accountNumber,
          confirmAccountDetails: confirmRecipientCheck,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify("error", data.error || "Unable to create transfer recipient.");
      } else {
        notify(
          "success",
          `Recipient ${data.recipient?.accountName} (${data.recipient?.bankName}) saved.`
        );
        setResolvedAccount(null);
        setAccountNumberInput("");
        setConfirmRecipientCheck(false);
        loadTransfersAndBanking();
      }
    } finally {
      setCreatingRecipient(false);
    }
  };

  const handleSubmitTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingTransfer(true);
    setBanner(null);
    try {
      const idempotencyKey = `TR-UI-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 7)}`;
      const res = await fetch("/api/admin/finance/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientId: transferRecipientId,
          amountNaira: Number(transferAmountNaira),
          reason: transferReason,
          confirmDetailsReviewed: transferConfirmed,
          operatorPassword: transferPassword,
          idempotencyKey,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify("error", data.error || "Transfer initiation failed.");
      } else {
        notify(
          "success",
          data.message || `Transfer ${data.transfer?.transferReference} submitted.`
        );
        setTransferAmountNaira("");
        setTransferReason("");
        setTransferPassword("");
        setTransferConfirmed(false);
        loadTransfersAndBanking();
        loadOverview();
      }
    } finally {
      setSubmittingTransfer(false);
    }
  };

  const handleSyncTransfer = async (transferId: string) => {
    setSyncingTransferId(transferId);
    try {
      const res = await fetch("/api/admin/finance/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SYNC_STATUS", transferId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify("error", data.error || "Unable to sync transfer.");
      } else {
        notify("success", `Transfer status: ${data.transfer?.status}`);
        loadTransfersAndBanking();
      }
    } finally {
      setSyncingTransferId(null);
    }
  };

  const handleSubmitApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approvalTarget) return;
    setSubmittingApproval(true);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/admin/finance/transfers/${encodeURIComponent(approvalTarget.id)}/approve`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision: approvalDecision,
            operatorPassword: approvalPassword,
            rejectionReason: approvalDecision === "REJECT" ? rejectionReason : undefined,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify("error", data.error || "Approval decision failed.");
      } else {
        notify("success", data.message || `Transfer ${approvalDecision.toLowerCase()}ed.`);
        setApprovalTarget(null);
        setApprovalPassword("");
        setRejectionReason("");
        loadTransfersAndBanking();
        loadOverview();
      }
    } finally {
      setSubmittingApproval(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opsSettings) return;
    setSavingSettings(true);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/finance/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opsSettings),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify("error", data.error || "Unable to update settings.");
      } else {
        notify("success", "Financial controls updated and audited.");
        setOpsSettings(data.operations);
        loadSettings();
        loadOverview();
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSendTestEmail = async () => {
    setSendingTestEmail(true);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/finance/test-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (data.sent) {
        notify("success", `Test email sent to ${data.to} via ${data.provider}.`);
      } else {
        notify("error", data.error || "Email transport is not configured yet.");
      }
    } catch {
      notify("error", "Failed to reach test-email endpoint.");
    } finally {
      setSendingTestEmail(false);
    }
  };

  const refundableTxs = useMemo(
    () =>
      transactions.filter(
        (t) =>
          (t.status === "SUCCESSFUL" || t.status === "PARTIALLY_REFUNDED") && t.order
      ),
    [transactions]
  );

  const selectedRecipientObj = useMemo(
    () => recipients.find((r) => r.id === transferRecipientId) || null,
    [recipients, transferRecipientId]
  );

  const isLive = overview?.environment?.mode === "live";

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header + Environment Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-xl font-bold text-slate-900">
              Financial Control &amp; Paystack Hub
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider border ${
                isLive
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-amber-50 text-amber-800 border-amber-300"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isLive ? "bg-emerald-500" : "bg-amber-500 animate-pulse"
                }`}
              />
              {isLive ? "Paystack Live Mode" : "Paystack Test Mode"}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Server-verified NGN payment ledger, webhook audit, refunds, and dual-approved payouts.
            Signed in as <strong className="text-slate-700">{currentUser.email}</strong> ({currentUser.role}).
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => {
              loadOverview();
              if (activeTab === "transactions") loadTransactions();
              if (activeTab === "refunds") loadRefunds();
              if (activeTab === "transfers") loadTransfersAndBanking();
              if (activeTab === "settings") loadSettings();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Data
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`flex items-start justify-between gap-3 px-4 py-3 rounded-xl border text-sm ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {banner.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar border-b border-slate-200 pb-px">
        {[
          { id: "overview" as TabId, label: "Overview", icon: Activity },
          { id: "transactions" as TabId, label: "Transactions", icon: CreditCard },
          { id: "refunds" as TabId, label: "Refunds", icon: RotateCcw },
          { id: "transfers" as TabId, label: "Transfers & Banking", icon: Landmark },
          { id: "settings" as TabId, label: "Webhooks & Config", icon: Settings },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? "border-[#FFB200] text-slate-900 bg-white rounded-t-lg"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? "text-[#d99700]" : ""}`} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {loadingOverview && !overview ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
              Loading financial metrics...
            </div>
          ) : overview ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
                    <span>Net Verified Revenue</span>
                    <DollarSign className="w-4 h-4 text-emerald-600" />
                  </div>
                  <p className="text-2xl font-bold text-slate-900 mt-2">
                    {fmtNaira(overview.summary.netVerifiedRevenueNaira)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Gross: {fmtNaira(overview.summary.grossConfirmedNaira)} ({overview.summary.confirmedCount} paid)
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
                    <span>Pending Payments</span>
                    <Wallet className="w-4 h-4 text-amber-600" />
                  </div>
                  <p className="text-2xl font-bold text-slate-900 mt-2">
                    {fmtNaira(overview.summary.pendingPaymentsNaira)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {overview.summary.pendingCount} awaiting completion · {overview.summary.failedCount} failed ({fmtNaira(overview.summary.failedPaymentsNaira)})
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
                    <span>Refunds Issued</span>
                    <RotateCcw className="w-4 h-4 text-slate-600" />
                  </div>
                  <p className="text-2xl font-bold text-slate-900 mt-2">
                    {fmtNaira(overview.summary.totalRefundedNaira)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    In progress: {fmtNaira(overview.summary.pendingRefundsNaira)}
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
                    <span>Outgoing Transfers</span>
                    <Landmark className="w-4 h-4 text-blue-600" />
                  </div>
                  <p className="text-2xl font-bold text-slate-900 mt-2">
                    {fmtNaira(overview.summary.successfulTransfersNaira)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Pending / Approval: {fmtNaira(overview.summary.pendingTransfersNaira)} ·{" "}
                    <span className={overview.environment.transfersEnabled ? "text-emerald-700 font-semibold" : "text-slate-600"}>
                      {overview.environment.transfersEnabled ? "Enabled" : "Disabled"}
                    </span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Payment Channel Breakdown */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-sm space-y-4">
                  <h2 className="text-sm font-bold text-slate-900">
                    Confirmed Channel Breakdown
                  </h2>
                  {(() => {
                    const totalChannelAmt = overview.channelBreakdown.reduce(
                      (acc, c) => acc + Number(c.amountNaira || 0),
                      0
                    );
                    const totalStatusAmt =
                      Number(overview.summary.netVerifiedRevenueNaira || 0) +
                      Number(overview.summary.pendingPaymentsNaira || 0) +
                      Number(overview.summary.totalRefundedNaira || 0);
                    const netPct =
                      totalStatusAmt > 0
                        ? Math.round((Number(overview.summary.netVerifiedRevenueNaira || 0) / totalStatusAmt) * 100)
                        : 0;
                    const pendPct =
                      totalStatusAmt > 0
                        ? Math.round((Number(overview.summary.pendingPaymentsNaira || 0) / totalStatusAmt) * 100)
                        : 0;
                    const refPct = totalStatusAmt > 0 ? Math.max(0, 100 - netPct - pendPct) : 0;

                    return (
                      <>
                        {totalStatusAmt > 0 && (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] text-slate-500">
                              <span>Settlement Split</span>
                              <span>{netPct}% Verified</span>
                            </div>
                            <div className="h-2.5 w-full rounded-full overflow-hidden bg-slate-100 flex">
                              <div className="bg-emerald-500 h-full" style={{ width: `${netPct}%` }} />
                              <div className="bg-amber-400 h-full" style={{ width: `${pendPct}%` }} />
                              <div className="bg-slate-400 h-full" style={{ width: `${refPct}%` }} />
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-500 pt-0.5">
                              <span className="inline-flex items-center gap-1">
                                <span className="w-2 h-2 rounded-full bg-emerald-500" /> Verified ({netPct}%)
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <span className="w-2 h-2 rounded-full bg-amber-400" /> Pending ({pendPct}%)
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <span className="w-2 h-2 rounded-full bg-slate-400" /> Refunded ({refPct}%)
                              </span>
                            </div>
                          </div>
                        )}

                        {overview.channelBreakdown.length === 0 ? (
                          <p className="text-xs text-slate-500 py-6 text-center">
                            No confirmed Paystack payments recorded yet.
                          </p>
                        ) : (
                          <div className="space-y-2.5">
                            {overview.channelBreakdown.map((ch) => {
                              const pct =
                                totalChannelAmt > 0
                                  ? Math.round((Number(ch.amountNaira || 0) / totalChannelAmt) * 100)
                                  : 0;
                              return (
                                <div
                                  key={ch.channel}
                                  className="p-3 rounded-lg bg-slate-50 border border-slate-100 space-y-1.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="text-xs font-bold uppercase text-slate-800 truncate">
                                        {ch.channel.replace("_", " ")}
                                      </p>
                                      <p className="text-[11px] text-slate-500">
                                        {ch.count} transaction{ch.count === 1 ? "" : "s"} &bull; {pct}%
                                      </p>
                                    </div>
                                    <span className="text-sm font-bold text-slate-900 shrink-0">
                                      {fmtNaira(ch.amountNaira)}
                                    </span>
                                  </div>
                                  <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                                    <div
                                      className="h-full bg-[#FFB200] rounded-full"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>

                {/* Recent Transactions */}
                <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-sm">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm font-bold text-slate-900">
                      Recent Paystack Transactions
                    </h2>
                    <button
                      onClick={() => setActiveTab("transactions")}
                      className="text-xs font-semibold text-slate-700 hover:text-slate-900 inline-flex items-center gap-1"
                    >
                      View all <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Mobile Card List (< lg) */}
                  <div className="lg:hidden space-y-2.5">
                    {overview.recentTransactions.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-400">No transactions yet.</p>
                    ) : (
                      overview.recentTransactions.map((tx) => (
                        <div
                          key={tx.id}
                          className="p-3 rounded-lg border border-slate-100 bg-slate-50/60 space-y-1.5 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-mono font-semibold text-slate-800 break-all">
                              {tx.reference}
                            </span>
                            <span className="font-bold text-slate-900 shrink-0">
                              {fmtNaira(tx.amountKobo ? Number(tx.amountKobo) / 100 : tx.amount)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-500">
                              {tx.order ? `#${tx.order.orderNumber}` : "—"} &bull; {fmtDate(tx.createdAt)}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeClass(
                                tx.status
                              )}`}
                            >
                              {tx.status}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Desktop Table (lg+) */}
                  <div className="hidden lg:block overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 text-slate-500">
                          <th className="py-2 pr-3 font-semibold">Reference</th>
                          <th className="py-2 pr-3 font-semibold">Order</th>
                          <th className="py-2 pr-3 font-semibold">Amount</th>
                          <th className="py-2 pr-3 font-semibold">Status</th>
                          <th className="py-2 font-semibold">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {overview.recentTransactions.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-6 text-center text-slate-400">
                              No transactions yet.
                            </td>
                          </tr>
                        ) : (
                          overview.recentTransactions.map((tx) => (
                            <tr key={tx.id}>
                              <td className="py-2.5 pr-3 font-mono font-semibold text-slate-800">
                                {tx.reference}
                              </td>
                              <td className="py-2.5 pr-3">
                                {tx.order ? (
                                  <span className="font-semibold text-slate-700">
                                    #{tx.order.orderNumber}
                                  </span>
                                ) : (
                                  "—"
                                )}
                              </td>
                              <td className="py-2.5 pr-3 font-semibold text-slate-900">
                                {fmtNaira(
                                  tx.amountKobo
                                    ? Number(tx.amountKobo) / 100
                                    : tx.amount
                                )}
                              </td>
                              <td className="py-2.5 pr-3">
                                <span
                                  className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeClass(
                                    tx.status
                                  )}`}
                                >
                                  {tx.status}
                                </span>
                              </td>
                              <td className="py-2.5 text-slate-500">{fmtDate(tx.createdAt)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* TAB 2: TRANSACTIONS */}
      {activeTab === "transactions" && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end gap-3">
            <div className="sm:col-span-2 lg:flex-1 lg:min-w-[220px]">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Search reference, order #, or email
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3 sm:top-2.5" />
                <input
                  value={txQuery}
                  onChange={(e) => setTxQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && loadTransactions()}
                  placeholder="GTC-... or GT-..."
                  className="w-full pl-9 pr-3 py-2.5 sm:py-2 text-base sm:text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FFB200]"
                />
              </div>
            </div>

            <div className="w-full sm:w-auto">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Status
              </label>
              <select
                value={txStatus}
                onChange={(e) => setTxStatus(e.target.value)}
                className="w-full sm:w-auto px-3 py-2.5 sm:py-2 text-base sm:text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="ALL">All Statuses</option>
                <option value="SUCCESSFUL">SUCCESSFUL</option>
                <option value="PENDING">PENDING</option>
                <option value="FAILED">FAILED</option>
                <option value="ABANDONED">ABANDONED</option>
                <option value="PARTIALLY_REFUNDED">PARTIALLY_REFUNDED</option>
                <option value="REFUNDED">REFUNDED</option>
              </select>
            </div>

            <div className="w-full sm:w-auto">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                From
              </label>
              <input
                type="date"
                value={txFrom}
                onChange={(e) => setTxFrom(e.target.value)}
                className="w-full sm:w-auto px-3 py-2.5 sm:py-2 text-base sm:text-xs border border-slate-200 rounded-lg"
              />
            </div>

            <div className="w-full sm:w-auto">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                To
              </label>
              <input
                type="date"
                value={txTo}
                onChange={(e) => setTxTo(e.target.value)}
                className="w-full sm:w-auto px-3 py-2.5 sm:py-2 text-base sm:text-xs border border-slate-200 rounded-lg"
              />
            </div>

            <button
              onClick={loadTransactions}
              className="w-full sm:w-auto min-h-[42px] sm:min-h-0 px-4 py-2 text-xs font-bold bg-[#FFB200] hover:bg-[#e5a000] text-slate-900 rounded-lg"
            >
              Filter
            </button>
          </div>

          {/* Mobile Transaction Cards (< lg) */}
          <div className="lg:hidden space-y-3">
            {loadingTx ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                Loading transactions...
              </div>
            ) : transactions.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                No matching Paystack transactions found.
              </div>
            ) : (
              transactions.map((tx) => (
                <div
                  key={tx.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono font-bold text-slate-900 break-all">{tx.reference}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {fmtDate(tx.createdAt)} &bull; {tx.environment || "test"}
                      </p>
                    </div>
                    <span className="font-bold text-slate-900 shrink-0">
                      {fmtNaira(tx.amountKobo ? Number(tx.amountKobo) / 100 : tx.amount)}
                    </span>
                  </div>

                  {tx.order && (
                    <div className="text-slate-600 space-y-0.5">
                      <p className="font-semibold text-slate-800">
                        #{tx.order.orderNumber} &bull; {tx.order.customerName}
                      </p>
                      <p className="text-[11px] text-slate-400 break-all">{tx.order.customerEmail}</p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeClass(
                        tx.status
                      )}`}
                    >
                      {tx.status}
                    </span>
                    <span className="text-[10px] uppercase text-slate-500 px-2 py-0.5 rounded bg-slate-100">
                      {tx.channel || "—"}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                    <button
                      onClick={() => handleReverify(tx.reference)}
                      disabled={reverifyingRef === tx.reference}
                      className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          reverifyingRef === tx.reference ? "animate-spin" : ""
                        }`}
                      />
                      Re-verify
                    </button>
                    {canPerformActions &&
                      (tx.status === "SUCCESSFUL" || tx.status === "PARTIALLY_REFUNDED") && (
                        <button
                          onClick={() => openRefundModal(tx)}
                          className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Refund
                        </button>
                      )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden lg:block bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3 font-semibold">Paystack Ref / ID</th>
                  <th className="p-3 font-semibold">Order &amp; Customer</th>
                  <th className="p-3 font-semibold">Amount / Channel</th>
                  <th className="p-3 font-semibold">Status &amp; Webhook</th>
                  <th className="p-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingTx ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-500">
                      Loading transactions...
                    </td>
                  </tr>
                ) : transactions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-500">
                      No matching Paystack transactions found.
                    </td>
                  </tr>
                ) : (
                  transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/70">
                      <td className="p-3 align-top">
                        <div className="font-mono font-bold text-slate-900">{tx.reference}</div>
                        {tx.paystackTransactionId && (
                          <div className="text-[11px] text-slate-500">
                            Gateway ID: {tx.paystackTransactionId}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {fmtDate(tx.createdAt)} · {tx.environment || "test"}
                        </div>
                      </td>
                      <td className="p-3 align-top">
                        {tx.order ? (
                          <>
                            <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                              #{tx.order.orderNumber}
                              <Link
                                href="/admin/orders"
                                className="text-[11px] text-amber-700 hover:underline"
                              >
                                Orders
                              </Link>
                            </div>
                            <div className="text-slate-600">{tx.order.customerName}</div>
                            <div className="text-[11px] text-slate-400">{tx.order.customerEmail}</div>
                            {tx.order.needsIntervention && (
                              <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 text-[10px] font-bold">
                                <AlertTriangle className="w-3 h-3" />
                                Intervention: {tx.order.interventionReason || "Stock/Amount"}
                              </span>
                            )}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="p-3 align-top">
                        <div className="font-bold text-slate-900">
                          {fmtNaira(tx.amountKobo ? Number(tx.amountKobo) / 100 : tx.amount)}
                        </div>
                        <div className="text-[11px] uppercase text-slate-500">
                          {tx.channel || "—"} · {tx.currency || "NGN"}
                        </div>
                      </td>
                      <td className="p-3 align-top space-y-1">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeClass(
                            tx.status
                          )}`}
                        >
                          {tx.status}
                        </span>
                        {tx.latestWebhook ? (
                          <div className="text-[11px] text-slate-500">
                            Webhook: {tx.latestWebhook.eventType} ({tx.latestWebhook.processingStatus})
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-400">No webhook logged</div>
                        )}
                        {tx.failureReason && (
                          <div className="text-[11px] text-red-600 max-w-xs truncate">
                            {tx.failureReason}
                          </div>
                        )}
                      </td>
                      <td className="p-3 align-top text-right space-x-2 whitespace-nowrap">
                        <button
                          onClick={() => handleReverify(tx.reference)}
                          disabled={reverifyingRef === tx.reference}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${
                              reverifyingRef === tx.reference ? "animate-spin" : ""
                            }`}
                          />
                          Re-verify
                        </button>
                        {canPerformActions &&
                          (tx.status === "SUCCESSFUL" || tx.status === "PARTIALLY_REFUNDED") && (
                            <button
                              onClick={() => openRefundModal(tx)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-md"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Refund
                            </button>
                          )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: REFUNDS */}
      {activeTab === "refunds" && (
        <div className="space-y-6">
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-xs text-amber-900">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong>Guarded Refund Policy:</strong> Refunds are initiated against verified
              Paystack transactions only, capped strictly at remaining refundable kobo balance, and
              require explicit reason logging. Stock is not automatically restored for partial
              goodwill refunds unless adjusted in Inventory.
            </div>
          </div>

          {canPerformActions && refundableTxs.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900 mb-3">
                Eligible Paid Transactions for Refund
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {refundableTxs.slice(0, 6).map((tx) => (
                  <div
                    key={tx.id}
                    className="border border-slate-200 rounded-lg p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        #{tx.order?.orderNumber} ·{" "}
                        {fmtNaira(tx.amountKobo ? Number(tx.amountKobo) / 100 : tx.amount)}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 truncate">{tx.reference}</p>
                    </div>
                    <button
                      onClick={() => openRefundModal(tx)}
                      className="px-3 py-1.5 text-[11px] font-bold bg-slate-900 text-white rounded-lg hover:bg-slate-800 shrink-0"
                    >
                      Initiate Refund
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Refund Audit History</h2>
            </div>

            {/* Mobile Refund Cards (< lg) */}
            <div className="lg:hidden divide-y divide-slate-100">
              {loadingRefunds ? (
                <p className="p-8 text-center text-xs text-slate-500">Loading refunds...</p>
              ) : refunds.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500">No refund records yet.</p>
              ) : (
                refunds.map((rf) => (
                  <div key={rf.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900 break-all">
                        {rf.refundReference}
                      </span>
                      <span className="font-bold text-slate-900 shrink-0">
                        {fmtNaira(Number(rf.amountKobo) / 100)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 break-all">
                      #{rf.order?.orderNumber || "—"} &bull; {rf.paymentTransaction?.reference}
                    </p>
                    <p className="text-slate-700">{rf.reason}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeClass(
                          rf.status
                        )}`}
                      >
                        {rf.status}
                      </span>
                      {rf.paystackRefundId && (
                        <button
                          onClick={() => handleSyncRefund(rf.id)}
                          disabled={syncingRefundId === rf.id}
                          className="px-3 py-1.5 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 rounded-md"
                        >
                          {syncingRefundId === rf.id ? "Syncing..." : "Sync Status"}
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3 font-semibold">Refund Ref</th>
                  <th className="p-3 font-semibold">Order / Tx</th>
                  <th className="p-3 font-semibold">Amount / Type</th>
                  <th className="p-3 font-semibold">Reason &amp; Operator</th>
                  <th className="p-3 font-semibold">Status</th>
                  <th className="p-3 font-semibold text-right">Sync</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingRefunds ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500">
                      Loading refunds...
                    </td>
                  </tr>
                ) : refunds.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500">
                      No refund records yet.
                    </td>
                  </tr>
                ) : (
                  refunds.map((rf) => (
                    <tr key={rf.id}>
                      <td className="p-3 font-mono font-semibold text-slate-900">
                        {rf.refundReference}
                        {rf.paystackRefundId && (
                          <div className="text-[11px] text-slate-400">
                            Paystack ID: {rf.paystackRefundId}
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-slate-800">
                          #{rf.order?.orderNumber || "—"}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {rf.paymentTransaction?.reference}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-bold text-slate-900">
                          {fmtNaira(Number(rf.amountKobo) / 100)}
                        </div>
                        <div className="text-[11px] text-slate-500">{rf.refundType}</div>
                      </td>
                      <td className="p-3">
                        <div className="text-slate-800 max-w-xs">{rf.reason}</div>
                        <div className="text-[11px] text-slate-400">
                          By {rf.initiatedByEmail || "Admin"} · {fmtDate(rf.createdAt)}
                        </div>
                      </td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeClass(
                            rf.status
                          )}`}
                        >
                          {rf.status}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        {rf.paystackRefundId && (
                          <button
                            onClick={() => handleSyncRefund(rf.id)}
                            disabled={syncingRefundId === rf.id}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 rounded-md"
                          >
                            {syncingRefundId === rf.id ? "Syncing..." : "Sync Status"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: TRANSFERS & BANKING */}
      {activeTab === "transfers" && (
        <div className="space-y-6">
          <div className="bg-slate-900 text-slate-100 rounded-xl p-4 flex items-start gap-3 text-xs">
            <ShieldAlert className="w-5 h-5 text-[#FFB200] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-white">
                Restricted Financial Payouts &amp; Bank Recipient Zone
              </p>
              <p className="text-slate-300 mt-1">
                Bank recipients require live Paystack NUBAN resolution before saving. Outgoing
                transfers remain{" "}
                <strong className="text-[#FFB200]">
                  {overview?.environment.transfersEnabled ? "ENABLED" : "DISABLED BY DEFAULT"}
                </strong>{" "}
                until explicitly toggled in Webhooks &amp; Config, and require operator password
                re-authentication plus second-administrator approval above the configured threshold.
              </p>
            </div>
          </div>

          {!canPerformActions ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
              <Lock className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              Only <strong>SUPER_ADMIN</strong> or <strong>FINANCE_ADMIN</strong> accounts can
              manage bank recipients or initiate/approve payouts.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Step 1 & 2: Resolve Nigerian Bank Account & Save Recipient */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-[#d99700]" />
                    Verify &amp; Save Nigerian Bank Recipient
                  </h2>
                  <button
                    type="button"
                    onClick={() => loadBanks(true)}
                    disabled={loadingBanks}
                    className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingBanks ? "animate-spin" : ""}`} />
                    Refresh Banks
                  </button>
                </div>

                <form onSubmit={handleResolveBank} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nigerian Bank
                    </label>
                    <select
                      value={selectedBankCode}
                      onChange={(e) => {
                        setSelectedBankCode(e.target.value);
                        setResolvedAccount(null);
                      }}
                      required
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">
                        {loadingBanks ? "Loading Nigerian banks..." : "Select bank"}
                      </option>
                      {banks.map((b) => (
                        <option key={`${b.code}-${b.name}`} value={b.code}>
                          {b.name} ({b.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      10-Digit NUBAN Account Number
                    </label>
                    <input
                      type="text"
                      maxLength={10}
                      value={accountNumberInput}
                      onChange={(e) => {
                        setAccountNumberInput(e.target.value.replace(/\D/g, ""));
                        setResolvedAccount(null);
                      }}
                      placeholder="0123456789"
                      required
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={resolvingAccount || accountNumberInput.length !== 10 || !selectedBankCode}
                    className="w-full py-2 text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-50"
                  >
                    {resolvingAccount ? "Resolving Account via Paystack..." : "Resolve Account Name"}
                  </button>
                </form>

                {resolvedAccount && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 space-y-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase text-emerald-700">
                        Verified Account Name
                      </p>
                      <p className="text-sm font-bold text-emerald-950">
                        {resolvedAccount.accountName}
                      </p>
                      <p className="text-xs text-emerald-800">
                        {resolvedAccount.bankName} · {resolvedAccount.maskedAccountNumber}
                      </p>
                    </div>
                    <label className="flex items-start gap-2 text-xs text-emerald-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmRecipientCheck}
                        onChange={(e) => setConfirmRecipientCheck(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        I confirm this resolved account name belongs to the intended beneficiary.
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={handleCreateRecipient}
                      disabled={!confirmRecipientCheck || creatingRecipient}
                      className="w-full py-2 text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg disabled:opacity-50"
                    >
                      {creatingRecipient ? "Saving Recipient..." : "Create Transfer Recipient"}
                    </button>
                  </div>
                )}
              </div>

              {/* Initiate Outgoing Transfer */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-[#d99700]" />
                  Initiate Outgoing Transfer
                </h2>

                <form onSubmit={handleSubmitTransfer} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Verified Recipient
                    </label>
                    <select
                      value={transferRecipientId}
                      onChange={(e) => setTransferRecipientId(e.target.value)}
                      required
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">Select verified recipient</option>
                      {recipients.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.accountName} — {r.bankName} (••••{r.accountNumberLast4})
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedRecipientObj && (
                    <div className="text-[11px] bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 break-all">
                      Paystack Code: <span className="font-mono">{selectedRecipientObj.recipientCode}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Amount (NGN)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="100"
                        value={transferAmountNaira}
                        onChange={(e) => setTransferAmountNaira(e.target.value)}
                        required
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        placeholder="50000"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Operator Password Re-Auth
                      </label>
                      <input
                        type="password"
                        value={transferPassword}
                        onChange={(e) => setTransferPassword(e.target.value)}
                        required
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        placeholder="Verify admin password"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Transfer Narration / Audit Reason
                    </label>
                    <input
                      type="text"
                      value={transferReason}
                      onChange={(e) => setTransferReason(e.target.value)}
                      required
                      minLength={5}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      placeholder="Supplier settlement / refund payout reason"
                    />
                  </div>

                  <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={transferConfirmed}
                      onChange={(e) => setTransferConfirmed(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      I have reviewed the recipient, NGN amount, and audit reason and confirm this
                      payout request.
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={submittingTransfer || !transferConfirmed || !overview?.environment.transfersEnabled}
                    className="w-full py-2.5 text-xs font-bold bg-[#FFB200] hover:bg-[#e5a000] text-slate-900 rounded-lg disabled:opacity-50"
                  >
                    {!overview?.environment.transfersEnabled
                      ? "Enable Outgoing Transfers in Webhooks & Config First"
                      : submittingTransfer
                      ? "Submitting Transfer..."
                      : "Submit Transfer"}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* Transfer Ledger & Dual-Approval Queue */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Payout Transfers &amp; Dual-Approval Queue
              </h2>
            </div>

            {/* Mobile Transfer Cards (< lg) */}
            <div className="lg:hidden divide-y divide-slate-100">
              {loadingTransfers ? (
                <p className="p-8 text-center text-xs text-slate-500">Loading transfers...</p>
              ) : transfers.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500">
                  No outgoing transfer records yet.
                </p>
              ) : (
                transfers.map((tr) => {
                  const needsApproval = tr.status === "AWAITING_APPROVAL";
                  const canSecondApprove =
                    needsApproval &&
                    canPerformActions &&
                    tr.initiatedByEmail !== currentUser.email &&
                    tr.initiatedByUserId !== currentUser.userId;

                  return (
                    <div key={tr.id} className="p-4 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-900 break-all">
                          {tr.transferReference}
                        </span>
                        <span className="font-bold text-slate-900 shrink-0">
                          {fmtNaira(Number(tr.amountKobo) / 100)}
                        </span>
                      </div>
                      <p className="text-slate-800 font-medium">
                        {tr.recipient?.accountName} ({tr.recipient?.bankName})
                      </p>
                      <p className="text-[11px] text-slate-500">{tr.reason}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeClass(
                            tr.status
                          )}`}
                        >
                          {tr.status}
                        </span>
                        <div className="flex items-center gap-2">
                          {needsApproval && (
                            <button
                              onClick={() => {
                                setApprovalTarget(tr);
                                setApprovalDecision("APPROVE");
                                setApprovalPassword("");
                                setRejectionReason("");
                              }}
                              disabled={!canSecondApprove}
                              className="px-3 py-1.5 text-[11px] font-bold bg-[#FFB200] text-slate-900 rounded-md disabled:opacity-40"
                            >
                              {canSecondApprove ? "Review" : "2nd Admin"}
                            </button>
                          )}
                          {tr.paystackTransferCode && (
                            <button
                              onClick={() => handleSyncTransfer(tr.id)}
                              disabled={syncingTransferId === tr.id}
                              className="px-3 py-1.5 text-[11px] font-semibold bg-slate-100 rounded-md"
                            >
                              {syncingTransferId === tr.id ? "Syncing..." : "Sync"}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3 font-semibold">Transfer Ref</th>
                  <th className="p-3 font-semibold">Recipient</th>
                  <th className="p-3 font-semibold">Amount</th>
                  <th className="p-3 font-semibold">Initiated / Approved</th>
                  <th className="p-3 font-semibold">Status</th>
                  <th className="p-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingTransfers ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500">
                      Loading transfers...
                    </td>
                  </tr>
                ) : transfers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500">
                      No outgoing transfer records yet.
                    </td>
                  </tr>
                ) : (
                  transfers.map((tr) => {
                    const needsApproval = tr.status === "AWAITING_APPROVAL";
                    const canSecondApprove =
                      needsApproval &&
                      canPerformActions &&
                      tr.initiatedByEmail !== currentUser.email &&
                      tr.initiatedByUserId !== currentUser.userId;

                    return (
                      <tr key={tr.id}>
                        <td className="p-3 font-mono font-semibold text-slate-900">
                          {tr.transferReference}
                          <div className="text-[11px] font-sans text-slate-500">{tr.reason}</div>
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-800">
                            {tr.recipient?.accountName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {tr.recipient?.bankName} · ••••{tr.recipient?.accountNumberLast4}
                          </div>
                        </td>
                        <td className="p-3 font-bold text-slate-900">
                          {fmtNaira(Number(tr.amountKobo) / 100)}
                        </td>
                        <td className="p-3">
                          <div className="text-slate-700">By: {tr.initiatedByEmail}</div>
                          {tr.approvedByEmail && (
                            <div className="text-[11px] text-slate-500">
                              Reviewed by: {tr.approvedByEmail}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-400">{fmtDate(tr.createdAt)}</div>
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeClass(
                              tr.status
                            )}`}
                          >
                            {tr.status}
                          </span>
                        </td>
                        <td className="p-3 text-right space-x-2 whitespace-nowrap">
                          {needsApproval && (
                            <button
                              onClick={() => {
                                setApprovalTarget(tr);
                                setApprovalDecision("APPROVE");
                                setApprovalPassword("");
                                setRejectionReason("");
                              }}
                              disabled={!canSecondApprove}
                              title={
                                canSecondApprove
                                  ? "Review & approve transfer"
                                  : "Requires a different financial administrator"
                              }
                              className="px-2.5 py-1 text-[11px] font-bold bg-[#FFB200] hover:bg-[#e5a000] text-slate-900 rounded-md disabled:opacity-40"
                            >
                              {canSecondApprove ? "Review / Approve" : "Awaiting 2nd Admin"}
                            </button>
                          )}
                          {tr.paystackTransferCode && (
                            <button
                              onClick={() => handleSyncTransfer(tr.id)}
                              disabled={syncingTransferId === tr.id}
                              className="px-2.5 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 rounded-md"
                            >
                              {syncingTransferId === tr.id ? "Syncing..." : "Sync"}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: WEBHOOKS & CONFIG */}
      {activeTab === "settings" && (
        <div className="space-y-6">
          {loadingSettings && !opsSettings ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
              Loading configuration &amp; audit logs...
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Environment Key Hygiene Status (Masked Only) */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    Paystack &amp; SMTP Environment Health (Read-Only)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Secret credentials are never editable or viewable via browser requests. Configure
                    them solely in Cloudflare Workers Secrets / `.env` environment variables.
                  </p>
                  {envStatus && (
                    <div className="space-y-2 text-xs pt-2">
                      <div className="flex flex-wrap justify-between gap-2 p-2.5 bg-slate-50 rounded-lg">
                        <span className="font-semibold text-slate-600">PAYSTACK_ENV Mode</span>
                        <span className="font-mono font-bold uppercase text-slate-900">
                          {envStatus.mode}
                        </span>
                      </div>
                      <div className="flex flex-wrap justify-between gap-2 p-2.5 bg-slate-50 rounded-lg">
                        <span className="font-semibold text-slate-600">Public Key</span>
                        <span className="font-mono text-slate-800 break-all">
                          {envStatus.publicKeyStatus || "Not set"}
                        </span>
                      </div>
                      <div className="flex flex-wrap justify-between gap-2 p-2.5 bg-slate-50 rounded-lg">
                        <span className="font-semibold text-slate-600">Secret Key</span>
                        <span className="font-mono text-slate-800 break-all">
                          {envStatus.secretKeyStatus || "Not set"}
                        </span>
                      </div>
                      <div className="flex flex-wrap justify-between gap-2 p-2.5 bg-slate-50 rounded-lg">
                        <span className="font-semibold text-slate-600">Webhook Secret</span>
                        <span className="font-mono text-slate-800 break-all">
                          {envStatus.webhookSecretStatus || "Falls back to Secret Key"}
                        </span>
                      </div>
                      <div className="flex flex-wrap justify-between items-center p-2.5 bg-slate-50 rounded-lg gap-2">
                        <span className="font-semibold text-slate-600">Zoho Email Delivery</span>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-semibold ${
                              envStatus.smtpConfigured ? "text-emerald-700" : "text-amber-700"
                            }`}
                          >
                            {envStatus.emailProvider === "zeptomail"
                              ? "Configured (Zoho ZeptoMail API)"
                              : envStatus.emailProvider === "resend"
                              ? "Configured (Resend API)"
                              : envStatus.smtpConfigured
                              ? "Configured (Zoho Mail SMTP)"
                              : "Pending ZEPTOMAIL_TOKEN or SMTP_PASS"}
                          </span>
                          {canPerformActions && (
                            <button
                              type="button"
                              onClick={handleSendTestEmail}
                              disabled={sendingTestEmail}
                              className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 disabled:opacity-50 transition-colors"
                            >
                              {sendingTestEmail ? "Sending..." : "Send Test Email"}
                            </button>
                          )}
                        </div>
                      </div>
                      {envStatus.emailFrom && (
                        <div className="flex flex-wrap justify-between gap-2 p-2.5 bg-slate-50 rounded-lg">
                          <span className="font-semibold text-slate-600">Sender / Alerts Email</span>
                          <span className="font-mono text-slate-800 break-all">{envStatus.emailFrom}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Operational Controls */}
                {opsSettings && (
                  <form
                    onSubmit={handleSaveSettings}
                    className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
                  >
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Settings className="w-4 h-4 text-[#d99700]" />
                      Operational Payment &amp; Payout Guardrails
                    </h2>

                    <div className="space-y-2.5 text-xs">
                      <label className="flex items-center justify-between p-2.5 border border-slate-200 rounded-lg cursor-pointer">
                        <span className="font-semibold text-slate-800">
                          Enable Paystack Customer Checkout
                        </span>
                        <input
                          type="checkbox"
                          disabled={!canPerformActions}
                          checked={Boolean(opsSettings.checkoutEnabled)}
                          onChange={(e) =>
                            setOpsSettings({ ...opsSettings, checkoutEnabled: e.target.checked })
                          }
                        />
                      </label>

                      <label className="flex items-center justify-between p-2.5 border border-slate-200 rounded-lg cursor-pointer">
                        <span className="font-semibold text-slate-800">
                          Enable Admin Refund Initiation
                        </span>
                        <input
                          type="checkbox"
                          disabled={!canPerformActions}
                          checked={Boolean(opsSettings.refundsEnabled)}
                          onChange={(e) =>
                            setOpsSettings({ ...opsSettings, refundsEnabled: e.target.checked })
                          }
                        />
                      </label>

                      <label className="flex items-center justify-between p-2.5 border border-amber-200 bg-amber-50/40 rounded-lg cursor-pointer">
                        <div>
                          <span className="font-semibold text-slate-900 block">
                            Enable Outgoing Transfers (Disabled by Default)
                          </span>
                          <span className="text-[11px] text-slate-500">
                            Only enable after Paystack Transfers activation &amp; NUBAN check.
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          disabled={!canPerformActions}
                          checked={Boolean(opsSettings.transfersEnabled)}
                          onChange={(e) =>
                            setOpsSettings({ ...opsSettings, transfersEnabled: e.target.checked })
                          }
                        />
                      </label>

                      <label className="flex items-center justify-between p-2.5 border border-slate-200 rounded-lg cursor-pointer">
                        <span className="font-semibold text-slate-800">
                          Customer &amp; Admin Email Alerts (Zoho SMTP)
                        </span>
                        <input
                          type="checkbox"
                          disabled={!canPerformActions}
                          checked={Boolean(opsSettings.notifyCustomerEmails)}
                          onChange={(e) =>
                            setOpsSettings({
                              ...opsSettings,
                              notifyCustomerEmails: e.target.checked,
                              notifyAdminEmails: e.target.checked,
                            })
                          }
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Single Transfer Limit (NGN)
                        </label>
                        <input
                          type="number"
                          disabled={!canPerformActions}
                          value={Math.round(Number(opsSettings.singleTransferLimitKobo || 0) / 100)}
                          onChange={(e) =>
                            setOpsSettings({
                              ...opsSettings,
                              singleTransferLimitKobo: Number(e.target.value) * 100,
                            })
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Dual-Approval Threshold (NGN)
                        </label>
                        <input
                          type="number"
                          disabled={!canPerformActions}
                          value={Math.round(
                            Number(opsSettings.dualApprovalThresholdKobo || 0) / 100
                          )}
                          onChange={(e) =>
                            setOpsSettings({
                              ...opsSettings,
                              dualApprovalThresholdKobo: Number(e.target.value) * 100,
                            })
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>

                    {canPerformActions && (
                      <button
                        type="submit"
                        disabled={savingSettings}
                        className="w-full py-2.5 text-xs font-bold bg-[#FFB200] hover:bg-[#e5a000] text-slate-900 rounded-lg disabled:opacity-50"
                      >
                        {savingSettings ? "Saving Controls..." : "Save Operational Guardrails"}
                      </button>
                    )}
                  </form>
                )}
              </div>

              {/* Webhook Event Log */}
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                <div className="p-4 border-b border-slate-200 flex items-center gap-2">
                  <Webhook className="w-4 h-4 text-[#d99700]" />
                  <h2 className="text-sm font-bold text-slate-900">
                    Paystack Webhook Event Ledger (Last 40)
                  </h2>
                </div>
                <div className="lg:hidden divide-y divide-slate-100 text-xs">
                  {webhookLogs.length === 0 ? (
                    <p className="p-6 text-center text-slate-400">No webhook events received yet.</p>
                  ) : (
                    webhookLogs.map((wh) => (
                      <div key={wh.id} className="p-4 space-y-1.5">
                        <p className="font-mono font-semibold text-slate-800 break-all">{wh.eventType}</p>
                        <p className="font-mono text-[11px] text-slate-500 break-all">{wh.reference || "—"}</p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                              wh.signatureValid
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-red-50 text-red-700 border-red-200"
                            }`}
                          >
                            {wh.signatureValid ? "HMAC VALID" : "INVALID"}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeClass(
                              wh.processingStatus
                            )}`}
                          >
                            {wh.processingStatus}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400">{fmtDate(wh.receivedAt)}</p>
                      </div>
                    ))
                  )}
                </div>
                <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="p-3 font-semibold">Event Type</th>
                      <th className="p-3 font-semibold">Reference</th>
                      <th className="p-3 font-semibold">Signature</th>
                      <th className="p-3 font-semibold">Processing Status</th>
                      <th className="p-3 font-semibold">Received At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {webhookLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-slate-400">
                          No webhook events received yet.
                        </td>
                      </tr>
                    ) : (
                      webhookLogs.map((wh) => (
                        <tr key={wh.id}>
                          <td className="p-3 font-mono font-semibold text-slate-800">
                            {wh.eventType}
                          </td>
                          <td className="p-3 font-mono text-slate-700">{wh.reference || "—"}</td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                                wh.signatureValid
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : "bg-red-50 text-red-700 border-red-200"
                              }`}
                            >
                              {wh.signatureValid ? "HMAC VALID" : "INVALID"}
                            </span>
                          </td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeClass(
                                wh.processingStatus
                              )}`}
                            >
                              {wh.processingStatus}
                            </span>
                          </td>
                          <td className="p-3 text-slate-500">{fmtDate(wh.receivedAt)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                </div>
              </div>

              {/* Financial Audit Log */}
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                <div className="p-4 border-b border-slate-200">
                  <h2 className="text-sm font-bold text-slate-900">
                    Financial Security Audit Trail (Last 40)
                  </h2>
                </div>
                <div className="lg:hidden divide-y divide-slate-100 text-xs">
                  {auditLogs.length === 0 ? (
                    <p className="p-6 text-center text-slate-400">No audit logs recorded yet.</p>
                  ) : (
                    auditLogs.map((log) => (
                      <div key={log.id} className="p-4 space-y-1">
                        <p className="font-semibold text-slate-900">{log.action}</p>
                        <p className="font-mono text-[11px] text-slate-600 break-all">
                          {log.entity} ({log.entityId || "—"})
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 break-all">
                          {log.details}
                        </p>
                        <p className="text-[11px] text-slate-400">{fmtDate(log.createdAt)}</p>
                      </div>
                    ))
                  )}
                </div>
                <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="p-3 font-semibold">Action</th>
                      <th className="p-3 font-semibold">Entity</th>
                      <th className="p-3 font-semibold">Details</th>
                      <th className="p-3 font-semibold">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-6 text-center text-slate-400">
                          No audit logs recorded yet.
                        </td>
                      </tr>
                    ) : (
                      auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="p-3 font-semibold text-slate-900">{log.action}</td>
                          <td className="p-3 font-mono text-slate-600">
                            {log.entity} ({log.entityId || "—"})
                          </td>
                          <td className="p-3 font-mono text-[11px] text-slate-500 max-w-md truncate">
                            {log.details}
                          </td>
                          <td className="p-3 text-slate-500">{fmtDate(log.createdAt)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* REFUND MODAL */}
      {refundModalTx && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Initiate Paystack Refund
              </h3>
              <button
                onClick={() => setRefundModalTx(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
              <p>
                <strong>Order:</strong> #{refundModalTx.order?.orderNumber} ({refundModalTx.order?.customerName})
              </p>
              <p>
                <strong>Reference:</strong>{" "}
                <span className="font-mono">{refundModalTx.reference}</span>
              </p>
              <p>
                <strong>Paid Amount:</strong>{" "}
                {fmtNaira(
                  refundModalTx.amountKobo
                    ? Number(refundModalTx.amountKobo) / 100
                    : refundModalTx.amount
                )}
              </p>
            </div>

            <form onSubmit={handleSubmitRefund} className="space-y-3 text-xs">
              <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
                <label className="flex-1 flex items-center gap-2 p-2.5 border border-slate-200 rounded-lg cursor-pointer">
                  <input
                    type="radio"
                    name="refundType"
                    checked={refundType === "FULL"}
                    onChange={() => setRefundType("FULL")}
                  />
                  <span className="font-semibold">Full Remaining Refund</span>
                </label>
                <label className="flex-1 flex items-center gap-2 p-2.5 border border-slate-200 rounded-lg cursor-pointer">
                  <input
                    type="radio"
                    name="refundType"
                    checked={refundType === "PARTIAL"}
                    onChange={() => setRefundType("PARTIAL")}
                  />
                  <span className="font-semibold">Partial Refund</span>
                </label>
              </div>

              {refundType === "PARTIAL" && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Partial Refund Amount (NGN)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    value={refundAmountNaira}
                    onChange={(e) => setRefundAmountNaira(e.target.value)}
                    required
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    placeholder="5000"
                  />
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Mandatory Refund Reason
                </label>
                <input
                  type="text"
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  required
                  minLength={5}
                  placeholder="Customer cancelled prior to dispatch / Damaged item return"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Customer-Facing Note (optional)
                </label>
                <input
                  type="text"
                  value={refundCustomerNote}
                  onChange={(e) => setRefundCustomerNote(e.target.value)}
                  placeholder="Refund sent back to original card/bank"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Internal Audit Note (optional)
                </label>
                <input
                  type="text"
                  value={refundAdminNote}
                  onChange={(e) => setRefundAdminNote(e.target.value)}
                  placeholder="Verified against warehouse return #..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <label className="flex items-start gap-2 p-2.5 bg-amber-50 border border-amber-200 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={refundConfirmed}
                  onChange={(e) => setRefundConfirmed(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-amber-900">
                  I confirm this Paystack refund request and understand it triggers a real reversal
                  against this transaction.
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRefundModalTx(null)}
                  className="px-4 py-2 font-semibold text-slate-600 bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!refundConfirmed || submittingRefund}
                  className="px-4 py-2 font-bold bg-[#FFB200] hover:bg-[#e5a000] text-slate-900 rounded-lg disabled:opacity-50"
                >
                  {submittingRefund ? "Processing..." : "Confirm & Submit Refund"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DUAL APPROVAL MODAL */}
      {approvalTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Second-Administrator Payout Approval
              </h3>
              <button
                onClick={() => setApprovalTarget(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
              <p>
                <strong>Reference:</strong>{" "}
                <span className="font-mono">{approvalTarget.transferReference}</span>
              </p>
              <p>
                <strong>Recipient:</strong> {approvalTarget.recipient?.accountName} (
                {approvalTarget.recipient?.bankName})
              </p>
              <p>
                <strong>Amount:</strong>{" "}
                <span className="font-bold text-slate-900">
                  {fmtNaira(Number(approvalTarget.amountKobo) / 100)}
                </span>
              </p>
              <p>
                <strong>Initiated By:</strong> {approvalTarget.initiatedByEmail}
              </p>
            </div>

            <form onSubmit={handleSubmitApproval} className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
                <label className="flex-1 flex items-center gap-2 p-2.5 border border-slate-200 rounded-lg cursor-pointer">
                  <input
                    type="radio"
                    name="approvalDecision"
                    checked={approvalDecision === "APPROVE"}
                    onChange={() => setApprovalDecision("APPROVE")}
                  />
                  <span className="font-bold text-emerald-700">Approve &amp; Dispatch</span>
                </label>
                <label className="flex-1 flex items-center gap-2 p-2.5 border border-slate-200 rounded-lg cursor-pointer">
                  <input
                    type="radio"
                    name="approvalDecision"
                    checked={approvalDecision === "REJECT"}
                    onChange={() => setApprovalDecision("REJECT")}
                  />
                  <span className="font-bold text-red-700">Reject</span>
                </label>
              </div>

              {approvalDecision === "REJECT" && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Rejection Reason
                  </label>
                  <input
                    type="text"
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    required
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    placeholder="Reason for rejecting payout"
                  />
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Approver Password Re-Authentication
                </label>
                <input
                  type="password"
                  value={approvalPassword}
                  onChange={(e) => setApprovalPassword(e.target.value)}
                  required
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  placeholder="Enter your admin password"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setApprovalTarget(null)}
                  className="px-4 py-2 font-semibold text-slate-600 bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingApproval}
                  className="px-4 py-2 font-bold bg-[#FFB200] hover:bg-[#e5a000] text-slate-900 rounded-lg disabled:opacity-50"
                >
                  {submittingApproval ? "Submitting..." : `Confirm ${approvalDecision}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
