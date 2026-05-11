
/**
 * Converts a YYYY-MM-DD date string to a timestamp representing the start of that day (00:00:00.000)
 * in the local timezone.
 * @param dateStr YYYY-MM-DD string
 * @returns timestamp in milliseconds
 */
export const getStartOfDayTimestamp = (dateStr: string): number => {
  if (!dateStr) return 0;
  const [y, m, d] = dateStr.split('-').map(Number);
  // Note: Month is 0-indexed in Date constructor
  return new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
};

/**
 * Converts a YYYY-MM-DD date string to a timestamp representing the end of that day (23:59:59.999)
 * in the local timezone.
 * @param dateStr YYYY-MM-DD string
 * @returns timestamp in milliseconds
 */
export const getEndOfDayTimestamp = (dateStr: string): number => {
  if (!dateStr) return 0;
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
};

/**
 * Formats a timestamp back to YYYY-MM-DD string.
 * @param ts timestamp in milliseconds
 * @returns YYYY-MM-DD string
 */
export const formatDateFromTimestamp = (ts: number): string => {
  if (!ts) return '';
  const date = new Date(ts);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
