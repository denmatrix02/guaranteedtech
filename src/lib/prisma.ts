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
    max: 3,
    connectionTimeoutMillis: 15000,
    idleTimeoutMillis: 10000,
  });

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

/**
 * Executes a Cloudflare Worker request inside an AsyncLocalStorage scope so that
 * PrismaClient + pg.Pool instances are created per request and cleanly disconnected
 * once the response settles (including streaming SSR bodies, preventing premature
 * pool teardown and cross-request I/O errors on workerd).
 */
export async function runWithRequestPrisma<T>(
  env: WorkerEnv | undefined,
  ctx: { waitUntil?: (promise: Promise<unknown>) => void } | undefined,
  fn: () => Promise<T>
): Promise<T> {
  const store: PrismaRequestStore = { env, client: null };
  let cleanedUp = false;

  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    const client = store.client;
    store.client = null;
    if (client) {
      const disconnectPromise = client.$disconnect().catch(() => {});
      if (ctx && typeof ctx.waitUntil === "function") {
        ctx.waitUntil(disconnectPromise);
      }
    }
  };

  return prismaAls.run(store, async () => {
    let result: T;
    try {
      result = await fn();
    } catch (err) {
      cleanup();
      throw err;
    }

    if (!(result instanceof Response) || !result.body) {
      cleanup();
      return result;
    }

    const reader = result.body.getReader();
    const wrappedStream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { done, value } = await prismaAls.run(store, () => reader.read());
          if (done) {
            controller.close();
            cleanup();
          } else {
            controller.enqueue(value);
          }
        } catch (err) {
          cleanup();
          controller.error(err);
        }
      },
      async cancel(reason) {
        try {
          await prismaAls.run(store, () => reader.cancel(reason));
        } finally {
          cleanup();
        }
      },
    });

    return new Response(wrappedStream, {
      status: result.status,
      statusText: result.statusText,
      headers: result.headers,
    }) as T;
  });
}

/** Cloudflare Worker env (bindings) of the request currently being served, if any. */
export function getWorkerEnv(): WorkerEnv | undefined {
  return prismaAls.getStore()?.env;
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
