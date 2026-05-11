import { describe, expect, test } from '@jest/globals';
import {
  configVersionFromTemplateRow,
  maxConfigVersionFromTemplateRows,
} from '../../modules/capacity_assessment/capacityAssessment.versioning.js';

describe('capacityAssessment.versioning', () => {
  test('configVersionFromTemplateRow prefers updated_at ms', () => {
    const d = new Date('2026-01-02T03:04:05.000Z');
    expect(
      configVersionFromTemplateRow({
        id: 99n,
        updated_at: d,
      }),
    ).toBe(d.getTime());
  });

  test('maxConfigVersionFromTemplateRows is 0 for empty', () => {
    expect(maxConfigVersionFromTemplateRows([])).toBe(0);
    expect(maxConfigVersionFromTemplateRows(null)).toBe(0);
  });

  test('maxConfigVersionFromTemplateRows takes max', () => {
    const a = new Date('2026-01-01T00:00:00.000Z');
    const b = new Date('2026-06-01T00:00:00.000Z');
    expect(
      maxConfigVersionFromTemplateRows([
        { id: 1n, updated_at: a },
        { id: 2n, updated_at: b },
      ]),
    ).toBe(b.getTime());
  });

  test('handles undefined updated_at', () => {
    const result = configVersionFromTemplateRow({ id: 1n, updated_at: undefined });
    expect(result).toBeDefined();
  });

  test('handles empty rows array', () => {
    expect(maxConfigVersionFromTemplateRows([])).toBe(0);
  });
});
