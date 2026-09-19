/**
 * Audit log values (`old_value`/`new_value`) are raw JSON strings straight
 * from the database — never meant to be shown to a human verbatim. These
 * helpers turn them into something readable instead of dumping the raw
 * JSON (or a mid-object truncation of it) into the UI.
 */

/** Pretty-print a stored JSON string for the detail drawer. Falls back to
 * the raw string unchanged if it isn't valid JSON. */
export function prettyJson(value: string | null | undefined): string {
  if (!value) return '';
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

/** One-line summary for a table cell: "status → suspended, plan_id → 3"
 * instead of a JSON blob truncated mid-object. Falls back to the raw
 * string (short values only) if it isn't valid JSON. */
export function summarizeAuditValue(newValue: string | null | undefined): string {
  if (!newValue) return '—';
  try {
    const parsed = JSON.parse(newValue);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const entries = Object.entries(parsed as Record<string, unknown>);
      if (entries.length === 0) return '—';
      return entries
        .slice(0, 3)
        .map(([k, v]) => `${k} → ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
        .join(', ') + (entries.length > 3 ? ', …' : '');
    }
    return String(parsed);
  } catch {
    return newValue;
  }
}

/** What a table cell should show: the human-written reason if present,
 * otherwise a summarized version of the raw change record. */
export function auditCellText(reason: string | null | undefined, newValue: string | null | undefined): string {
  if (reason && reason.trim()) return reason;
  return summarizeAuditValue(newValue);
}
