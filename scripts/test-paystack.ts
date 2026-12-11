import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// Load .env manually if run directly via node
const envPath = path.resolve(process.cwd(), ".env");
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    let v = trimmed.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) {
      process.env[k] = v;
    }
  }
}

import prisma from "@/lib/prisma";
import { nairaToKobo, koboToNaira, formatKoboAsNaira } from "@/lib/money";
import { getEmailConfig, getPaystackServerConfig, getPaystackMode } from "@/lib/env";
import { verifyPaystackWebhookSignature } from "@/lib/paystack/webhook";
import {
  createOrderAccessToken,
  hashOrderAccessToken,
  verifyOrderAccessToken,
} from "@/lib/orderToken";
import {
  verifyAndFulfillPaystackPayment,
  applyWebhookRefundEvent,
} from "@/lib/paystack/fulfillment";

const BASE_URL = process.env.TEST_BASE_URL || "http://127.0.0.1:3199";

interface TestResult {
  name: string;
  passed: boolean;
  detail?: string;
}

const results: TestResult[] = [];

async function runCase(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    results.push({ name, passed: true });
    console.log(`PASS  ${name}`);
  } catch (err: any) {
    results.push({ name, passed: false, detail: err?.message || String(err) });
    console.error(`FAIL  ${name}: ${err?.message || err}`);
  }
}

function signPaystackBody(secret: string, timestampSec: number, rawBody: string, keyId = "whk_test_primary"): string {
  const digest = crypto
    .createHmac("sha512", secret)
    .update(`${timestampSec}.${rawBody}`)
    .digest("hex");
  return `t=${timestampSec},v1=${keyId}:${digest}`;
}

