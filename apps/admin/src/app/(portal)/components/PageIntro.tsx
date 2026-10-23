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
  icon?: LucideIcon;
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
    <div className="crm-smooth flex flex-col gap-4 mb-6">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        {/* Left: Title & Description */}
        <div className="min-w-0 flex items-start gap-3">
          {Icon && (
            <div className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xs">
              <Icon size={18} className="text-slate-700 dark:text-slate-200" strokeWidth={2.2} />
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {title}
              </h1>
              {stat && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 tracking-wide uppercase">
                  {stat}
                </span>
              )}
            </div>
            {description && (
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-3xl">
                {description}
              </p>
            )}
          </div>
        </div>

        {/* Right: action buttons */}
        {actions && (
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full [&>div]:flex-wrap [&>div]:min-w-0 [&>div]:max-w-full">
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
