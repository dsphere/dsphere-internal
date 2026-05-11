import {
  searchTools,
  getIndexStatus,
  isIndexReady,
  resetIndexForTests,
  getToolCorpusForDebug,
} from './toolEmbeddingIndex.service.js';

describe('toolEmbeddingIndex', () => {
  beforeEach(() => {
    resetIndexForTests();
  });

  describe('getToolCorpusForDebug', () => {
    test('returns non-empty corpus', () => {
      const corpus = getToolCorpusForDebug();
      expect(Array.isArray(corpus)).toBe(true);
      expect(corpus.length).toBeGreaterThan(0);
    });

    test('corpus entries have required fields', () => {
      const corpus = getToolCorpusForDebug();
      for (const entry of corpus.slice(0, 10)) {
        expect(entry).toHaveProperty('name');
        expect(entry).toHaveProperty('description');
        expect(entry).toHaveProperty('searchText');
        expect(entry).toHaveProperty('module');
        expect(typeof entry.name).toBe('string');
        expect(entry.name.length).toBeGreaterThan(0);
      }
    });

    test('corpus entries have module prefix matching name', () => {
      const corpus = getToolCorpusForDebug();
      for (const entry of corpus.slice(0, 10)) {
        const expectedModule = entry.name.split('.')[0];
        expect(entry.module).toBe(expectedModule);
      }
    });
  });

  describe('getIndexStatus', () => {
    test('returns not initialized before init', () => {
      const status = getIndexStatus();
      expect(status.initialized).toBe(false);
      expect(status.toolCount).toBe(0);
    });
  });

  describe('isIndexReady', () => {
    test('returns false before initialization', () => {
      expect(isIndexReady()).toBe(false);
    });
  });

  describe('searchTools', () => {
    test('returns empty array when index not initialized', () => {
      const results = searchTools([0.1, 0.2, 0.3], 5);
      expect(results).toEqual([]);
    });
  });
});
