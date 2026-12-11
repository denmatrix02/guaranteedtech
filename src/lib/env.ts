/**
 * Server-side environment and Paystack configuration validation.
 * Validated dynamically at request time (never breaking static Next.js build).
 * Never exposes or logs full secret keys.
 */

export type PaystackEnvironmentMode = "test" | "live";

export interface PaystackServerConfig {
  mode: PaystackEnvironmentMode;
  publicKey: string;
  secretKey: string;
  webhookSecret: string;
  previousWebhookSecret?: string;
  baseUrl: string;
  siteUrl: string;
}

const SAMPLE_KEY_MARKERS = ["sample", "placeholder", "your_key_here", "changeme"];

function isPlaceholderKey(val?: string | null): boolean {
  if (!val) return true;
  const lower = val.trim().toLowerCase();
  if (!lower) return true;
  return SAMPLE_KEY_MARKERS.some((marker) => lower.includes(marker));
}

export function getPaystackMode(): PaystackEnvironmentMode {
  const raw = (process.env.PAYSTACK_ENV || "test").trim().toLowerCase();
  return raw === "live" ? "live" : "test";
}

export function getPublicPaystackConfig(): {
  mode: PaystackEnvironmentMode;
  publicKey: string | null;
  configured: boolean;
} {
  const mode = getPaystackMode();
  const runtimePk = (process.env.PAYSTACK_PUBLIC_KEY || "").trim();
  const buildPk = (process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY || "").trim();
  const pk = !isPlaceholderKey(runtimePk) ? runtimePk : buildPk;

  if (isPlaceholderKey(pk)) {
    return { mode, publicKey: null, configured: false };
  }

  if (mode === "test" && pk.startsWith("pk_live_")) {
    return { mode, publicKey: null, configured: false };
  }
  if (mode === "live" && pk.startsWith("pk_test_")) {
    return { mode, publicKey: null, configured: false };
  }

  return { mode, publicKey: pk, configured: true };
}

/**
 * Validates and returns server-only Paystack credentials.
 * Enforces strict test vs live separation.
 */
export function getPaystackServerConfig(): PaystackServerConfig {
  const mode = getPaystackMode();
  const runtimePk = (process.env.PAYSTACK_PUBLIC_KEY || "").trim();
  const buildPk = (process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY || "").trim();
  const publicKey = !isPlaceholderKey(runtimePk) ? runtimePk : buildPk;
  const secretKey = (process.env.PAYSTACK_SECRET_KEY || "").trim();
  const webhookSecret = (
    process.env.PAYSTACK_WEBHOOK_SECRET ||
    process.env.PAYMENT_WEBHOOK_SECRET ||
    ""
  ).trim();
  const previousWebhookSecret = (process.env.PAYSTACK_WEBHOOK_SECRET_PREVIOUS || "").trim() || undefined;
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXTAUTH_URL ||
    "https://www.guaranteedtech.org"
  )
    .trim()
    .replace(/\/+$/, "");

  if (isPlaceholderKey(secretKey)) {
    throw new Error(
      `Paystack ${mode.toUpperCase()} secret key is not configured. Set PAYSTACK_SECRET_KEY in your environment variables.`
    );
  }

  // Enforce strict test vs live key hygiene
  if (mode === "test") {
    if (secretKey.startsWith("sk_live_") || publicKey.startsWith("pk_live_")) {
      throw new Error(
        "Environment mismatch: Live Paystack keys cannot be used when PAYSTACK_ENV is set to 'test'."
      );
    }
    if (!secretKey.startsWith("sk_test_")) {
      throw new Error("Invalid test secret key format: expected sk_test_ prefix.");
    }
  } else {
    if (secretKey.startsWith("sk_test_") || publicKey.startsWith("pk_test_")) {
      throw new Error(
        "Environment mismatch: Test Paystack keys cannot be used when PAYSTACK_ENV is set to 'live'."
      );
    }
    if (!secretKey.startsWith("sk_live_")) {
      throw new Error("Invalid live secret key format: expected sk_live_ prefix.");
    }
  }

  if (publicKey && !isPlaceholderKey(publicKey)) {
    const expectedPkPrefix = mode === "live" ? "pk_live_" : "pk_test_";
    if (!publicKey.startsWith(expectedPkPrefix)) {
      throw new Error(
        `Paystack public/secret key mode mismatch for '${mode}' environment.`
      );
    }
  }

  return {
    mode,
    publicKey,
    secretKey,
    webhookSecret: isPlaceholderKey(webhookSecret) ? "" : webhookSecret,
    previousWebhookSecret: isPlaceholderKey(previousWebhookSecret) ? undefined : previousWebhookSecret,
    baseUrl: "https://api.paystack.co",
    siteUrl,
  };
}

export function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || "").trim();
  const port = parseInt(process.env.SMTP_PORT || "465", 10);
  const user = (process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASS || "").trim();
  const fromEmail = (
    process.env.EMAIL_FROM ||
    process.env.NEXT_PUBLIC_SUPPORT_EMAIL ||
    "support@guaranteedtech.org"
  ).trim();
  const adminAlertEmail = (
    process.env.ADMIN_ALERT_EMAIL ||
    fromEmail ||
    "support@guaranteedtech.org"
  ).trim();

  const configured = Boolean(host && user && pass && !isPlaceholderKey(pass));

  return {
    configured,
    host,
    port,
    secure: port === 465,
    user,
    pass,
    fromEmail,
    adminAlertEmail,
  };
}

export function maskSecretStatus(val?: string | null): string {
  if (!val || isPlaceholderKey(val)) return "Not Configured";
  const prefix = val.slice(0, 8);
  return `${prefix}**** (Configured)`;
}
