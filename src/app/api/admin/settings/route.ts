import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdminSession } from "@/lib/adminAuth";

export async function GET() {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const settings = await prisma.businessSetting.findMany();
    const map: Record<string, any> = {};
    for (const s of settings) {
      try {
        map[s.key] = JSON.parse(s.valueJson);
      } catch {
        map[s.key] = s.valueJson;
      }
    }
    return NextResponse.json({ success: true, settings: map });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const auth = await requireAdminSession(["SUPER_ADMIN", "STORE_MANAGER"]);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const { key, value } = body;

    if (!key) {
      return NextResponse.json({ success: false, error: "Settings key is required" }, { status: 400 });
    }

    if (key === "paystack_operations") {
      return NextResponse.json(
        { success: false, error: "Use /api/admin/finance/settings for Paystack operational controls." },
        { status: 403 }
      );
    }

    const valueJson = typeof value === "string" ? value : JSON.stringify(value);

    const updated = await prisma.businessSetting.upsert({
      where: { key },
      update: { valueJson },
      create: { key, valueJson },
    });

    return NextResponse.json({ success: true, setting: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
