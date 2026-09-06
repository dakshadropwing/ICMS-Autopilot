'use client';

import { LucideIcon } from 'lucide-react';
import { ReactNode } from 'react';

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
  return (
    <div className="mb-6 p-4 md:p-5 bg-white/90 backdrop-blur-md rounded-2xl border border-slate-200/80 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] transition-all hover:border-slate-300">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        {/* Left: icon + title cluster */}
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-md shadow-indigo-500/20"
            style={{ background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)' }}
          >
            <Icon size={19} className="text-white" strokeWidth={2.2} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg md:text-xl font-extrabold tracking-tight text-slate-900">
                {title}
              </h1>
              {stat && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] border border-[var(--brand-tint-border,#C6E6C9)]/60 shadow-2xs">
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

