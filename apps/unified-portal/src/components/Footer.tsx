'use client';

import Link from "next/link";
import Logo from "./Logo";
import { useTenantConfig } from "@/contexts/TenantConfigContext";

const FOOTER_LINKS = {
  services: [
    { label: "International Courier",  href: "/services" },
    { label: "University Express",      href: "/services" },
    { label: "E-commerce Shipping",     href: "/services" },
    { label: "Heavy Cargo",             href: "/services" },
  ],
  company: [
    { label: "Home",       href: "/" },
    { label: "About Us",   href: "/about" },
    { label: "Services",   href: "/services" },
    { label: "FAQ",        href: "/faq" },
    { label: "Contact",    href: "/contact" },
  ],
  support: [
    { label: "Track Shipment",    href: "/track" },
    { label: "Get a Quote",       href: "/#rate-calculator" },
    { label: "Book Shipment",     href: "/book" },
    { label: "Customer Portal",   href: "/dashboard" },
  ],
};

export default function Footer() {
  const { config } = useTenantConfig();
  const companyName = config?.branding?.white_label_portal_name || config?.company_name || "International Courier & Freight Services";
  const contactEmail = config?.email ?? null;
  const contactPhone = config?.phone ?? null;

  return (
    <footer className="bg-[#0F2B13] text-emerald-100/70 mt-auto border-t border-[#17451E]">
      <div className="max-w-7xl mx-auto px-6 lg:px-8 pt-16 pb-8">

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-10 mb-12">

          {/* Brand column */}
          <div className="lg:col-span-2">
            {/* Logo */}
            <div className="mb-4">
              <Logo size="md" variant="light" />
            </div>
            <p className="text-sm text-gray-500 leading-relaxed max-w-xs">
              {companyName} — trusted since 2006 for reliable international shipping from India.
            </p>
            {(contactEmail || contactPhone) && (
              <div className="flex flex-col gap-2 mt-5 text-sm">
                {contactEmail && (
                  <a href={`mailto:${contactEmail}`} className="flex items-center gap-2 hover:text-white transition-colors">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                      <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
                      <polyline points="22,6 12,13 2,6"/>
                    </svg>
                    {contactEmail}
                  </a>
                )}
                {contactPhone && (
                  <a href={`tel:${contactPhone}`} className="flex items-center gap-2 hover:text-white transition-colors">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                      <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 11a19.79 19.79 0 01-3.07-8.67A2 2 0 012 .18h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.91 7.91a16 16 0 006.08 6.08l1.3-1.3a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z"/>
                    </svg>
                    {contactPhone}
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Services */}
          <div>
            <h4 className="text-white text-sm font-bold uppercase tracking-widest mb-6">Services</h4>
            <ul className="space-y-3 text-sm">
              {FOOTER_LINKS.services.map(l => (
                <li key={l.label}>
                  <Link href={l.href} className="hover:text-emerald-300 transition-colors">{l.label}</Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Company */}
          <div>
            <h4 className="text-white text-sm font-bold uppercase tracking-widest mb-6">Company</h4>
            <ul className="space-y-3 text-sm">
              {FOOTER_LINKS.company.map(l => (
                <li key={l.label}>
                  <Link href={l.href} className="hover:text-emerald-300 transition-colors">{l.label}</Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Support */}
          <div>
            <h4 className="text-white text-sm font-bold uppercase tracking-widest mb-6">Support</h4>
            <ul className="space-y-3 text-sm">
              {FOOTER_LINKS.support.map(l => (
                <li key={l.label}>
                  <Link href={l.href} className="hover:text-emerald-300 transition-colors">{l.label}</Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="border-t border-[#17451E] pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-emerald-100/50">
          <p>© {new Date().getFullYear()} {companyName}. All rights reserved.</p>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
            <span className="font-semibold text-emerald-100/70">All systems operational</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
