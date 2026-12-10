'use client';

import Link from 'next/link';
import { Mail, Phone } from 'lucide-react';
import Logo from './Logo';
import { useTenantConfig } from '@/contexts/TenantConfigContext';

const FOOTER_LINKS = {
  services: [
    { label: 'International Courier', href: '/services#express' },
    { label: 'University Express',    href: '/services#student' },
    { label: 'E-commerce Shipping',   href: '/services#customs' },
    { label: 'Heavy Cargo',           href: '/services#pickup' },
  ],
  company: [
    { label: 'Home', href: '/' },
    { label: 'About Us', href: '/about' },
    { label: 'Services', href: '/services' },
    { label: 'Blog & Guides', href: '/blog' },
    { label: 'FAQ', href: '/faq' },
    { label: 'Terms & Conditions', href: '/terms' },
    { label: 'Privacy Policy', href: '/privacy' },
    { label: 'Contact', href: '/contact' },
  ],
  support: [
    { label: 'Help & FAQ', href: '/faq' },
    { label: 'Live Support', href: '/dashboard/support' },
    { label: 'Track Shipment', href: '/track' },
    { label: 'Get a Quote', href: '/#rate-calculator' },
    { label: 'Book Shipment', href: '/book' },
    { label: 'Login', href: '/login' },
  ],
};

export default function Footer() {
  const { config, isShippySoft } = useTenantConfig();
  const companyName =
    config?.branding?.white_label_portal_name ||
    config?.company_name ||
    (isShippySoft ? 'Shippy Soft' : 'ICMS-AUTOPILOT');
  const contactEmail = config?.email ?? null;
  const contactPhone = config?.phone ?? null;

  return (
    <footer className={`mt-auto border-t print:hidden ${isShippySoft ? 'border-blue-900/60 bg-[#0B192C] text-slate-300' : 'border-[#1E4D25] bg-[#0A1F0D] text-slate-300'}`}>
      <div className="mx-auto max-w-7xl px-6 pb-8 pt-16 lg:px-8">
        <div className="mb-12 grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <div className="mb-4">
              <Logo size="md" variant="light" />
            </div>
            <p className="max-w-xs text-sm leading-relaxed text-slate-300" suppressHydrationWarning>
              {companyName}. {isShippySoft ? 'Next-generation intelligent international shipping and automated logistics.' : 'Direct verified rates, automated customs clearance, and global air courier dispatch.'}
            </p>

            {(contactEmail || contactPhone) && (
              <div className="mt-5 flex flex-col gap-2 text-sm">
                {contactEmail && (
                  <a
                    href={`mailto:${contactEmail}`}
                    className="flex min-w-0 items-center gap-2 transition-colors hover:text-white"
                  >
                    <Mail size={14} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                    <span className="min-w-0 break-all">{contactEmail}</span>
                  </a>
                )}
                {contactPhone && (
                  <a
                    href={`tel:${contactPhone.replace(/\s+/g, '')}`}
                    className="flex min-w-0 items-center gap-2 transition-colors hover:text-white"
                  >
                    <Phone size={14} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                    <span className="min-w-0 break-all">{contactPhone}</span>
                  </a>
                )}
              </div>
            )}
          </div>

          {(
            [
              ['Services', FOOTER_LINKS.services],
              ['Company', FOOTER_LINKS.company],
              ['Support', FOOTER_LINKS.support],
            ] as const
          ).map(([heading, links]) => (
            <div key={heading}>
              <h4 className="mb-6 text-sm font-medium uppercase tracking-widest text-white">
                {heading}
              </h4>
              <ul className="space-y-3 text-sm">
                {links.map((link) => (
                  <li key={link.label}>
                    <Link href={link.href} className="transition-colors hover:text-yellow-400">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/*
         * The previous bottom bar carried an "All systems operational" badge with
         * a pulsing, glowing dot. Nothing was behind it: no health check, no
         * status feed, just a hardcoded string. Publishing an uptime claim the
         * app cannot substantiate is worse than publishing none, so it is gone
         * rather than restyled. If a real status endpoint lands, this is the
         * place to surface it.
         */}
        <div className="flex flex-col items-center justify-between gap-3 border-t border-blue-900/60 pt-6 text-xs text-slate-400 sm:flex-row">
          <p>
            &copy; {new Date().getFullYear()} {companyName}. All rights reserved.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/terms" className="transition-colors hover:text-white">
              Terms &amp; Conditions
            </Link>
            <Link href="/privacy" className="transition-colors hover:text-white">
              Privacy Policy
            </Link>
            <Link href="/contact" className="transition-colors hover:text-white">
              Contact
            </Link>
          </div>
        </div>

        {/* Build attribution. Kept on its own row below the copyright so it
            reads as the builder's credit rather than part of the tenant's own
            legal line, which matters on white-labelled portals where
            companyName is the customer's brand. */}
        <div className="mt-4 flex justify-center border-t border-blue-950/80 pt-4">
          <p className="text-[11px] font-normal tracking-wide text-slate-400">
            Powered by{' '}
            <span className="font-medium text-slate-200">Fenixa Solutions</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
