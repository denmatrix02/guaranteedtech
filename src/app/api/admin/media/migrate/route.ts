import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdminSession } from "@/lib/adminAuth";
import { getMediaBucket, putMediaObject } from "@/lib/mediaStorage";

export const dynamic = "force-dynamic";

/**
 * One-time migration: moves legacy base64 MediaItem rows (stored in Postgres)
 * into Cloudflare R2. Each object is written, size-verified, and only then is
 * MediaItem.url switched to "r2:<key>". Safe to call repeatedly (idempotent).
 */
export async function POST(request: Request) {
  const auth = await requireAdminSession(["SUPER_ADMIN"]);
  if (!auth.ok) return auth.response;

  if (!getMediaBucket()) {
    return NextResponse.json(
      { success: false, error: "MEDIA_BUCKET R2 binding is not available." },
      { status: 503 }
    );
  }

  const limit = Math.min(
    Math.max(parseInt(new URL(request.url).searchParams.get("limit") || "2", 10) || 2, 1),
    5
  );

  const rows = await prisma.mediaItem.findMany({
    where: { url: { startsWith: "data:" } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  const migrated: { id: string; bytes: number }[] = [];
  const failed: { id: string; reason: string }[] = [];

  for (const row of rows) {
    try {
      const comma = row.url.indexOf(",");
      if (comma < 0) throw new Error("malformed data URL");
      const header = row.url.slice(0, comma);
      const mimeMatch = header.match(/^data:([^;,]+)/);
      const contentType = mimeMatch ? mimeMatch[1] : row.mimeType || "image/jpeg";
      const bytes = Uint8Array.from(Buffer.from(row.url.slice(comma + 1), "base64"));
      if (bytes.byteLength === 0) throw new Error("empty payload");

      const r2Url = await putMediaObject(row.id, row.folder, bytes, contentType);
      if (!r2Url) throw new Error("R2 write/verify failed");

      await prisma.mediaItem.update({
        where: { id: row.id },
        data: { url: r2Url, fileSize: bytes.byteLength },
      });
      migrated.push({ id: row.id, bytes: bytes.byteLength });
    } catch (err: any) {
      failed.push({ id: row.id, reason: err?.message || "unknown" });
    }
  }

  const remaining = await prisma.mediaItem.count({ where: { url: { startsWith: "data:" } } });
  return NextResponse.json({ success: true, migrated: migrated.length, failed, remaining });
}
