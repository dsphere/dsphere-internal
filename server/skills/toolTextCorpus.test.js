import { buildToolCorpus, getToolSearchTexts, getAllUsageHints } from './toolTextCorpus.js';

describe('toolTextCorpus', () => {
  describe('buildToolCorpus', () => {
    test('returns non-empty corpus array', () => {
      const corpus = buildToolCorpus();
      expect(Array.isArray(corpus)).toBe(true);
      expect(corpus.length).toBeGreaterThan(0);
    });

    test('corpus entries have all required fields', () => {
      const corpus = buildToolCorpus();
      const sample = corpus.slice(0, 20);
      
      for (const entry of sample) {
        expect(entry).toHaveProperty('name');
        expect(entry).toHaveProperty('description');
        expect(entry).toHaveProperty('usageHint');
        expect(entry).toHaveProperty('searchText');
        expect(entry).toHaveProperty('module');
      }
    });

    test('name is non-empty string', () => {
      const corpus = buildToolCorpus();
      for (const entry of corpus) {
        expect(typeof entry.name).toBe('string');
        expect(entry.name.length).toBeGreaterThan(0);
      }
    });

    test('module is extracted from name prefix', () => {
      const corpus = buildToolCorpus();
      for (const entry of corpus) {
        const expectedModule = entry.name.split('.')[0];
        expect(entry.module).toBe(expectedModule);
      }
    });

    test('searchText combines name, description, and usageHint', () => {
      const corpus = buildToolCorpus();
      const withDescription = corpus.find(e => e.description && e.description.length > 0);
      
      if (withDescription) {
        expect(withDescription.searchText).toContain(withDescription.description.substring(0, 20));
      }
    });

    test('contains expected tool modules', () => {
      const corpus = buildToolCorpus();
      const modules = new Set(corpus.map(e => e.module));
      
      const expectedModules = ['tickets', 'customers', 'members', 'tasks'];
      for (const mod of expectedModules) {
        expect(modules.has(mod)).toBe(true);
      }
    });
  });

  describe('getToolSearchTexts', () => {
    test('returns same corpus as buildToolCorpus', () => {
      const searchTexts = getToolSearchTexts();
      const corpus = buildToolCorpus();
      
      expect(searchTexts.length).toBe(corpus.length);
      expect(searchTexts[0].name).toBe(corpus[0].name);
    });
  });

  describe('getAllUsageHints', () => {
    test('returns object with tool name keys', () => {
      const hints = getAllUsageHints();
      expect(typeof hints).toBe('object');
      expect(hints).not.toBe(null);
    });

    test('hints values are strings', () => {
      const hints = getAllUsageHints();
      for (const [key, value] of Object.entries(hints)) {
        expect(typeof key).toBe('string');
        expect(typeof value).toBe('string');
      }
    });

    test('contains some expected tool hints', () => {
      const hints = getAllUsageHints();
      const toolNames = Object.keys(hints);
      expect(toolNames.length).toBeGreaterThan(0);
    });
  });
});
