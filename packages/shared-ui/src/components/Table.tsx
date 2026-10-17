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
}

/** <th> that toggles asc/desc/none on click and shows the matching arrow — the sort affordance every data table in this app needs. */
export function SortableTh<K extends string>({ label, sortKey, sort, onSort, align = 'left' }: SortableThProps<K>) {
  const active = sort?.key === sortKey;
  return (
    <th onClick={() => onSort(sortKey)} className={cn('is-sortable', align === 'right' && 'text-right')}>
      <div className={cn('flex items-center gap-1.5', align === 'right' && 'justify-end')}>
        <span>{label}</span>
        {active ? (
          sort!.dir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />
        ) : (
          <ArrowUpDown size={12} className="opacity-40" />
        )}
      </div>
    </th>
  );
}

export interface DataTableCardProps {
  children: React.ReactNode;
  footer?: React.ReactNode;
}

/** Wraps .table-card / .data-table from globals.css — the unified card+table+footer shell. */
export function DataTableCard({ children, footer }: DataTableCardProps) {
  return (
    <div className="table-card">
      <div className="overflow-x-auto">
        <table className="data-table">{children}</table>
      </div>
      {footer && <div className="table-card__footer">{footer}</div>}
    </div>
  );
}

/** Full-width empty-state row for an otherwise-empty <tbody>. */
export function TableEmptyRow({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="cell-empty">
        {children}
      </td>
    </tr>
  );
}
