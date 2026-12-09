import { getPaystackServerConfig, PaystackEnvironmentMode } from "@/lib/env";

export interface PaystackApiResponse<T = any> {
  status: boolean;
  message: string;
  data: T;
}

export interface PaystackBank {
  id: number;
  name: string;
  slug: string;
  code: string;
  longcode: string;
  gateway: string | null;
  active: boolean;
  country: string;
  currency: string;
  type: string;
}

interface BankCacheState {
  banks: PaystackBank[];
  fetchedAt: number;
  mode: PaystackEnvironmentMode;
}

const globalBankCache = globalThis as unknown as {
  __gtPaystackBankCache?: BankCacheState;
};

const BANK_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

async function paystackRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT";
    body?: Record<string, any>;
    timeoutMs?: number;
  } = {}
): Promise<{ ok: boolean; statusCode: number; payload: PaystackApiResponse<T>; mode: PaystackEnvironmentMode }> {
  const config = getPaystackServerConfig();
  const url = `${config.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);

  try {
    const res = await fetch(url, {
      method: options.method || "GET",
      headers: {
        Authorization: `Bearer ${config.secretKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
      cache: "no-store",
    });

    const json = (await res.json().catch(() => ({
      status: false,
      message: "Invalid response received from payment provider.",
      data: null,
    }))) as PaystackApiResponse<T>;

    return {
      ok: res.ok && Boolean(json?.status),
      statusCode: res.status,
      payload: json,
      mode: config.mode,
    };
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new Error("Payment gateway request timed out. Please verify transaction status before retrying.");
    }
    throw new Error("Unable to reach Paystack gateway at this time.");
  } finally {
    clearTimeout(timeout);
  }
}

export async function initializePaystackTransaction(params: {
  email: string;
  amountKobo: bigint | number;
  reference: string;
  callbackUrl: string;
  channels?: string[];
  metadata?: Record<string, any>;
}) {
  const amountInt = typeof params.amountKobo === "bigint" ? Number(params.amountKobo) : Math.round(params.amountKobo);
  if (!Number.isSafeInteger(amountInt) || amountInt <= 0) {
    throw new Error("Transaction amount in kobo must be a positive safe integer.");
  }

  return paystackRequest<{
    authorization_url: string;
    access_code: string;
    reference: string;
  }>("/transaction/initialize", {
    method: "POST",
    body: {
      email: params.email,
      amount: amountInt,
      currency: "NGN",
      reference: params.reference,
      callback_url: params.callbackUrl,
      ...(params.channels && params.channels.length > 0 ? { channels: params.channels } : {}),
      metadata: params.metadata || {},
    },
  });
}

export async function verifyPaystackTransaction(reference: string) {
  const cleanRef = encodeURIComponent(reference.trim());
  return paystackRequest<{
    id: number;
    domain: string;
    status: string;
    reference: string;
    amount: number;
    message: string | null;
    gateway_response: string;
    paid_at: string | null;
    created_at: string;
    channel: string;
    currency: string;
    metadata?: Record<string, any>;
    authorization?: {
      authorization_code: string;
      bin?: string;
      last4?: string;
      exp_month?: string;
      exp_year?: string;
      channel?: string;
      card_type?: string;
      bank?: string;
      country_code?: string;
      brand?: string;
      reusable?: boolean;
      signature?: string;
    };
    customer?: {
      id: number;
      email: string;
    };
  }>(`/transaction/verify/${cleanRef}`, { method: "GET" });
}

export async function chargePaystackAuthorization(params: {
  email: string;
  amountKobo: bigint | number;
  authorizationCode: string;
  reference: string;
  metadata?: Record<string, any>;
}) {
  const amountInt = typeof params.amountKobo === "bigint" ? Number(params.amountKobo) : Math.round(params.amountKobo);
  if (!Number.isSafeInteger(amountInt) || amountInt <= 0) {
    throw new Error("Charge amount in kobo must be a positive integer.");
  }

  return paystackRequest<any>("/transaction/charge_authorization", {
    method: "POST",
    body: {
      email: params.email,
      amount: amountInt,
      currency: "NGN",
      authorization_code: params.authorizationCode,
      reference: params.reference,
      metadata: params.metadata || {},
    },
  });
}

