const pad = (n, w = 2) => String(Math.trunc(Math.abs(Number(n) || 0))).padStart(w, '0');

/**
 * Local ISO-8601 timestamp with timezone offset.
 * Example: 2026-04-13T11:06:53.142+08:00
 */
export const formatFileLogTimestamp = (date = new Date()) => {
    const d = date instanceof Date ? date : new Date(date);
    const tzOffsetMinutes = -d.getTimezoneOffset();
    const sign = tzOffsetMinutes >= 0 ? '+' : '-';
    const absMinutes = Math.abs(tzOffsetMinutes);
    const tzHours = Math.floor(absMinutes / 60);
    const tzMinutes = absMinutes % 60;
    return [
        `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
        `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`,
        `${sign}${pad(tzHours)}:${pad(tzMinutes)}`
    ].join('');
};

/**
 * Local file-safe timestamp for log filenames.
 * Example: 2026-04-13T11-06-53-142+08-00
 */
export const formatFileLogTimestampForFilename = (date = new Date()) => (
    formatFileLogTimestamp(date).replace(/[:.]/g, '-')
);

