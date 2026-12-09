/**
 * Integer-kobo monetary helpers (1 NGN = 100 kobo).
 * Uses BigInt for DB precision so bulk enterprise hardware orders never overflow 32-bit Int.
 */

export function nairaToKobo(nairaAmount: number): bigint {
  if (!Number.isFinite(nairaAmount) || nairaAmount < 0) {
    throw new Error("Invalid NGN monetary amount.");
  }
  return BigInt(Math.round(nairaAmount * 100));
}

export function koboToNaira(kobo: bigint | number | string | null | undefined): number {
  if (kobo === null || kobo === undefined) return 0;
  const val = typeof kobo === "bigint" ? Number(kobo) : Number(kobo);
  return Math.round(val) / 100;
}

export function formatKoboAsNaira(kobo: bigint | number | string | null | undefined): string {
  const naira = koboToNaira(kobo);
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(naira);
}

/**
 * Recursively convert BigInt values in Prisma results to safe JSON numbers/strings
 * for Next.js Client Components and JSON responses.
 */
export function toSafeJson<T>(data: T): T {
  return JSON.parse(
    JSON.stringify(data, (_key, value) =>
      typeof value === "bigint" ? Number(value) : value
    )
  );
}
