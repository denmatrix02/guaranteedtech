import crypto from "crypto";

function getOrderTokenSecret(): string {
  return (
    process.env.ORDER_TOKEN_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    "guaranteedtech_dev_order_token_secret"
  );
}

/**
 * Generates an unpredictable random access token for guest order viewing (prevents IDOR).
 */
export function createOrderAccessToken(orderNumber: string): {
  rawToken: string;
  tokenHash: string;
} {
  const nonce = crypto.randomBytes(24).toString("hex");
  const signature = crypto
    .createHmac("sha256", getOrderTokenSecret())
    .update(`${orderNumber}:${nonce}`)
    .digest("hex");
  const rawToken = `${nonce}.${signature}`;
  const tokenHash = hashOrderAccessToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashOrderAccessToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
}

export function verifyOrderAccessToken(
  rawToken: string | null | undefined,
  expectedHash: string | null | undefined
): boolean {
  if (!rawToken || !expectedHash) return false;
  const computed = hashOrderAccessToken(rawToken);
  const a = Buffer.from(computed, "hex");
  const b = Buffer.from(expectedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function maskPhone(phone?: string | null): string {
  if (!phone) return "****";
  const clean = phone.trim();
  if (clean.length <= 4) return "****";
  return `${clean.slice(0, 4)}****${clean.slice(-3)}`;
}

export function maskEmail(email?: string | null): string {
  if (!email || !email.includes("@")) return "***";
  const [local, domain] = email.split("@");
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

export function maskAddress(address?: string | null): string {
  if (!address) return "Protected";
  if (address.length <= 10) return "***";
  return `${address.slice(0, 8)}... (Hidden for privacy)`;
}
