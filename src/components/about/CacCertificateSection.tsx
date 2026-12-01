"use client";

import React, { useEffect, useState } from "react";
import { FileText, Download, Maximize2, X, Building2 } from "lucide-react";

const CERTIFICATE_SRC = "/images/documents/cac-certificate-guaranteed-tech.jpg";
const CERTIFICATE_DOWNLOAD_NAME = "Guaranteed-Tech-CAC-Certificate-2928326.jpg";

const REGISTRATION_DETAILS = [
  { label: "Registered Business Name", value: "GUARANTEED TECH" },
  { label: "Registration Number", value: "2928326" },
  { label: "Registration Authority", value: "Corporate Affairs Commission (CAC), Nigeria" },
  {
    label: "Business Activity",
    value: "Sale of Computer, Laptops, Printers, Photocopies and their accessories.",
  },
  {
    label: "Registered Business Address",
    value: "No 117, Azikiwe Road, Aba South LGA.",
  },
];

export function CacCertificateSection() {
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    if (!isModalOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsModalOpen(false);
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isModalOpen]);

  return (
    <section
      id="cac-registration"
      aria-labelledby="cac-registration-heading"
      className="pt-10 border-t border-slate-100"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left Column: Introduction, Registration Details & Actions */}
        <div className="lg:col-span-7 space-y-6">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 border border-amber-200/80 text-amber-800 text-[11px] font-light tracking-wide">
              <Building2 className="w-3.5 h-3.5 text-[#FFB200] flex-shrink-0" />
              <span>Corporate Affairs Commission (CAC) &bull; Business Name No. 2928326</span>
            </div>

            <h2
              id="cac-registration-heading"
              className="text-xl sm:text-2xl font-light text-slate-800 tracking-tight"
            >
              Officially Registered. Built on Trust.
            </h2>
          </div>

          <div className="space-y-3 text-xs sm:text-sm font-extralight text-slate-600 leading-relaxed">
            <p>
              Guaranteed Tech is a registered business in Nigeria, committed to providing reliable computer systems,
              laptops, printers, photocopying equipment, and essential technology accessories.
            </p>
            <p>
              Registered with the Corporate Affairs Commission (CAC), we are focused on building a dependable technology
              business where customers can shop with greater confidence, access quality products, and receive reliable
              service.
            </p>
            <p>
              Our registration reflects our commitment to operating as an established business and building lasting
              relationships with our customers.
            </p>
          </div>

          {/* Official Registration Summary */}
          <div className="rounded border border-slate-200 bg-[#FAFBFD] divide-y divide-slate-200/80">
            {REGISTRATION_DETAILS.map((item) => (
              <div
                key={item.label}
                className="px-4 py-3 grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 text-xs"
              >
                <span className="sm:col-span-5 font-light text-slate-500">{item.label}</span>
                <span className="sm:col-span-7 font-normal text-slate-800">{item.value}</span>
              </div>
            ))}
          </div>

          {/* Document View & Download Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-light uppercase tracking-[0.12em] transition-colors cursor-pointer shadow-2xs"
            >
              <Maximize2 className="w-3.5 h-3.5 text-[#FFB200]" />
              <span>View Full Certificate</span>
            </button>

            <a
              href={CERTIFICATE_SRC}
              download={CERTIFICATE_DOWNLOAD_NAME}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded border border-slate-300 bg-white hover:border-[#FFB200] hover:text-slate-900 text-slate-700 text-xs font-light uppercase tracking-[0.12em] transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#FFB200]" />
              <span>Download Certificate</span>
            </a>
          </div>
        </div>

        {/* Right Column: Clean Uncropped Document Preview */}
        <div className="lg:col-span-5">
          <div className="rounded border border-slate-200 bg-[#FAFBFD] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between text-[11px] font-light text-slate-500">
              <span className="inline-flex items-center gap-1.5 text-slate-700 font-normal">
                <FileText className="w-3.5 h-3.5 text-[#FFB200]" />
                CAC Certificate of Registration
              </span>
              <span className="font-mono text-slate-400">BN 2928326</span>
            </div>

            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              aria-label="Open enlarged view of Guaranteed Tech CAC Business Registration Certificate"
              className="group relative w-full block rounded border border-slate-200 bg-white p-2 sm:p-3 shadow-xs hover:border-[#FFB200] focus:outline-none focus:ring-2 focus:ring-[#FFB200]/50 transition-all cursor-zoom-in"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={CERTIFICATE_SRC}
                alt="Corporate Affairs Commission Certificate of Registration for Guaranteed Tech, Business Name Registration No. 2928326"
                className="w-full h-auto block object-contain rounded-xs"
              />
              <span className="mt-2.5 inline-flex items-center justify-center gap-1.5 text-[11px] font-light text-slate-500 group-hover:text-amber-700 transition-colors">
                <Maximize2 className="w-3 h-3" />
                Click certificate to enlarge
              </span>
            </button>

            <p className="text-[11px] font-extralight text-slate-400 text-center leading-snug">
              Official registration document issued by the Corporate Affairs Commission (CAC), Nigeria.
            </p>
          </div>
        </div>
      </div>

      {/* Enlarged Certificate Modal Lightbox */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Guaranteed Tech CAC Certificate of Registration"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="bg-white rounded border border-slate-200 shadow-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-100 bg-white">
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-normal text-slate-800 truncate">
                  CAC Certificate of Registration &mdash; GUARANTEED TECH
                </h3>
                <p className="text-[11px] font-extralight text-slate-400">
                  Business Name Registration No. 2928326
                </p>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                <a
                  href={CERTIFICATE_SRC}
                  download={CERTIFICATE_DOWNLOAD_NAME}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#FFB200] hover:bg-[#FFA500] text-slate-950 text-[11px] font-normal uppercase tracking-wider transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Download</span>
                </a>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  aria-label="Close certificate preview"
                  className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Document Viewer */}
            <div className="p-3 sm:p-6 bg-slate-100/80 overflow-auto flex items-start justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={CERTIFICATE_SRC}
                alt="Corporate Affairs Commission Certificate of Registration for Guaranteed Tech, Business Name Registration No. 2928326"
                className="w-auto max-w-full max-h-[78vh] object-contain bg-white border border-slate-200 shadow-sm"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
