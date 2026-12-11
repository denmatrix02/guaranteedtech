import crypto from "crypto";
import { getPaystackServerConfig } from "@/lib/env";

const DEFAULT_MAX_TIMESTAMP_DRIFT_SECONDS = 300; // 5 minutes replay tolerance

export interface WebhookSignatureResult {
  valid: boolean;
  reason?: string;
  timestamp?: number;
  format: "paystack-signature" | "legacy-x-paystack-signature" | "none";
}

function constantTimeHexEqual(aHex: string, bHex: string): boolean {
  const cleanA = aHex.trim().toLowerCase();
  const cleanB = bHex.trim().toLowerCase();
  if (!cleanA || !cleanB || cleanA.length !== cleanB.length) return false;
  if (!/^[0-9a-f]+$/.test(cleanA) || !/^[0-9a-f]+$/.test(cleanB)) return false;

  const bufA = Buffer.from(cleanA, "hex");
  const bufB = Buffer.from(cleanB, "hex");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies incoming Paystack webhooks against the raw unparsed request body.
 *
 * Implements Paystack's current `Paystack-Signature: t=<ts>,v1=<key_id>:<sig>` header
 * using HMAC-SHA512 and `PAYSTACK_WEBHOOK_SECRET` (supporting key rotation via
 * multiple `v1` pairs and `PAYSTACK_WEBHOOK_SECRET_PREVIOUS`).
 */
export function verifyPaystackWebhookSignature(
  rawBody: string,
  headers: Headers,
  options?: {
    overrideWebhookSecret?: string;
    overridePreviousSecret?: string;
    overrideSecretKey?: string;
    nowSeconds?: number;
    maxDriftSeconds?: number;
  }
): WebhookSignatureResult {
  let webhookSecret = options?.overrideWebhookSecret ?? "";
  let previousSecret = options?.overridePreviousSecret;
  let apiSecretKey = options?.overrideSecretKey ?? "";

  if (!options?.overrideWebhookSecret || !options?.overrideSecretKey) {
    try {
      const cfg = getPaystackServerConfig();
      if (!options?.overrideWebhookSecret) {
        webhookSecret = cfg.webhookSecret;
        previousSecret = cfg.previousWebhookSecret;
      }
      if (!options?.overrideSecretKey) {
        apiSecretKey = cfg.secretKey;
      }
    } catch {
      if (!options?.overrideWebhookSecret) {
        webhookSecret = (
          process.env.PAYSTACK_WEBHOOK_SECRET ||
          process.env.PAYMENT_WEBHOOK_SECRET ||
          ""
        ).trim();
        previousSecret = (process.env.PAYSTACK_WEBHOOK_SECRET_PREVIOUS || "").trim() || undefined;
      }
      if (!options?.overrideSecretKey) {
        apiSecretKey = (process.env.PAYSTACK_SECRET_KEY || "").trim();
      }
    }
  }

  const modernHeader = headers.get("paystack-signature");
  if (!modernHeader) {
    const legacyHeader = headers.get("x-paystack-signature");
    if (!legacyHeader) {
      return {
        valid: false,
        reason: "Missing required Paystack-Signature header.",
        format: "none",
      };
    }

    if (!apiSecretKey) {
      return {
        valid: false,
        reason: "Server PAYSTACK_SECRET_KEY is not configured for legacy webhook signature verification.",
        format: "legacy-x-paystack-signature",
      };
    }

    const expectedLegacy = crypto
      .createHmac("sha512", apiSecretKey)
      .update(rawBody, "utf8")
      .digest("hex");

    if (constantTimeHexEqual(expectedLegacy, legacyHeader)) {
      return {
        valid: true,
        format: "legacy-x-paystack-signature",
      };
    }

    return {
      valid: false,
      reason: "Legacy x-paystack-signature mismatch.",
      format: "legacy-x-paystack-signature",
    };
  }

  if (!webhookSecret) {
    return {
      valid: false,
      reason: "Server PAYSTACK_WEBHOOK_SECRET is not configured.",
      format: "paystack-signature",
    };
  }

  // Parse Paystack-Signature: t=<timestamp>,v1=<whk_...>:<hmac_hex>
  const parts = modernHeader.split(",").map((p) => p.trim()).filter(Boolean);
  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of parts) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();

    if (key === "t") {
      const parsed = Number(val);
      if (Number.isFinite(parsed) && parsed > 0) {
        timestamp = parsed;
      }
    } else if (key === "v1") {
      // val may be "<key_id>:<128-char-hex>" or direct hex signature
      const colonIdx = val.indexOf(":");
      const sigHex = colonIdx >= 0 ? val.slice(colonIdx + 1).trim() : val;
      if (sigHex) signatures.push(sigHex);
    }
  }

  if (!timestamp || signatures.length === 0) {
    return {
      valid: false,
      reason: "Malformed Paystack-Signature header.",
      format: "paystack-signature",
    };
  }

  const nowSec = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const maxDrift = options?.maxDriftSeconds ?? DEFAULT_MAX_TIMESTAMP_DRIFT_SECONDS;
  if (Math.abs(nowSec - timestamp) > maxDrift) {
    return {
      valid: false,
      reason: "Webhook timestamp outside acceptable replay window.",
      timestamp,
      format: "paystack-signature",
    };
  }

  const activeSecrets = [webhookSecret, previousSecret].filter(Boolean) as string[];
  const signedPayload = `${timestamp}.${rawBody}`;

  for (const secret of activeSecrets) {
    const expectedTimestamped = crypto
      .createHmac("sha512", secret)
      .update(signedPayload, "utf8")
      .digest("hex");

    const expectedRawOnly = crypto
      .createHmac("sha512", secret)
      .update(rawBody, "utf8")
      .digest("hex");

    for (const candidateSig of signatures) {
      if (
        constantTimeHexEqual(expectedTimestamped, candidateSig) ||
        constantTimeHexEqual(expectedRawOnly, candidateSig)
      ) {
        return {
          valid: true,
          timestamp,
          format: "paystack-signature",
        };
      }
    }
  }

  return {
    valid: false,
    reason: "Webhook cryptographic signature mismatch.",
    timestamp,
    format: "paystack-signature",
  };
}

/**
 * Strips sensitive payment/card/identity properties before storing webhook audit records.
 */
export function sanitizeWebhookPayload(parsed: any): string {
  try {
    const clone = JSON.parse(JSON.stringify(parsed));
    if (clone?.data?.authorization) {
      delete clone.data.authorization.authorization_code;
      delete clone.data.authorization.bin;
      delete clone.data.authorization.signature;
    }
    if (clone?.data?.recipient?.details) {
      const acct = clone.data.recipient.details.account_number;
      if (typeof acct === "string" && acct.length > 4) {
        clone.data.recipient.details.account_number = `******${acct.slice(-4)}`;
      }
    }
    if (clone?.data?.customer?.bvn) {
      delete clone.data.customer.bvn;
    }
    return JSON.stringify(clone);
  } catch {
    return "{}";
  }
}
