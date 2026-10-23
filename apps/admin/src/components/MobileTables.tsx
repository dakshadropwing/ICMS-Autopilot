'use client';

import { useEffect } from 'react';

/**
 * Below the `md` breakpoint wide data tables are rendered as stacked cards (see the
 * `table[data-cards]` rules in globals.css). Every <td> is tagged with its column header so the
 * card can show "label: value" rows. Tables that must stay tabular (print sheets, the invoice
 * view) opt out with `data-no-cards` or by living inside `.print-sheet` / `[data-print-root]`.
 */
const QUERY = '(max-width: 767px)';
const OPT_OUT = '.print-sheet, [data-print-root], [data-no-cards]';

function headerLabels(table: HTMLTableElement): string[] {
  const rows = table.tHead?.rows;
  if (!rows || rows.length === 0) return [];
  const row = rows[rows.length - 1];
  const labels: string[] = [];
  for (const th of Array.from(row.cells)) {
    const clone = th.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('select, option, svg, script, style').forEach((n) => n.remove());
    const text = (th.getAttribute('aria-label') || clone.textContent || '').replace(/\s+/g, ' ').trim();
    for (let i = 0; i < Math.max(th.colSpan, 1); i++) labels.push(i === 0 ? text : '');
  }
  return labels;
}

function prepare(table: HTMLTableElement) {
  if (table.closest(OPT_OUT)) return;
  const labels = headerLabels(table);
  if (labels.length === 0) return;
  table.setAttribute('data-cards', '');
  for (const body of Array.from(table.tBodies)) {
    for (const tr of Array.from(body.rows)) {
      const cells = Array.from(tr.cells);
      cells.forEach((td, i) => {
        if (td.colSpan > 1 && cells.length === 1) return;
        const label = cells.length === labels.length ? labels[i] : '';
        if (label) td.setAttribute('data-label', label);
        else td.removeAttribute('data-label');
        const text = (td.textContent || '').trim();
        if (!text && !td.querySelector('button, a, input, select, svg, img')) td.setAttribute('data-empty', '');
        else td.removeAttribute('data-empty');
      });
    }
  }
}

export default function MobileTables() {
  useEffect(() => {
    const mq = window.matchMedia(QUERY);
    let frame = 0;
    const run = () => {
      frame = 0;
      if (!mq.matches) return;
      document.querySelectorAll<HTMLTableElement>('main table, [role="dialog"] table').forEach(prepare);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(run);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    mq.addEventListener('change', schedule);
    schedule();
    return () => {
      observer.disconnect();
      mq.removeEventListener('change', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
