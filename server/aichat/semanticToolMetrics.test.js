import {
  recordToolSelection,
  recordEmbeddingCacheHit,
  recordEmbeddingCacheMiss,
  getMetrics,
  resetMetrics,
} from './semanticToolMetrics.service.js';

describe('semanticToolMetrics', () => {
  beforeEach(() => {
    resetMetrics();
  });

  describe('recordToolSelection', () => {
    test('increments total count', () => {
      recordToolSelection({ fromMemory: false, fallbackUsed: false, latencyMs: 50 });
      const metrics = getMetrics();
      expect(metrics.selections.total).toBe(1);
    });

    test('tracks memory hits', () => {
      recordToolSelection({ fromMemory: true, fallbackUsed: false, latencyMs: 10, confidence: 0.95 });
      const metrics = getMetrics();
      expect(metrics.selections.memory.count).toBe(1);
      expect(metrics.memory.hits).toBe(1);
    });

    test('tracks fallback usage', () => {
      recordToolSelection({ fromMemory: false, fallbackUsed: true, latencyMs: 5 });
      const metrics = getMetrics();
      expect(metrics.selections.fallback.count).toBe(1);
      expect(metrics.memory.misses).toBe(1);
    });

    test('tracks semantic selection', () => {
      recordToolSelection({ fromMemory: false, fallbackUsed: false, latencyMs: 100 });
      const metrics = getMetrics();
      expect(metrics.selections.semantic.count).toBe(1);
      expect(metrics.memory.misses).toBe(1);
    });

    test('tracks latency samples', () => {
      recordToolSelection({ fromMemory: false, fallbackUsed: false, latencyMs: 50 });
      recordToolSelection({ fromMemory: false, fallbackUsed: false, latencyMs: 100 });
      recordToolSelection({ fromMemory: false, fallbackUsed: false, latencyMs: 75 });
      const metrics = getMetrics();
      expect(metrics.selections.latency.count).toBe(3);
      expect(metrics.selections.latency.avg).toBe(75);
    });
  });

  describe('recordEmbeddingCacheHit', () => {
    test('increments cache hit count', () => {
      recordEmbeddingCacheHit();
      recordEmbeddingCacheHit();
      const metrics = getMetrics();
      expect(metrics.embedding.cacheHits).toBe(2);
    });
  });

  describe('recordEmbeddingCacheMiss', () => {
    test('increments cache miss count and records latency', () => {
      recordEmbeddingCacheMiss(150);
      recordEmbeddingCacheMiss(200);
      const metrics = getMetrics();
      expect(metrics.embedding.cacheMisses).toBe(2);
      expect(metrics.embedding.generationLatency.avg).toBe(175);
    });
  });

  describe('getMetrics', () => {
    test('calculates percentages correctly', () => {
      recordToolSelection({ fromMemory: true, fallbackUsed: false, latencyMs: 10, confidence: 0.9 });
      recordToolSelection({ fromMemory: false, fallbackUsed: false, latencyMs: 100 });
      recordToolSelection({ fromMemory: false, fallbackUsed: true, latencyMs: 5 });
      recordToolSelection({ fromMemory: false, fallbackUsed: false, latencyMs: 80 });

      const metrics = getMetrics();
      expect(metrics.selections.total).toBe(4);
      expect(metrics.selections.memory.percentage).toBe(25);
      expect(metrics.selections.semantic.percentage).toBe(50);
      expect(metrics.selections.fallback.percentage).toBe(25);
    });

    test('calculates memory hit rate', () => {
      recordToolSelection({ fromMemory: true, fallbackUsed: false, latencyMs: 10, confidence: 0.9 });
      recordToolSelection({ fromMemory: false, fallbackUsed: false, latencyMs: 100 });

      const metrics = getMetrics();
      expect(metrics.memory.hitRate).toBe(50);
    });

    test('calculates embedding cache hit rate', () => {
      recordEmbeddingCacheHit();
      recordEmbeddingCacheHit();
      recordEmbeddingCacheMiss(100);

      const metrics = getMetrics();
      expect(metrics.embedding.cacheHitRate).toBeCloseTo(66.67, 1);
    });
  });

  describe('resetMetrics', () => {
    test('clears all counters', () => {
      recordToolSelection({ fromMemory: true, fallbackUsed: false, latencyMs: 10 });
      recordEmbeddingCacheHit();
      recordEmbeddingCacheMiss(100);

      resetMetrics();

      const metrics = getMetrics();
      expect(metrics.selections.total).toBe(0);
      expect(metrics.memory.hits).toBe(0);
      expect(metrics.embedding.cacheHits).toBe(0);
    });
  });
});
