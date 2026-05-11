import {
  isSemanticSelectionEnabled,
  getQueryCacheStats,
  clearQueryCacheForTests,
} from './semanticToolSelector.js';

describe('semanticToolSelector', () => {
  describe('isSemanticSelectionEnabled', () => {
    const originalEnv = process.env.SEMANTIC_TOOL_SELECTION_ENABLED;

    afterEach(() => {
      if (originalEnv === undefined) {
        delete process.env.SEMANTIC_TOOL_SELECTION_ENABLED;
      } else {
        process.env.SEMANTIC_TOOL_SELECTION_ENABLED = originalEnv;
      }
    });

    test('returns true by default', () => {
      delete process.env.SEMANTIC_TOOL_SELECTION_ENABLED;
      expect(isSemanticSelectionEnabled()).toBe(true);
    });

    test('returns false when env is false', () => {
      process.env.SEMANTIC_TOOL_SELECTION_ENABLED = 'false';
      expect(isSemanticSelectionEnabled()).toBe(false);
    });

    test('returns true when env is true', () => {
      process.env.SEMANTIC_TOOL_SELECTION_ENABLED = 'true';
      expect(isSemanticSelectionEnabled()).toBe(true);
    });
  });

  describe('getQueryCacheStats', () => {
    beforeEach(() => {
      clearQueryCacheForTests();
    });

    test('returns cache size and max size', () => {
      const stats = getQueryCacheStats();
      expect(stats).toHaveProperty('size');
      expect(stats).toHaveProperty('maxSize');
      expect(typeof stats.size).toBe('number');
      expect(typeof stats.maxSize).toBe('number');
    });

    test('starts with empty cache', () => {
      const stats = getQueryCacheStats();
      expect(stats.size).toBe(0);
    });
  });
});
