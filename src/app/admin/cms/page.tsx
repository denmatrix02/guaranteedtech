import React from "react";
import Link from "next/link";
import prisma from "@/lib/prisma";
import { CmsManagerClient } from "./CmsManagerClient";
import { Boxes } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function AdminCmsPage() {
  const sections = await prisma.homepageSection.findMany({
    orderBy: { displayOrder: "asc" },
    include: {
      banners: { orderBy: { displayOrder: "asc" } },
    },
  });

  return (
    <div className="space-y-6">
      <div className="pb-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-light text-slate-800 tracking-wide uppercase">
            Homepage Dynamic Content Management System (CMS)
          </h1>
          <p className="text-xs font-extralight text-slate-400 mt-1">
            Add, reorder, publish/unpublish sections, replace promotional hero banners, and edit section copy without writing code.
          </p>
        </div>

        <Link
          href="/admin/collections"
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#FFB200] hover:bg-[#FFA500] text-slate-950 font-normal text-xs uppercase tracking-wider rounded-full shadow-xs transition-colors whitespace-nowrap self-start sm:self-auto cursor-pointer"
        >
          <Boxes className="w-4 h-4" />
          <span>Manage Product Collections</span>
        </Link>
      </div>

      <CmsManagerClient initialSections={sections} />
    </div>
  );
}

