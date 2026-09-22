'use client';

import { LucideIcon } from 'lucide-react';
import { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { getCategoryStyleForPath } from './navCategoryStyles';

/**
 * Unified page header — handles icon, title, stat badge, description,
 * action buttons, and filter children with a high-end visual aesthetic.
 */
export default function PageIntro({
  icon: Icon,
  title,
  description,
  stat,
  actions,
  children,
}: {
  icon: LucideIcon;
  title: string;
  /** Short subtitle shown under the title. Keep it to one line. */
  description?: string;
  /** Optional at-a-glance figure, e.g. "45 shipments". */
  stat?: string;
  /** Right-aligned action buttons (Refresh, Export CSV, etc.) */
  actions?: ReactNode;
  /** Inline content below the header row — e.g. filter pills */
  children?: ReactNode;
}) {
  const pathname = usePathname();
  const accent = getCategoryStyleForPath(pathname || '');

  return (
    <div className="premium-bezel mb-6 p-4 md:p-5 transition-all">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        {/* Left: icon + title cluster */}
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-lg shadow-indigo-950/10"
            style={{ background: accent.gradient }}
          >
            <Icon size={19} className="text-white" strokeWidth={2.2} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg md:text-xl font-extrabold tracking-tight text-slate-900">
                {title}
              </h1>
              {stat && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-[var(--brand-light)] text-[var(--brand-hover)] border border-[var(--brand-muted)] shadow-2xs">
                  {stat}
                </span>
              )}
            </div>
            {description && (
              <p className="mt-0.5 text-xs md:text-sm font-medium text-slate-500 max-w-2xl leading-relaxed">
                {description}
              </p>
            )}
          </div>
        </div>

        {/* Right: action buttons */}
        {actions && (
          <div className="flex items-center gap-2 flex-shrink-0">
            {actions}
          </div>
        )}
      </div>

      {/* Optional children row (filter pills, tabs, etc.) */}
      {children && (
        <div className="mt-3.5 pt-3 border-t border-slate-100 flex items-center gap-2 flex-wrap">
          {children}
        </div>
      )}
    </div>
  );
}

