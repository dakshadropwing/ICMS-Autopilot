'use client';

import { LucideIcon } from 'lucide-react';

/**
 * A short description card shown at the top of every admin page — what this
 * screen is for and what an admin would come here to do, in one sentence.
 * Pages accumulate faster than anyone documents them; this keeps the
 * explanation attached to the screen itself instead of a wiki nobody opens.
 */
export default function PageIntro({
  icon: Icon,
  title,
  description,
  stat,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  /** Optional single at-a-glance figure, e.g. "45 shipments in the last 30 days". */
  stat?: string;
}) {
  return (
    <div
      className="flex items-start gap-3 rounded-xl border px-4 py-3.5 mb-6"
      style={{
        background: 'var(--brand-light)',
        borderColor: 'var(--border-default)',
      }}
    >
      <div
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
        style={{ background: 'var(--brand-primary)' }}
      >
        <Icon size={18} className="text-white" strokeWidth={2.25} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h1 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{title}</h1>
          {stat && (
            <span className="text-xs font-semibold" style={{ color: 'var(--brand-primary)' }}>{stat}</span>
          )}
        </div>
        <p className="mt-0.5 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{description}</p>
      </div>
    </div>
  );
}