async function runUnitTests() {
  await runCase("money: integer kobo conversion precision", () => {
    assert.equal(nairaToKobo(100000), BigInt(10_000_000));
    assert.equal(nairaToKobo(1999.99), BigInt(199_999));
    assert.equal(koboToNaira(BigInt(10_000_000)), 100000);
    assert.ok(formatKoboAsNaira(BigInt(15000000)).includes("150,000"));
    assert.throws(() => nairaToKobo(-50), /Invalid NGN monetary amount/);
  });

  await runCase("env: rejects live key in test mode & test key in live mode", () => {
    const savedEnv = {
      PAYSTACK_ENV: process.env.PAYSTACK_ENV,
      PAYSTACK_SECRET_KEY: process.env.PAYSTACK_SECRET_KEY,
      PAYSTACK_PUBLIC_KEY: process.env.PAYSTACK_PUBLIC_KEY,
      NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY: process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY,
    };

    try {
      process.env.PAYSTACK_ENV = "test";
      process.env.PAYSTACK_SECRET_KEY = "sk_live_synthetic_forbidden";
      process.env.PAYSTACK_PUBLIC_KEY = "pk_test_synthetic";
      assert.throws(() => getPaystackServerConfig(), /Live Paystack keys cannot be used/);

      process.env.PAYSTACK_ENV = "live";
      process.env.PAYSTACK_SECRET_KEY = "sk_test_synthetic_forbidden";
      process.env.PAYSTACK_PUBLIC_KEY = "pk_live_synthetic";
      assert.throws(() => getPaystackServerConfig(), /Test Paystack keys cannot be used/);

      process.env.PAYSTACK_ENV = "test";
      process.env.PAYSTACK_SECRET_KEY = "sk_test_synthetic_valid_for_unit";
      process.env.PAYSTACK_PUBLIC_KEY = "pk_test_synthetic_valid_for_unit";
      const cfg = getPaystackServerConfig();
      assert.equal(cfg.mode, "test");
      assert.equal(getPaystackMode(), "test");
    } finally {
      Object.assign(process.env, savedEnv);
    }
  });

  await runCase("webhook: accepts valid Paystack-Signature HMAC-SHA512 over raw body", () => {
    const secret = "whsec_unit_test_secret_12345";
    const rawBody = JSON.stringify({ event: "charge.success", data: { reference: "GTC-UNIT-1", amount: 500000 } });
    const ts = 1_760_000_000;
    const headerVal = signPaystackBody(secret, ts, rawBody);
    const headers = new Headers({ "paystack-signature": headerVal });

    const verified = verifyPaystackWebhookSignature(rawBody, headers, {
      overrideWebhookSecret: secret,
      nowSeconds: ts + 10,
    });
    assert.equal(verified.valid, true);
    assert.equal(verified.format, "paystack-signature");
  });

  await runCase("webhook: rejects tampered payload, expired timestamp, and missing header", () => {
    const secret = "whsec_unit_test_secret_12345";
    const rawBody = JSON.stringify({ event: "charge.success", data: { reference: "GTC-UNIT-2", amount: 500000 } });
    const ts = 1_760_000_000;
    const headerVal = signPaystackBody(secret, ts, rawBody);

    const tampered = verifyPaystackWebhookSignature(
      rawBody.replace("500000", "100"),
      new Headers({ "paystack-signature": headerVal }),
      { overrideWebhookSecret: secret, nowSeconds: ts + 5 }
    );
    assert.equal(tampered.valid, false);

    const expired = verifyPaystackWebhookSignature(
      rawBody,
      new Headers({ "paystack-signature": headerVal }),
      { overrideWebhookSecret: secret, nowSeconds: ts + 600 }
    );
    assert.equal(expired.valid, false);
    assert.match(expired.reason || "", /replay window/i);

    const missing = verifyPaystackWebhookSignature(rawBody, new Headers(), {
      overrideWebhookSecret: secret,
    });
    assert.equal(missing.valid, false);
  });

  await runCase("webhook: supports key rotation via previous secret and multiple v1 values", () => {
    const prevSecret = "whsec_old_rotated_key";
    const newSecret = "whsec_new_active_key";
    const rawBody = JSON.stringify({ event: "refund.processed", data: { id: 99 } });
    const ts = 1_760_000_000;
    const sigPrev = crypto.createHmac("sha512", prevSecret).update(`${ts}.${rawBody}`).digest("hex");
    const sigFake = crypto.createHmac("sha512", "wrong_key").update(`${ts}.${rawBody}`).digest("hex");

    const res = verifyPaystackWebhookSignature(
      rawBody,
      new Headers({ "paystack-signature": `t=${ts},v1=whk_bad:${sigFake},v1=whk_prev:${sigPrev}` }),
      {
        overrideWebhookSecret: newSecret,
        overridePreviousSecret: prevSecret,
        nowSeconds: ts + 1,
      }
    );
    assert.equal(res.valid, true);
  });

  await runCase("orderToken: unpredictable access token prevents IDOR forging", () => {
    const { rawToken, tokenHash } = createOrderAccessToken("GT-999999");
    assert.equal(hashOrderAccessToken(rawToken), tokenHash);
    assert.equal(verifyOrderAccessToken(rawToken, tokenHash), true);
    assert.equal(verifyOrderAccessToken(`${rawToken}tamper`, tokenHash), false);
    assert.equal(verifyOrderAccessToken(null, tokenHash), false);
  });

  await runCase("webhook: accepts valid legacy x-paystack-signature when Paystack-Signature is absent", () => {
    const secretKey = "sk_test_legacy_webhook_unit_key";
    const rawBody = JSON.stringify({ event: "charge.success", data: { reference: "GTC-LEGACY-1", amount: 250000 } });
    const legacySig = crypto.createHmac("sha512", secretKey).update(rawBody, "utf8").digest("hex");

    const res = verifyPaystackWebhookSignature(
      rawBody,
      new Headers({ "x-paystack-signature": legacySig }),
      { overrideSecretKey: secretKey }
    );
    assert.equal(res.valid, true);
    assert.equal(res.format, "legacy-x-paystack-signature");
  });

  await runCase("webhook: rejects tampered legacy x-paystack-signature and prevents modern-to-legacy downgrade", () => {
    const secretKey = "sk_test_legacy_webhook_unit_key";
    const webhookSecret = "whsec_modern_unit_secret";
    const rawBody = JSON.stringify({ event: "charge.success", data: { reference: "GTC-LEGACY-2", amount: 250000 } });
    const validLegacySig = crypto.createHmac("sha512", secretKey).update(rawBody, "utf8").digest("hex");

    const tamperedLegacy = verifyPaystackWebhookSignature(
      rawBody.replace("250000", "100"),
      new Headers({ "x-paystack-signature": validLegacySig }),
      { overrideSecretKey: secretKey }
    );
    assert.equal(tamperedLegacy.valid, false);
    assert.equal(tamperedLegacy.format, "legacy-x-paystack-signature");

    // Even if x-paystack-signature is valid, an invalid Paystack-Signature header must be rejected (no downgrade)
    const downgradeAttempt = verifyPaystackWebhookSignature(
      rawBody,
      new Headers({
        "paystack-signature": "t=1760000000,v1=whk_bad:deadbeef",
        "x-paystack-signature": validLegacySig,
      }),
      {
        overrideWebhookSecret: webhookSecret,
        overrideSecretKey: secretKey,
        nowSeconds: 1_760_000_005,
      }
    );
    assert.equal(downgradeAttempt.valid, false);
    assert.equal(downgradeAttempt.format, "paystack-signature");
  });

  await runCase("email: selects ZeptoMail > Resend > SMTP priority and ignores placeholder secrets", () => {
    const saved = {
      ZEPTOMAIL_TOKEN: process.env.ZEPTOMAIL_TOKEN,
      RESEND_API_KEY: process.env.RESEND_API_KEY,
      SMTP_HOST: process.env.SMTP_HOST,
      SMTP_PORT: process.env.SMTP_PORT,
      SMTP_USER: process.env.SMTP_USER,
      SMTP_PASS: process.env.SMTP_PASS,
      EMAIL_FROM: process.env.EMAIL_FROM,
      ADMIN_ALERT_EMAIL: process.env.ADMIN_ALERT_EMAIL,
    };

    try {
      process.env.ZEPTOMAIL_TOKEN = "your_key_here";
      process.env.RESEND_API_KEY = "sample_resend";
      process.env.SMTP_HOST = "smtp.zoho.com";
      process.env.SMTP_PORT = "465";
      process.env.SMTP_USER = "support@guaranteedtech.org";
      process.env.SMTP_PASS = "placeholder_pass";
      assert.equal(getEmailConfig().provider, "none");
      assert.equal(getEmailConfig().configured, false);

      process.env.SMTP_PASS = "real_smtp_app_pw";
      assert.equal(getEmailConfig().provider, "smtp");
      assert.equal(getEmailConfig().smtp.secure, true);

      process.env.RESEND_API_KEY = "re_unit_test_123";
      assert.equal(getEmailConfig().provider, "resend");

      process.env.ZEPTOMAIL_TOKEN = "Zoho-enczapikey wSsVR60u_test_token";
      const zeptoCfg = getEmailConfig();
      assert.equal(zeptoCfg.provider, "zeptomail");
      assert.equal(zeptoCfg.zeptoMailToken, "wSsVR60u_test_token");
      assert.equal(zeptoCfg.configured, true);
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
}

async function runDbIntegrationTests() {
  const tag = `TST${Date.now().toString(36).toUpperCase()}`;
  const createdIds = {
    brandId: "",
    categoryId: "",
    productId: "",
    orderIds: [] as string[],
  };

  try {
    let brand: any = null;
    let category: any = null;
    let product: any = null;

    await runCase("db: connect and provision ephemeral test catalog fixture", async () => {
      let lastErr: any;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          await prisma.$queryRawUnsafe("SELECT 1");
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
      if (lastErr) throw lastErr;

      brand = await prisma.brand.create({
        data: { name: `TestBrand-${tag}`, slug: `test-brand-${tag.toLowerCase()}` },
      });
      createdIds.brandId = brand.id;

      category = await prisma.category.create({
        data: { name: `TestCat-${tag}`, slug: `test-cat-${tag.toLowerCase()}` },
      });
      createdIds.categoryId = category.id;

      product = await prisma.product.create({
        data: {
          name: `Paystack Test Laptop ${tag}`,
          slug: `paystack-test-laptop-${tag.toLowerCase()}`,
          sku: `SKU-${tag}`,
          brandId: brand.id,
          categoryId: category.id,
          basePrice: 120000,
          stockQuantity: 3,
          availabilityStatus: "IN_STOCK",
        },
      });
      createdIds.productId = product.id;
    });

    if (!product) return;

    // 1. Fulfill order cleanly + idempotent second call
    await runCase("db: verifyAndFulfillPaystackPayment commits stock once & stays idempotent on replay", async () => {
      const orderNum = `GT-${tag}-01`;
      const ref = `GTC-${orderNum}-OK`;
      const unitKobo = BigInt(12_000_000);
      const totalKobo = unitKobo * BigInt(2);
      const order = await prisma.order.create({
        data: {
          orderNumber: orderNum,
          customerName: "Ada Lovelace",
          customerEmail: "ada-test@example.com",
          customerPhone: "08000000000",
          deliveryState: "Lagos",
          deliveryCity: "Ikeja",
          deliveryAddress: "12 Test Way, Ikeja",
          deliveryMode: "HOME_DELIVERY",
          status: "PENDING_PAYMENT",
          paymentStatus: "PENDING",
          paymentMethod: "PAYSTACK",
          currency: "NGN",
          subtotal: 240000,
          deliveryFee: 0,
          totalAmount: 240000,
          subtotalKobo: totalKobo,
          deliveryFeeKobo: BigInt(0),
          discountTotalKobo: BigInt(0),
          totalAmountKobo: totalKobo,
          items: {
            create: [
              {
                productId: product.id,
                productName: product.name,
                quantity: 2,
                unitPrice: 120000,
                totalPrice: 240000,
                unitPriceKobo: unitKobo,
                totalPriceKobo: totalKobo,
              },
            ],
          },
          payments: {
            create: {
              reference: ref,
              gateway: "PAYSTACK",
              amount: 240000,
              amountKobo: totalKobo,
              currency: "NGN",
              environment: "test",
              status: "PENDING",
            },
          },
          reservations: {
            create: {
              productId: product.id,
              quantity: 2,
              status: "ACTIVE",
              expiresAt: new Date(Date.now() + 15 * 60 * 1000),
            },
          },
        },
      });
      createdIds.orderIds.push(order.id);

      const gatewayPayload = {
        id: Math.floor(Math.random() * 1_000_000_000),
        reference: ref,
        status: "success",
        amount: Number(totalKobo),
        currency: "NGN",
        domain: "test",
        channel: "card",
        gateway_response: "Successful",
        paid_at: new Date().toISOString(),
      };

      const first = await verifyAndFulfillPaystackPayment({
        reference: ref,
        source: "CALLBACK",
        verifiedGatewayData: gatewayPayload,
      });
      assert.equal(first.success, true);
      assert.equal(first.alreadyFulfilled, false);
      assert.equal(first.orderStatus, "PAYMENT_CONFIRMED");

      const prodAfterFirst = await prisma.product.findUnique({ where: { id: product.id } });
      assert.equal(prodAfterFirst?.stockQuantity, 1);

      // Duplicate replay via webhook must not double-decrement stock
      const second = await verifyAndFulfillPaystackPayment({
        reference: ref,
        source: "WEBHOOK",
        verifiedGatewayData: gatewayPayload,
      });
      assert.equal(second.alreadyFulfilled, true);
      const prodAfterSecond = await prisma.product.findUnique({ where: { id: product.id } });
      assert.equal(prodAfterSecond?.stockQuantity, 1);

      // Apply webhook refund event cleanly
      const paymentTx = await prisma.paymentTransaction.findUnique({ where: { reference: ref } });
      const rf = await prisma.refundTransaction.create({
        data: {
          orderId: order.id,
          paymentTransactionId: paymentTx!.id,
          refundReference: `RF-${tag}-1`,
          paystackRefundId: `PS-RF-${tag}-1`,
          amountKobo: totalKobo,
          currency: "NGN",
          status: "PENDING",
          reason: "Test full refund reconciliation",
        },
      });
      await applyWebhookRefundEvent("refund.processed", {
        id: rf.paystackRefundId,
        merchant_note: rf.refundReference,
        status: "processed",
      });
      const updatedOrder = await prisma.order.findUnique({ where: { id: order.id } });
      assert.equal(updatedOrder?.paymentStatus, "REFUNDED");
      assert.equal(updatedOrder?.status, "RETURNED");
    });

    // 2. Amount mismatch + Stock conflict test
    await runCase("db: rejects amount mismatch and flags ON_HOLD_STOCK_CONFLICT when last item oversold", async () => {
      const orderNum = `GT-${tag}-02`;
      const refMismatch = `GTC-${orderNum}-BADAMT`;
      const totalKobo = BigInt(12_000_000);
      const orderMismatch = await prisma.order.create({
        data: {
          orderNumber: orderNum,
          customerName: "Grace Hopper",
          customerEmail: "grace-test@example.com",
          customerPhone: "08000000001",
          deliveryState: "Abia",
          deliveryCity: "Aba",
          deliveryAddress: "10 Azikiwe Rd",
          deliveryMode: "GIG_PICKUP",
          status: "PENDING_PAYMENT",
          paymentStatus: "PENDING",
          paymentMethod: "PAYSTACK",
          currency: "NGN",
          subtotal: 120000,
          deliveryFee: 0,
          totalAmount: 120000,
          subtotalKobo: totalKobo,
          deliveryFeeKobo: BigInt(0),
          discountTotalKobo: BigInt(0),
          totalAmountKobo: totalKobo,
          items: {
            create: [
              {
                productId: product.id,
                productName: product.name,
                quantity: 1,
                unitPrice: 120000,
                totalPrice: 120000,
                unitPriceKobo: totalKobo,
                totalPriceKobo: totalKobo,
              },
            ],
          },
          payments: {
            create: {
              reference: refMismatch,
              gateway: "PAYSTACK",
              amount: 120000,
              amountKobo: totalKobo,
              currency: "NGN",
              environment: "test",
              status: "PENDING",
            },
          },
        },
      });
      createdIds.orderIds.push(orderMismatch.id);

      await assert.rejects(
        () =>
          verifyAndFulfillPaystackPayment({
            reference: refMismatch,
            source: "WEBHOOK",
            verifiedGatewayData: {
              reference: refMismatch,
              status: "success",
              amount: 100000, // tampered short payment!
              currency: "NGN",
              domain: "test",
            },
          }),
        /Amount mismatch/i
      );

      const flagged = await prisma.order.findUnique({ where: { id: orderMismatch.id } });
      assert.equal(flagged?.needsIntervention, true);
      assert.notEqual(flagged?.paymentStatus, "SUCCESSFUL");

      // Now test stock conflict (requesting 5 units when only 1 unit left in stock)
      const orderNumStock = `GT-${tag}-03`;
      const refStock = `GTC-${orderNumStock}-RACE`;
      const fiveKobo = totalKobo * BigInt(5);
      const orderStock = await prisma.order.create({
        data: {
          orderNumber: orderNumStock,
          customerName: "Alan Turing",
          customerEmail: "alan-test@example.com",
          customerPhone: "08000000002",
          deliveryState: "Abia",
          deliveryCity: "Aba",
          deliveryAddress: "1 Asa Rd",
          deliveryMode: "HOME_DELIVERY",
          status: "PENDING_PAYMENT",
          paymentStatus: "PENDING",
          paymentMethod: "PAYSTACK",
          currency: "NGN",
          subtotal: 600000,
          deliveryFee: 0,
          totalAmount: 600000,
          subtotalKobo: fiveKobo,
          deliveryFeeKobo: BigInt(0),
          discountTotalKobo: BigInt(0),
          totalAmountKobo: fiveKobo,
          items: {
            create: [
              {
                productId: product.id,
                productName: product.name,
                quantity: 5,
                unitPrice: 120000,
                totalPrice: 600000,
                unitPriceKobo: totalKobo,
                totalPriceKobo: fiveKobo,
              },
            ],
          },
          payments: {
            create: {
              reference: refStock,
              gateway: "PAYSTACK",
              amount: 600000,
              amountKobo: fiveKobo,
              currency: "NGN",
              environment: "test",
              status: "PENDING",
            },
          },
        },
      });
      createdIds.orderIds.push(orderStock.id);

      const conflictResult = await verifyAndFulfillPaystackPayment({
        reference: refStock,
        source: "CALLBACK",
        verifiedGatewayData: {
          reference: refStock,
          status: "success",
          amount: Number(fiveKobo),
          currency: "NGN",
          domain: "test",
          channel: "bank_transfer",
        },
      });
      assert.equal(conflictResult.success, true);
      assert.equal(conflictResult.needsIntervention, true);
      assert.equal(conflictResult.orderStatus, "ON_HOLD_STOCK_CONFLICT");
    });
  } finally {
    // Cleanup ephemeral fixtures cleanly so DB stays spotless
    try {
      if (createdIds.orderIds.length > 0) {
        await prisma.notificationLog.deleteMany({ where: { orderId: { in: createdIds.orderIds } } });
        await prisma.auditLog.deleteMany({ where: { entityId: { in: createdIds.orderIds } } });
        await prisma.order.deleteMany({ where: { id: { in: createdIds.orderIds } } });
      }
      if (createdIds.productId) {
        await prisma.product.deleteMany({ where: { id: createdIds.productId } });
      }
      if (createdIds.categoryId) {
        await prisma.category.deleteMany({ where: { id: createdIds.categoryId } });
      }
      if (createdIds.brandId) {
        await prisma.brand.deleteMany({ where: { id: createdIds.brandId } });
      }
    } catch (cleanupErr) {
      console.warn("Cleanup warning:", cleanupErr);
    }
    await prisma.$disconnect();
  }
}

async function runHttpTests() {
  const adminProtectedEndpoints: Array<{ method: string; path: string; body?: any }> = [
    { method: "GET", path: "/api/admin/finance/overview" },
    { method: "GET", path: "/api/admin/finance/transactions" },
    { method: "POST", path: "/api/admin/finance/refunds", body: {} },
    { method: "POST", path: "/api/admin/finance/transfers", body: {} },
    { method: "PUT", path: "/api/admin/finance/settings", body: {} },
    { method: "GET", path: "/api/admin/orders" },
    { method: "PUT", path: "/api/admin/settings", body: { key: "paystack_operations", valueJson: "{}" } },
    { method: "POST", path: "/api/admin/inventory/adjust", body: {} },
  ];

  await runCase("http: admin & finance API endpoints enforce 401 without session", async () => {
    for (const ep of adminProtectedEndpoints) {
      const res = await fetch(`${BASE_URL}${ep.path}`, {
        method: ep.method,
        headers: { "Content-Type": "application/json" },
        body: ep.body ? JSON.stringify(ep.body) : undefined,
      });
      assert.equal(res.status, 401, `Expected 401 for ${ep.method} ${ep.path}, got ${res.status}`);
    }
  });

  await runCase("http: Paystack webhook rejects unsigned POST with 401", async () => {
    const res = await fetch(`${BASE_URL}/api/webhooks/paystack`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "charge.success", data: { reference: "FAKE-1" } }),
    });
    assert.equal(res.status, 401);
  });

  await runCase("http: checkout rejects invalid/negative cart quantities with 400", async () => {
    const res = await fetch(`${BASE_URL}/api/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerName: "Test Buyer",
        customerEmail: "buyer@example.com",
        customerPhone: "08012345678",
        deliveryState: "Abia",
        deliveryCity: "Aba",
        deliveryAddress: "12 Market St",
        deliveryMode: "HOME_DELIVERY",
        paymentMethod: "PAYSTACK",
        items: [{ productId: "non-existent", quantity: -5 }],
      }),
    });
    assert.equal(res.status, 400);
  });

  await runCase("http: public /api/payments/config returns public state & zero secret keys", async () => {
    const res = await fetch(`${BASE_URL}/api/payments/config`);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(!text.includes("sk_live_") && !text.includes("sk_test_"), "Secret key leaked in /api/payments/config!");
    const json = JSON.parse(text);
    assert.equal(json.success, true);
    assert.equal(json.paystack?.mode, "test");
    assert.equal(typeof json.delivery?.deliveryFeeNaira, "number");
  });

  await runCase("http: storefront /checkout and /checkout/callback render 200; /admin/finance gates unauthenticated access", async () => {
    const rCheckout = await fetch(`${BASE_URL}/checkout`);
    assert.equal(rCheckout.status, 200);

    const rCallback = await fetch(`${BASE_URL}/checkout/callback`);
    assert.equal(rCallback.status, 200);

    const rAdmin = await fetch(`${BASE_URL}/admin/finance`, { redirect: "manual" });
    const adminBody = await rAdmin.text();
    assert.ok(!adminBody.includes("Refund Audit History") && !adminBody.includes("Initiate Outgoing Transfer"));
    const isRedirectOrAuthGate =
      ((rAdmin.status === 307 || rAdmin.status === 302) &&
        /\/admin\/login/.test(rAdmin.headers.get("location") || "")) ||
      (rAdmin.status === 200 &&
        (adminBody.includes("/admin/login") || adminBody.includes("NEXT_REDIRECT") || adminBody.includes("Verifying")));
    assert.ok(isRedirectOrAuthGate, `Expected redirect or login auth gate, got HTTP ${rAdmin.status}`);
  });
}

export async function runAllTests(mode = "all") {
  results.length = 0;
  if (mode === "unit" || mode === "all") {
    await runUnitTests();
  }
  if (mode === "db" || mode === "all") {
    await runDbIntegrationTests();
  }
  if (mode === "http" || mode === "all") {
    await runHttpTests();
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`\nSUMMARY: ${passed} passed, ${failed} failed out of ${results.length} test cases.`);
  if (failed > 0) {
    throw new Error(`${failed} test case(s) failed`);
  }
}

if (require.main === module) {
  runAllTests(process.argv[2] || "all").catch((err) => {
    console.error("Fatal test runner error:", err);
    process.exit(1);
  });
}
