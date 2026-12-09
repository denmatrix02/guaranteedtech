import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

function getAdminJwtSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret && process.env.NODE_ENV === "production") {
    throw new Error("CRITICAL: NEXTAUTH_SECRET must be set in production.");
  }
  return secret || "guaranteedtech_dev_jwt_secret_change_in_prod";
}

export const ADMIN_COOKIE_NAME = "gt_admin_session";

export const FINANCIAL_VIEW_ROLES = [
  "SUPER_ADMIN",
  "FINANCE_ADMIN",
  "STORE_MANAGER",
  "ORDER_MANAGER",
] as const;

export const FINANCIAL_ACTION_ROLES = [
  "SUPER_ADMIN",
  "FINANCE_ADMIN",
] as const;

export const ORDER_ADMIN_ROLES = [
  "SUPER_ADMIN",
  "FINANCE_ADMIN",
  "STORE_MANAGER",
  "ORDER_MANAGER",
  "LOGISTICS_MANAGER",
] as const;

export const INVENTORY_ADMIN_ROLES = [
  "SUPER_ADMIN",
  "STORE_MANAGER",
  "INVENTORY_MANAGER",
] as const;

export interface AdminPayload {
  userId: string;
  email: string;
  name: string;
  role: string;
}

export function signAdminToken(payload: AdminPayload): string {
  return jwt.sign(payload, getAdminJwtSecret(), { expiresIn: "7d" });
}

export function verifyAdminToken(token: string): AdminPayload | null {
  try {
    return jwt.verify(token, getAdminJwtSecret()) as AdminPayload;
  } catch {
    return null;
  }
}

export async function getAdminSession(): Promise<AdminPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyAdminToken(token);
}

/**
 * Server-side route guard for all /api/admin/* endpoints.
 * Enforces HTTP-only JWT authentication and optional role-based authorization.
 */
export async function requireAdminSession(allowedRoles?: readonly string[]): Promise<
  | { ok: true; user: AdminPayload }
  | { ok: false; response: NextResponse }
> {
  const session = await getAdminSession();
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: "Authentication required. Please log in as an administrator." },
        { status: 401 }
      ),
    };
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(session.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: "Forbidden: insufficient role permissions for this operation." },
        { status: 403 }
      ),
    };
  }

  return { ok: true, user: session };
}

/**
 * Re-authenticates an operator password before high-risk financial actions
 * (payouts, recipient creation, sensitive finance setting updates).
 */
export async function verifyOperatorReauth(
  session: AdminPayload,
  password: string
): Promise<boolean> {
  if (!password || !password.trim()) return false;
  const cleanPassword = password.trim();

  try {
    const dbUser = await prisma.user.findFirst({
      where: {
        OR: [{ id: session.userId }, { email: session.email.toLowerCase() }],
        isActive: true,
      },
      select: { id: true, passwordHash: true, role: true },
    });

    if (dbUser && dbUser.passwordHash) {
      return await bcrypt.compare(cleanPassword, dbUser.passwordHash);
    }
  } catch {
    // Fall through cleanly
  }

  return false;
}
