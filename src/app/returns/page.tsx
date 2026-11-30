import React from "react";
import Link from "next/link";
import {
  RotateCcw,
  ShieldCheck,
  Clock,
  PackageCheck,
  AlertTriangle,
  Mail,
  Phone,
  MapPin,
  ChevronRight,
  CheckCircle2,
  FileText,
} from "lucide-react";

export const metadata = {
  title: "Return & Refund Policy | GuaranteedTech Nigeria",
  description:
    "Official 7-day return and refund policy of Guaranteed Tech. Transparent RMA guidelines, product inspection standards, and refund conditions for certified computers, printers, power equipment, and printing consumables in Nigeria.",
};

export default function ReturnsRefundPolicyPage() {
  return (
    <div className="bg-white min-h-screen py-10 sm:py-16 border-t border-slate-100">
      <div className="max-w-[1000px] mx-auto px-4 sm:px-6 space-y-10">
        {/* Breadcrumb Navigation */}
        <nav className="flex items-center gap-2 text-xs font-light text-slate-400 flex-wrap">
          <Link href="/" className="hover:text-slate-800 transition-colors">
            Home
          </Link>
          <ChevronRight className="w-3 h-3 text-slate-300" />
          <span className="text-slate-800 font-normal">Return and Refund Policy</span>
        </nav>

        {/* Page Header */}
        <div className="space-y-3 pb-6 border-b border-slate-100">
          <span className="text-[11px] font-light uppercase tracking-[0.2em] text-[#FFB200] block">
            Customer Assurance &amp; Fair Trading
          </span>
          <h1 className="text-2xl sm:text-3xl font-light text-slate-800 tracking-tight">
            Return and Refund Policy
          </h1>
          <p className="text-xs font-light text-slate-500">
            <strong>Guaranteed Tech</strong> &bull;{" "}
            <a href="https://guaranteedtech.org" className="text-amber-600 hover:underline">
              guaranteedtech.org
            </a>{" "}
            &bull; Last Updated: November 30, 2026
          </p>
        </div>

        {/* Executive Summary Banner */}
        <div className="p-4 sm:p-5 rounded border border-amber-200 bg-amber-50/40 text-slate-700 text-xs sm:text-sm font-extralight leading-relaxed space-y-2">
          <p>
            Thank you for shopping with <strong>Guaranteed Tech</strong>. We are committed to providing reliable IT
            hardware, business laptops, printers, power equipment, and genuine printing consumables.
          </p>
          <p>
            We understand that a purchase may not always meet your expectations. This Return and Refund Policy explains
            the conditions, procedures, and timelines for requesting a return, replacement, exchange, or refund.
          </p>
        </div>

        {/* Quick Highlights Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded border border-slate-100 bg-slate-50/70 space-y-1.5">
            <div className="flex items-center gap-2 text-slate-800 font-normal text-xs uppercase tracking-wider">
              <Clock className="w-4 h-4 text-[#FFB200]" />
              7-Day Return Window
            </div>
            <p className="text-[11px] font-extralight text-slate-500 leading-normal">
              Request a return, replacement, or exchange within 7 calendar days from the delivery date.
            </p>
          </div>

          <div className="p-4 rounded border border-slate-100 bg-slate-50/70 space-y-1.5">
            <div className="flex items-center gap-2 text-slate-800 font-normal text-xs uppercase tracking-wider">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              48-Hour Damage Report
            </div>
            <p className="text-[11px] font-extralight text-slate-500 leading-normal">
              Transit defects or wrong items must be reported within 48 hours for immediate zero-cost resolution.
            </p>
          </div>

          <div className="p-4 rounded border border-slate-100 bg-slate-50/70 space-y-1.5">
            <div className="flex items-center gap-2 text-slate-800 font-normal text-xs uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              RMA Inspection
            </div>
            <p className="text-[11px] font-extralight text-slate-500 leading-normal">
              Technical inspection completed in 2–3 business days; approved refunds issued in 5–7 business days.
            </p>
          </div>
        </div>

        {/* Main Policy Content Sections */}
        <div className="prose prose-slate max-w-none text-xs sm:text-sm font-extralight text-slate-600 leading-relaxed space-y-8">
          {/* Section 1 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-normal text-slate-800 border-b border-slate-100 pb-2">
              1. Return Eligibility and Window
            </h2>
            <p>
              Customers have <strong>seven (7) calendar days</strong> from the date of delivery to initiate a return or
              exchange request.
            </p>
            <p>To qualify for a return, the following conditions must be met:</p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Original Condition:</strong> The product must be unused, undamaged, and in the same physical
                condition as when delivered.
              </li>
              <li>
                <strong>Original Packaging:</strong> All original boxes, protective seals, manuals, cables, chargers,
                batteries, and accessories must be included and intact.
              </li>
              <li>
                <strong>Proof of Purchase:</strong> Customers must provide a valid order number, receipt, or invoice
                issued by Guaranteed Tech.
              </li>
            </ul>
            <p className="text-[11px] text-slate-400 italic">
              Products that do not meet these requirements may be declined following diagnostic inspection.
            </p>
          </section>

          {/* Section 2 */}
          <section className="space-y-4">
            <h2 className="text-base sm:text-lg font-normal text-slate-800 border-b border-slate-100 pb-2">
              2. Product-Specific Return Conditions
            </h2>
            <p>
              Due to the nature of electronic equipment and consumable products, additional conditions apply to certain
              categories:
            </p>

            <div className="space-y-3 pl-2 sm:pl-4 border-l-2 border-slate-200">
              <div>
                <h3 className="font-normal text-slate-800 text-xs sm:text-sm">
                  2.1 Toner Cartridges and Ink Supplies
                </h3>
                <ul className="list-disc pl-5 space-y-1 mt-1 text-[11px] sm:text-xs">
                  <li>
                    Only unopened, factory-sealed toner cartridges and ink supplies are eligible for return within seven
                    days of delivery.
                  </li>
                  <li>Opened, unsealed, or partially used cartridges and ink supplies are non-returnable.</li>
                  <li>
                    An exception may be considered where a product is verified to have a manufacturing defect upon
                    delivery.
                  </li>
                </ul>
              </div>

              <div>
                <h3 className="font-normal text-slate-800 text-xs sm:text-sm">
                  2.2 Laptops, Desktops, and Networking Equipment
                </h3>
                <ul className="list-disc pl-5 space-y-1 mt-1 text-[11px] sm:text-xs">
                  <li>
                    Devices must be returned without user-installed passwords, iCloud locks, Microsoft account locks,
                    Google account locks, or other account restrictions.
                  </li>
                  <li>
                    Products must be free from physical damage, liquid spills, and unauthorized modifications.
                  </li>
                  <li>
                    Customers are responsible for backing up and removing their personal data before returning a device.
                  </li>
                </ul>
              </div>

              <div>
                <h3 className="font-normal text-slate-800 text-xs sm:text-sm">
                  2.3 Power Equipment (UPS, Inverters, and Batteries)
                </h3>
                <ul className="list-disc pl-5 space-y-1 mt-1 text-[11px] sm:text-xs">
                  <li>Products must be returned in their original packaging.</li>
                  <li>
                    Equipment must show no evidence of improper installation, overload damage, unauthorized
                    modifications, or tampering with warranty seals.
                  </li>
                </ul>
              </div>

              <div>
                <h3 className="font-normal text-slate-800 text-xs sm:text-sm">2.4 Non-Returnable Items</h3>
                <p className="mt-1 text-[11px] sm:text-xs">
                  The following products and circumstances are excluded from standard returns:
                </p>
                <ul className="list-disc pl-5 space-y-1 mt-1 text-[11px] sm:text-xs">
                  <li>Clearance, discounted, or explicitly marked &ldquo;As-Is&rdquo; items.</li>
                  <li>Software licenses and digital downloads.</li>
                  <li>
                    Products damaged through misuse, improper handling, power surges, or unauthorized repairs.
                  </li>
                </ul>
                <p className="text-[11px] text-slate-400 mt-1">
                  These exclusions do not override applicable consumer protection rights under Nigerian law.
                </p>
              </div>
            </div>
          </section>

          {/* Section 3 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-normal text-slate-800 border-b border-slate-100 pb-2">
              3. Defective, Damaged, or Incorrect Deliveries
            </h2>
            <p>
              If you receive a defective product, a damaged package, or an item different from what you ordered, please
              notify Guaranteed Tech within <strong>48 hours of delivery</strong>.
            </p>
            <p>Your report should include:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Your order number.</li>
              <li>A clear description of the issue.</li>
              <li>Clear photographs or a short video showing the defect, damage, or incorrect item.</li>
              <li>Photographs of the packaging and waybill label, where applicable.</li>
            </ul>
            <p>Once the issue has been reviewed and verified, Guaranteed Tech will:</p>
            <ul className="list-disc pl-5 space-y-1 text-emerald-800 font-light">
              <li>Cover the return shipping costs via GIG Logistics.</li>
              <li>Offer a replacement at no additional cost, subject to stock availability; or</li>
              <li>Issue a full refund where a replacement is unavailable or a refund is otherwise appropriate.</li>
            </ul>
          </section>

          {/* Section 4 */}
          <section className="space-y-4">
            <h2 className="text-base sm:text-lg font-normal text-slate-800 border-b border-slate-100 pb-2">
              4. How to Initiate a Return
            </h2>
            <p>
              <strong>All returns must be authorized by Guaranteed Tech before the product is sent back.</strong>
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 my-4">
              <div className="p-4 rounded border border-slate-200 bg-white shadow-2xs space-y-2">
                <span className="w-6 h-6 rounded-full bg-slate-900 text-white text-[11px] font-normal flex items-center justify-center">
                  1
                </span>
                <h4 className="font-normal text-slate-800 text-xs uppercase tracking-wider">
                  Contact Customer Support
                </h4>
                <p className="text-[11px] text-slate-500 leading-relaxed font-extralight">
                  Send an email to{" "}
                  <a href="mailto:support@guaranteedtech.org" className="text-amber-600 underline">
                    support@guaranteedtech.org
                  </a>{" "}
                  or message us on WhatsApp with your Order Number, Product Name, and reason for return.
                </p>
              </div>

              <div className="p-4 rounded border border-slate-200 bg-white shadow-2xs space-y-2">
                <span className="w-6 h-6 rounded-full bg-slate-900 text-white text-[11px] font-normal flex items-center justify-center">
                  2
                </span>
                <h4 className="font-normal text-slate-800 text-xs uppercase tracking-wider">
                  Receive Return Authorization
                </h4>
                <p className="text-[11px] text-slate-500 leading-relaxed font-extralight">
                  Our support team reviews your request. Once approved, you will receive a Return Merchandise
                  Authorization (RMA) along with return shipping or showroom drop-off instructions.
                </p>
              </div>

              <div className="p-4 rounded border border-slate-200 bg-white shadow-2xs space-y-2">
                <span className="w-6 h-6 rounded-full bg-slate-900 text-white text-[11px] font-normal flex items-center justify-center">
                  3
                </span>
                <h4 className="font-normal text-slate-800 text-xs uppercase tracking-wider">
                  Package &amp; Return
                </h4>
                <p className="text-[11px] text-slate-500 leading-relaxed font-extralight">
                  Securely package the product with all original accessories and packaging to prevent transit damage.
                  Dispatch or drop off as instructed.
                </p>
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              Unless the return results from an error by Guaranteed Tech or a verified manufacturing defect, the
              customer is responsible for return shipping costs. Products returned without prior authorization cannot be
              accepted.
            </p>
          </section>

          {/* Section 5 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-normal text-slate-800 border-b border-slate-100 pb-2">
              5. Product Inspection and Refund Processing
            </h2>
            <p>
              Once a returned product is received at our facility, our technical engineering team will inspect it within{" "}
              <strong>two (2) to three (3) business days</strong>.
            </p>
            <p>The inspection covers:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Product condition and physical appearance.</li>
              <li>Serial numbers and product identification match.</li>
              <li>Original packaging and included accessories.</li>
              <li>Signs of misuse, unauthorized repairs, or tampering.</li>
            </ul>

            <div className="pt-2">
              <h3 className="font-normal text-slate-800 text-xs sm:text-sm mb-1">Refund Processing</h3>
              <ul className="list-disc pl-5 space-y-1">
                <li>If a return is approved, refunds will be initiated within <strong>five (5) to seven (7) business days</strong>.</li>
                <li>Refunds will be issued to the original payment method or through a bank transfer, depending on the payment channel and applicable arrangements.</li>
                <li>Actual posting times may vary depending on the payment provider or receiving Nigerian commercial bank.</li>
              </ul>
            </div>

            <div className="pt-2">
              <h3 className="font-normal text-slate-800 text-xs sm:text-sm mb-1">Restocking and Inspection Fees</h3>
              <p>
                Returns requested for reasons unrelated to product defects or delivery errors (including a change of mind
                or ordering the wrong model) may attract a <strong>10%–15% restocking and inspection fee</strong>, where
                applicable. Original delivery charges are non-refundable for such returns.
              </p>
            </div>
          </section>

          {/* Section 6 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-normal text-slate-800 border-b border-slate-100 pb-2">
              6. Exchanges and Warranty Claims
            </h2>
            <div>
              <h3 className="font-normal text-slate-800 text-xs sm:text-sm mb-1">Exchanges</h3>
              <p>
                Customers requesting a different model, specification, or product should initiate a return for the
                original item. Once the return has been reviewed and approved, a new order may be placed for the
                replacement product.
              </p>
            </div>
            <div>
              <h3 className="font-normal text-slate-800 text-xs sm:text-sm mb-1">Warranty Claims</h3>
              <p>
                Issues reported after the seven-day return window will be handled under the applicable manufacturer&apos;s
                warranty or Guaranteed Tech&apos;s limited product warranty, where applicable. Warranty coverage, duration,
                and claim requirements vary depending on the product category and manufacturer. Review our full{" "}
                <Link href="/warranty" className="text-amber-600 hover:underline">
                  Warranty Terms
                </Link>{" "}
                for details.
              </p>
            </div>
          </section>

          {/* Section 7: Contact Us */}
          <section className="space-y-4 pt-4 border-t border-slate-200">
            <h2 className="text-base sm:text-lg font-normal text-slate-800">
              7. Contact Us &amp; Return Showroom
            </h2>
            <p>
              For questions, return requests, exchange inquiries, or refund assistance, please contact our customer
              support team:
            </p>

            <div className="p-5 rounded border border-slate-200 bg-slate-50 space-y-3 text-xs">
              <div className="font-normal text-slate-900 text-sm">Guaranteed Tech Nigeria</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-start gap-2.5">
                  <Mail className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-light text-slate-500 block">Official Support Email</span>
                    <a
                      href="mailto:support@guaranteedtech.org"
                      className="font-mono text-slate-800 hover:text-amber-600"
                    >
                      support@guaranteedtech.org
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <Phone className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-light text-slate-500 block">Phone &amp; WhatsApp Support</span>
                    <a
                      href="https://wa.me/2348067150130"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-slate-800 hover:text-emerald-700"
                    >
                      08067150130 (+234 806 715 0130)
                    </a>
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2.5 pt-2 border-t border-slate-200">
                <MapPin className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />
                <div>
                  <span className="font-light text-slate-500 block">Official Return Address</span>
                  <span className="text-slate-800 font-normal">
                    Number 2, Asa Road, Aba, Abia State, Nigeria.
                  </span>
                </div>
              </div>

              <div className="p-3 bg-amber-50 rounded border border-amber-200 text-amber-900 text-[11px] leading-relaxed">
                <strong>Important Customer Note:</strong> We recommend contacting our team and obtaining return
                authorization (RMA) before visiting or dispatching any product to our return address.
              </div>
            </div>

            <p className="text-xs text-slate-500 pt-2">
              Thank you for choosing <strong>Guaranteed Tech</strong>. We appreciate your business and remain committed
              to providing dependable enterprise computers, peripherals, and customer support.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
