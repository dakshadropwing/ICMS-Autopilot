/**
 * Shared formatting and date parsing helpers.
 *
 * All dates from the backend are stored in UTC. Naive ISO strings (e.g. "2026-09-11T11:40:00")
 * are automatically parsed with UTC context so local timezone conversions (e.g. IST +05:30)
 * accurately show the exact booking time and event timestamps.
 */
export declare function parseDate(value: string | Date | null | undefined): Date | null;
export declare function formatDate(value: string | Date | null | undefined, locale?: string): string;
export declare function formatDateTime(value: string | Date | null | undefined, locale?: string, options?: Intl.DateTimeFormatOptions): string;
export declare function formatTime(value: string | Date | null | undefined, locale?: string): string;
//# sourceMappingURL=format.d.ts.map