export async function listNigerianBanks(forceRefresh = false): Promise<{
  banks: PaystackBank[];
  cached: boolean;
  mode: PaystackEnvironmentMode;
}> {
  const config = getPaystackServerConfig();
  const cached = globalBankCache.__gtPaystackBankCache;

  if (
    !forceRefresh &&
    cached &&
    cached.mode === config.mode &&
    Date.now() - cached.fetchedAt < BANK_CACHE_TTL_MS &&
    cached.banks.length > 0
  ) {
    return { banks: cached.banks, cached: true, mode: config.mode };
  }

  // Paginated fetch across Nigeria NGN banks
  const collected: PaystackBank[] = [];
  let nextCursor: string | null = null;
  let pageGuard = 0;

  while (pageGuard < 10) {
    pageGuard += 1;
    const query = new URLSearchParams({
      country: "nigeria",
      currency: "NGN",
      use_cursor: "true",
      perPage: "100",
    });
    if (nextCursor) query.set("next", nextCursor);

    const res = await paystackRequest<PaystackBank[]>(`/bank?${query.toString()}`, {
      method: "GET",
    });

    if (!res.ok || !Array.isArray(res.payload.data)) {
      if (collected.length > 0) break;
      throw new Error(res.payload?.message || "Failed to retrieve bank directory from Paystack.");
    }

    for (const bank of res.payload.data) {
      if (bank.active !== false) {
        collected.push(bank);
      }
    }

    const meta = (res.payload as any).meta;
    if (meta?.next) {
      nextCursor = meta.next;
    } else {
      break;
    }
  }

  const deduped = Array.from(new Map(collected.map((b) => [b.code, b])).values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  globalBankCache.__gtPaystackBankCache = {
    banks: deduped,
    fetchedAt: Date.now(),
    mode: config.mode,
  };

  return { banks: deduped, cached: false, mode: config.mode };
}

export async function resolveBankAccount(accountNumber: string, bankCode: string) {
  const cleanAcct = accountNumber.replace(/\D/g, "");
  if (cleanAcct.length !== 10) {
    throw new Error("Nigerian NUBAN account number must be exactly 10 digits.");
  }
  if (!bankCode.trim()) {
    throw new Error("Valid bank code is required.");
  }

  const query = new URLSearchParams({
    account_number: cleanAcct,
    bank_code: bankCode.trim(),
  });

  return paystackRequest<{
    account_number: string;
    account_name: string;
    bank_id: number;
  }>(`/bank/resolve?${query.toString()}`, { method: "GET" });
}

export async function createPaystackTransferRecipient(params: {
  name: string;
  accountNumber: string;
  bankCode: string;
}) {
  return paystackRequest<{
    active: boolean;
    recipient_code: string;
    type: string;
    currency: string;
    name: string;
    details: {
      account_number: string;
      account_name: string | null;
      bank_code: string;
      bank_name: string;
    };
  }>("/transferrecipient", {
    method: "POST",
    body: {
      type: "nuban",
      name: params.name.trim(),
      account_number: params.accountNumber.replace(/\D/g, ""),
      bank_code: params.bankCode.trim(),
      currency: "NGN",
    },
  });
}

export async function initiatePaystackTransfer(params: {
  amountKobo: bigint | number;
  recipientCode: string;
  reference: string;
  reason: string;
}) {
  const amountInt = typeof params.amountKobo === "bigint" ? Number(params.amountKobo) : Math.round(params.amountKobo);
  if (!Number.isSafeInteger(amountInt) || amountInt <= 0) {
    throw new Error("Transfer amount in kobo must be a positive safe integer.");
  }

  return paystackRequest<{
    transfer_code: string;
    reference: string;
    status: string;
    amount: number;
    currency: string;
    reason: string;
  }>("/transfer", {
    method: "POST",
    body: {
      source: "balance",
      amount: amountInt,
      recipient: params.recipientCode,
      reference: params.reference,
      reason: params.reason.trim().slice(0, 100),
      currency: "NGN",
    },
  });
}

export async function fetchPaystackTransfer(idOrCode: string) {
  return paystackRequest<{
    transfer_code: string;
    reference: string;
    status: string;
    amount: number;
    fee_charged?: number;
    currency: string;
    reason: string;
  }>(`/transfer/${encodeURIComponent(idOrCode.trim())}`, { method: "GET" });
}

export async function createPaystackRefund(params: {
  transactionReference: string;
  amountKobo?: bigint | number;
  customerNote?: string;
  merchantNote?: string;
}) {
  const body: Record<string, any> = {
    transaction: params.transactionReference.trim(),
  };

  if (params.amountKobo !== undefined) {
    const amountInt = typeof params.amountKobo === "bigint" ? Number(params.amountKobo) : Math.round(params.amountKobo);
    if (!Number.isSafeInteger(amountInt) || amountInt <= 0) {
      throw new Error("Refund amount in kobo must be a positive integer.");
    }
    body.amount = amountInt;
  }

  if (params.customerNote) body.customer_note = params.customerNote.slice(0, 200);
  if (params.merchantNote) body.merchant_note = params.merchantNote.slice(0, 200);

  return paystackRequest<{
    id: number;
    status: string;
    amount: number;
    currency: string;
    transaction_reference?: string;
  }>("/refund", {
    method: "POST",
    body,
  });
}

export async function fetchPaystackRefund(refundId: string | number) {
  return paystackRequest<{
    id: number;
    status: string;
    amount: number;
    currency: string;
  }>(`/refund/${encodeURIComponent(String(refundId))}`, { method: "GET" });
}
