/**
 * RFC-4180 CSV helpers.
 * Every field is quoted and embedded quotes are doubled. String values that
 * start with a spreadsheet formula trigger (= + - @ tab CR) get a leading
 * single quote so Excel and Sheets treat them as text.
 */
export function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return '""';
  if (typeof value === 'number') return `"${String(value)}"`;
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function downloadCsv(filename: string, rows: unknown[][]): void {
  const content = rows.map((row) => row.map(csvEscape).join(',')).join('\r\n');
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
