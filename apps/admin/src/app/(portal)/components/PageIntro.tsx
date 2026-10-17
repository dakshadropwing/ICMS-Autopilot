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
    <div className="crm-smooth flex flex-col gap-6 mb-2">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        {/* Left: Title & Description */}
        <div className="min-w-0 flex items-start gap-3">
          {Icon && (
            <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)]">
              <Icon size={16} className="text-[var(--text-subtle)]" strokeWidth={2.2} />
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
                {title}
              </h1>
              {stat && (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-default)] tracking-wide uppercase">
                  {stat}
                </span>
              )}
            </div>
            {description && (
              <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm max-w-2xl">
                {description}
              </p>
            )}
          </div>
        </div>

        {/* Right: action buttons */}
        {actions && (
          <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
            {actions}
          </div>
        )}
      </header>

      {/* Optional children row (filter pills, tabs, etc.) */}
      {children && (
        <div className="pt-2 flex items-center gap-2 flex-wrap">
          {children}
        </div>
      )}
    </div>
  );
}

