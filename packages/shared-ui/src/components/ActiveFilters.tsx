'use client';

import React from 'react';
import { Filter, X } from 'lucide-react';

export interface FilterChipProps {
  label: string;
  onRemove: () => void;
}

/** A single removable "Name: foo" chip inside an ActiveFilters bar. */
export function FilterChip({ label, onRemove }: FilterChipProps) {
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-full text-xs font-medium text-[var(--text-secondary)]">
      {label}
      <button
        type="button"
        onClick={onRemove}
        className="text-[var(--text-muted)] hover:text-red-500 transition-colors"
        aria-label={`Remove ${label} filter`}
      >
        <X size={12} />
      </button>
    </span>
  );
}

export interface ActiveFiltersProps {
  count: number;
  onClearAll: () => void;
  children: React.ReactNode;
}

/** Bar of active-filter chips with a count label and a "Clear all" action. Renders nothing when count is 0. */
export function ActiveFilters({ count, onClearAll, children }: ActiveFiltersProps) {
  if (count === 0) return null;
  return (
    <div className="px-4 py-2.5 bg-[var(--bg-page)] border border-[var(--border-default)] rounded-xl flex items-center justify-between flex-wrap gap-2">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs font-semibold text-[var(--text-muted)] flex items-center gap-1 shrink-0">
          <Filter size={12} /> {count} active
        </span>
        {children}
      </div>
      <button
        type="button"
        onClick={onClearAll}
        className="text-xs text-[var(--brand-primary)] hover:underline font-semibold shrink-0"
      >
        Clear all
      </button>
    </div>
  );
}
