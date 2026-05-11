
import { describe, it, expect } from '@jest/globals';
import { getStartOfDayTimestamp, getEndOfDayTimestamp, formatDateFromTimestamp } from '../licenseDateUtils';

describe('License Date Utils', () => {
  // Use a fixed date for testing: 2024-10-17
  // Note: Date parsing depends on local timezone.
  // We assume the input string is "YYYY-MM-DD" and represents a local date.
  
  it('should convert date string to start of day timestamp', () => {
    const dateStr = '2024-10-17';
    const ts = getStartOfDayTimestamp(dateStr);
    
    const date = new Date(ts);
    expect(date.getFullYear()).toBe(2024);
    expect(date.getMonth()).toBe(9); // 0-indexed
    expect(date.getDate()).toBe(17);
    expect(date.getHours()).toBe(0);
    expect(date.getMinutes()).toBe(0);
    expect(date.getSeconds()).toBe(0);
    expect(date.getMilliseconds()).toBe(0);
  });

  it('should convert date string to end of day timestamp', () => {
    const dateStr = '2026-10-31';
    const ts = getEndOfDayTimestamp(dateStr);
    
    const date = new Date(ts);
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(9); // 0-indexed
    expect(date.getDate()).toBe(31);
    expect(date.getHours()).toBe(23);
    expect(date.getMinutes()).toBe(59);
    expect(date.getSeconds()).toBe(59);
    expect(date.getMilliseconds()).toBe(999);
  });

  it('should format timestamp back to YYYY-MM-DD string', () => {
    const dateStr = '2024-10-17';
    const startTs = getStartOfDayTimestamp(dateStr);
    const endTs = getEndOfDayTimestamp(dateStr);
    
    expect(formatDateFromTimestamp(startTs)).toBe(dateStr);
    expect(formatDateFromTimestamp(endTs)).toBe(dateStr);
  });

  it('should handle empty input gracefully', () => {
    expect(getStartOfDayTimestamp('')).toBe(0);
    expect(getEndOfDayTimestamp('')).toBe(0);
    expect(formatDateFromTimestamp(0)).toBe('');
  });
});
