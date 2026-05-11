/**
 * Format mixed date-like values into a stable YYYY-MM-DD string for UI display.
 * - Accepts raw date strings (including ISO datetime) or other primitive values.
 * - Returns `fallback` when input is empty.
 * - Returns original text when parsing fails.
 */
/**
 * Format a date-like value into MM/DD HH:mm (e.g. 03/17 14:30), omitting year.
 */
export const formatDateTimeShort = (value: unknown, fallback = '-'): string => {
  const text = String(value ?? '').trim();
  if (!text) return fallback;
  const d = new Date(text);
  if (Number.isNaN(d.getTime())) return fallback;
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hour = String(d.getHours()).padStart(2, '0');
  const minute = String(d.getMinutes()).padStart(2, '0');
  return `${month}/${day} ${hour}:${minute}`;
};

export const formatDateForDisplay = (value: unknown, fallback = '-'): string => {
  const text = String(value ?? '').trim();
  if (!text) return fallback;
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);

  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return text;

  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
