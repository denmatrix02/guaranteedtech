import { AsyncLocalStorage } from "node:async_hooks";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

type WorkerEnv = Record<string, unknown> & {
  DATABASE_URL?: string;
  HYPERDRIVE?: { connectionString?: string };
};

interface PrismaRequestStore {
  env?: WorkerEnv;
  client?: PrismaClient | null;
}

const globalForPrisma = globalThis as unknown as {
  __gtPrismaAls?: AsyncLocalStorage<PrismaRequestStore>;
  __gtPrismaFallback?: PrismaClient;
};

const prismaAls =
  globalForPrisma.__gtPrismaAls ?? new AsyncLocalStorage<PrismaRequestStore>();
globalForPrisma.__gtPrismaAls = prismaAls;

function resolveConnectionString(env?: WorkerEnv): string {
  const hyperdriveUrl = env?.HYPERDRIVE?.connectionString;
  const workerEnvUrl = typeof env?.DATABASE_URL === "string" ? env.DATABASE_URL : undefined;
  const processUrl = process.env.DATABASE_URL;
  const connectionString = (hyperdriveUrl || workerEnvUrl || processUrl || "").trim();

  if (!connectionString) {
    throw new Error(
      "DATABASE_URL (or HYPERDRIVE binding) is not configured in the Worker environment."
    );
  }

  return connectionString;
}

function createPrismaClient(connectionString: string): PrismaClient {
  const adapter = new PrismaPg({
    connectionString,
    max: 1,
  });

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

/**
 * Executes a Cloudflare Worker request inside an AsyncLocalStorage scope so that
 * PrismaClient + pg.Pool instances are created per request and cleanly disconnected
 * once the response settles (preventing cross-request I/O errors on workerd).
 */
export async function runWithRequestPrisma<T>(
  env: WorkerEnv | undefined,
  ctx: { waitUntil?: (promise: Promise<unknown>) => void } | undefined,
  fn: () => Promise<T>
): Promise<T> {
  const store: PrismaRequestStore = { env, client: null };
  return prismaAls.run(store, async () => {
    try {
      return await fn();
    } finally {
      if (store.client) {
        const disconnectPromise = store.client.$disconnect().catch(() => {});
        if (ctx && typeof ctx.waitUntil === "function") {
          ctx.waitUntil(disconnectPromise);
        } else {
          await disconnectPromise;
        }
      }
    }
  });
}

function getActivePrisma(): PrismaClient {
  const store = prismaAls.getStore();
  if (store) {
    if (!store.client) {
      store.client = createPrismaClient(resolveConnectionString(store.env));
    }
    return store.client;
  }

  if (!globalForPrisma.__gtPrismaFallback) {
    globalForPrisma.__gtPrismaFallback = createPrismaClient(resolveConnectionString());
  }
  return globalForPrisma.__gtPrismaFallback;
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getActivePrisma();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export default prisma;
