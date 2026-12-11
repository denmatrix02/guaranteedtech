import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "guaranteed-tech",
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-12-09",
    compatibilityFlags: ["nodejs_compat"],
    observability: {
      enabled: true,
      headSamplingRate: 0.2,
      logs: {
        enabled: true,
        headSamplingRate: 0.2,
        invocationLogs: true,
        persist: true,
      },
      traces: {
        enabled: true,
        headSamplingRate: 0.1,
        persist: true,
      },
    },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: [
        "/*",
        "!/_next/static/*",
        "!/*/_next/static/*",
        "!/robots.txt",
        "!/favicon.ico",
        "!/favicon.png",
        "!/apple-touch-icon.png",
        "!/og-image.jpg",
        "!/og-image.png",
        "!/images/*",
      ],
    },
    env: {
      ASSETS: bindings.assets(),
      DATABASE_URL: bindings.secret(),
      NEXTAUTH_SECRET: bindings.secret(),
      // Additional secrets (PAYSTACK_SECRET_KEY, PAYSTACK_WEBHOOK_SECRET, ORDER_TOKEN_SECRET,
      // SUPABASE_SERVICE_ROLE_KEY, SMTP_PASS, etc.) are injected via Cloudflare Workers Secrets
      // (`cf deploy --secrets-file` or Cloudflare Dashboard -> Worker -> Settings -> Variables & Secrets).
      // Product/CMS images live in Cloudflare R2 (replaces base64 blobs inside Postgres).
      MEDIA_BUCKET: bindings.r2({ name: "guaranteed-tech-media" }),
      // Cloudflare Hyperdrive edge pooling -> Neon Postgres (DB caching disabled for real-time stock/order accuracy).
      HYPERDRIVE: bindings.hyperdrive({ id: "8fb511658474420faa32def3107fead3" }),
    },
  }),
});
