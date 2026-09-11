/**
 * Shared formatting and date parsing helpers.
 *
 * All dates from the backend are stored in UTC. Naive ISO strings (e.g. "2026-09-11T11:40:00")
 * are automatically parsed with UTC context so local timezone conversions (e.g. IST +05:30)
 * accurately show the exact booking time and event timestamps.
 */
export function parseDate(value) {
    if (!value)
        return null;
    if (value instanceof Date)
        return isNaN(value.getTime()) ? null : value;
    let str = String(value).trim();
    if (!str)
        return null;
    if (str.includes('T') && !str.endsWith('Z') && !/[+-]\d{2}(:\d{2})?$/.test(str)) {
        str = `${str}Z`;
    }
    const date = new Date(str);
    return isNaN(date.getTime()) ? null : date;
}
export function formatDate(value, locale = 'en-IN') {
    const d = parseDate(value);
    if (!d)
        return '—';
    return d.toLocaleDateString(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
}
export function formatDateTime(value, locale = 'en-IN', options) {
    const d = parseDate(value);
    if (!d)
        return '—';
    const defaultOpts = {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
    };
    return d.toLocaleString(locale, options || defaultOpts);
}
export function formatTime(value, locale = 'en-IN') {
    const d = parseDate(value);
    if (!d)
        return '—';
    return d.toLocaleTimeString(locale, {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
    });
}
//# sourceMappingURL=format.js.map