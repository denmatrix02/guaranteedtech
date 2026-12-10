import { getWorkerEnv } from "@/lib/prisma";

/**
 * Cloudflare R2 media storage.
 * MediaItem.url is either:
 *   - "r2:<key>"        -> object stored in the MEDIA_BUCKET R2 binding
 *   - "data:..."        -> legacy base64 blob stored in Postgres
 *   - "http(s)://..." or "/path" -> external / static URL
 * Public URLs stay "/api/media/<id>" so no page or product record needs changing.
 */

export interface R2ObjectBodyLike {
  body: ReadableStream;
  size: number;
  httpEtag: string;
  httpMetadata?: { contentType?: string };
}

export interface R2BucketLike {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | ReadableStream | string,
    options?: { httpMetadata?: { contentType?: string; cacheControl?: string } }
  ): Promise<{ size: number } | null>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
  head(key: string): Promise<{ size: number } | null>;
  delete(key: string | string[]): Promise<void>;
}

export const R2_PREFIX = "r2:";

export function getMediaBucket(): R2BucketLike | null {
  const env = getWorkerEnv() as Record<string, unknown> | undefined;
  const bucket = env?.MEDIA_BUCKET as R2BucketLike | undefined;
  return bucket && typeof bucket.put === "function" ? bucket : null;
}

export function r2KeyFor(id: string, folder?: string | null): string {
  const safeFolder = (folder || "general").replace(/[^a-z0-9_-]/gi, "").toLowerCase() || "general";
  return `media/${safeFolder}/${id}`;
}

/**
 * Stores bytes in R2 and returns the "r2:<key>" value for MediaItem.url,
 * or null when R2 is unavailable / the write could not be verified.
 */
export async function putMediaObject(
  id: string,
  folder: string | null | undefined,
  bytes: ArrayBuffer | Uint8Array,
  contentType: string
): Promise<string | null> {
  const bucket = getMediaBucket();
  if (!bucket) return null;
  const key = r2KeyFor(id, folder);
  try {
    await bucket.put(key, bytes, {
      httpMetadata: { contentType, cacheControl: "public, max-age=31536000, immutable" },
    });
    const head = await bucket.head(key);
    const expected = bytes.byteLength;
    if (!head || head.size !== expected) return null;
    return `${R2_PREFIX}${key}`;
  } catch (err) {
    console.warn("R2 media write failed, falling back:", err);
    return null;
  }
}
