import React from "react";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/adminAuth";
import FinanceHubClient from "./FinanceHubClient";

export const dynamic = "force-dynamic";

export default async function AdminFinancePage() {
  const session = await getAdminSession();
  if (!session) {
    redirect("/admin/login");
  }

  return (
    <FinanceHubClient
      currentUser={{
        userId: session.userId,
        email: session.email,
        role: session.role,
      }}
    />
  );
}
