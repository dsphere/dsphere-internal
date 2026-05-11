import {
  normalizeQuery,
  hashQuery,
  calculateConfidence,
} from './toolCallMemory.service.js';

describe('toolCallMemory', () => {
  describe('normalizeQuery', () => {
    test('converts to lowercase', () => {
      expect(normalizeQuery('HELLO WORLD')).toBe('hello world');
    });

    test('trims whitespace', () => {
      expect(normalizeQuery('  hello  ')).toBe('hello');
    });

    test('collapses multiple spaces', () => {
      expect(normalizeQuery('hello    world')).toBe('hello world');
    });

    test('handles empty string', () => {
      expect(normalizeQuery('')).toBe('');
    });

    test('handles null/undefined', () => {
      expect(normalizeQuery(null)).toBe('');
      expect(normalizeQuery(undefined)).toBe('');
    });

    test('combined normalization', () => {
      expect(normalizeQuery('  HELLO   World  ')).toBe('hello world');
    });
  });

  describe('hashQuery', () => {
    test('returns 64-character hex string', () => {
      const hash = hashQuery('hello world');
      expect(hash).toHaveLength(64);
      expect(/^[0-9a-f]+$/.test(hash)).toBe(true);
    });

    test('same input produces same hash', () => {
      const hash1 = hashQuery('test query');
      const hash2 = hashQuery('test query');
      expect(hash1).toBe(hash2);
    });

    test('different inputs produce different hashes', () => {
      const hash1 = hashQuery('query one');
      const hash2 = hashQuery('query two');
      expect(hash1).not.toBe(hash2);
    });
  });

  describe('calculateConfidence', () => {
    test('returns 0.5 for zero counts', () => {
      expect(calculateConfidence(0, 0)).toBe(0.5);
    });

    test('high success rate gives high confidence', () => {
      const confidence = calculateConfidence(10, 0);
      expect(confidence).toBeGreaterThan(0.7);
    });

    test('high failure rate gives low confidence', () => {
      const confidence = calculateConfidence(0, 10);
      expect(confidence).toBeLessThan(0.3);
    });

    test('mixed results give moderate confidence', () => {
      const confidence = calculateConfidence(5, 5);
      expect(confidence).toBeGreaterThan(0.2);
      expect(confidence).toBeLessThan(0.75);
    });

    test('more data points narrow confidence interval', () => {
      const lowN = calculateConfidence(5, 5);
      const highN = calculateConfidence(50, 50);
      expect(Math.abs(highN - 0.5)).toBeLessThan(Math.abs(lowN - 0.5));
    });

    test('confidence is always between 0 and 1', () => {
      for (let s = 0; s <= 20; s++) {
        for (let f = 0; f <= 20; f++) {
          const conf = calculateConfidence(s, f);
          expect(conf).toBeGreaterThanOrEqual(0);
          expect(conf).toBeLessThanOrEqual(1);
        }
      }
    });
  });
});
