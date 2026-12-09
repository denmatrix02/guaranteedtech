import handler from "vinext/server/fetch-handler";
import { runWithRequestPrisma } from "../src/lib/prisma";

export * from "vinext/server/fetch-handler";

interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

type FetchHandler = {
  fetch: (
    request: Request,
    env: Record<string, unknown>,
    ctx: WorkerExecutionContext
  ) => Promise<Response>;
};

export default {
  async fetch(
    request: Request,
    env: Record<string, unknown>,
    ctx: WorkerExecutionContext
  ): Promise<Response> {
    return runWithRequestPrisma(env, ctx, () =>
      (handler as FetchHandler).fetch(request, env, ctx)
    );
  },
};
