'use client';

import React from 'react';
import { ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import { cn } from '../utils/cn';

export interface SortState<K extends string> {
  key: K;
  dir: 'asc' | 'desc';
}

export interface SortableThProps<K extends string> {
  label: string;
  sortKey: K;
  sort: SortState<K> | null;
  onSort: (key: K) => void;
  align?: 'left' | 'right';
  className?: string;
}

/** <th> that toggles asc/desc/none on click and shows the matching arrow with WCAG AA assistive contrast. */
export function SortableTh<K extends string>({ label, sortKey, sort, onSort, align = 'left', className }: SortableThProps<K>) {
  const active = sort?.key === sortKey;
  return (
    <th
      onClick={() => onSort(sortKey)}
      className={cn(
        'is-sortable font-inherit text-xs uppercase font-semibold tracking-wider text-[var(--text-3,#6b7280)] cursor-pointer select-none p-3',
        align === 'right' && 'text-right',
        className
      )}
    >
      <div className={cn('flex items-center gap-1.5', align === 'right' && 'justify-end')}>
        <span>{label}</span>
        {active ? (
          sort!.dir === 'asc' ? <ArrowUp size={12} className="shrink-0 text-[var(--accent,#2c6e35)]" /> : <ArrowDown size={12} className="shrink-0 text-[var(--accent,#2c6e35)]" />
        ) : (
          <ArrowUpDown size={12} className="opacity-40 shrink-0" />
        )}
      </div>
    </th>
  );
}

export interface DataTableCardProps {
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

/** Wraps .table-card / .data-table — the unified card+table+footer shell with layout overlap prevention. */
export function DataTableCard({ children, footer, className }: DataTableCardProps) {
  return (
    <div className={cn('table-card panel overflow-hidden font-inherit border border-[var(--border,#e5e7eb)] rounded-lg', className)}>
      <div className="overflow-x-auto w-full" style={{ WebkitOverflowScrolling: 'touch' }}>
        <table className="data-table w-full text-sm text-[var(--text-2,#374151)]">{children}</table>
      </div>
      {footer && <div className="table-card__footer p-3 border-t border-[var(--border,#e5e7eb)] bg-[var(--surface-subtle,#f9fafb)]">{footer}</div>}
    </div>
  );
}

/** Full-width empty-state row for an otherwise-empty <tbody>. */
export function TableEmptyRow({ colSpan, children, className }: { colSpan: number; children: React.ReactNode; className?: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className={cn('cell-empty text-center py-12 text-sm text-[var(--text-4,#9ca3af)] font-inherit', className)}>
        {children}
      </td>
    </tr>
  );
}

