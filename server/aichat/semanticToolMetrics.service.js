/**
 * Semantic Tool Selection Metrics Service — tracks and reports metrics
 * for semantic tool selection performance and memory system effectiveness.
 */

import { createAiLogger } from './logger.js';

const logger = createAiLogger('semantic-tool-metrics');

const _METRIC_WINDOW_MS = 60 * 1000;
const MAX_SAMPLES = 1000;

const metrics = {
  selections: {
    total: 0,
    semantic: 0,
    memory: 0,
    fallback: 0,
    lastReset: Date.now(),
    latencySamples: [],
  },
  memory: {
    hits: 0,
    misses: 0,
    confidenceSamples: [],
  },
  embedding: {
    cacheHits: 0,
    cacheMisses: 0,
    generationLatencySamples: [],
  },
};

function pushSample(arr, value) {
  arr.push(value);
  if (arr.length > MAX_SAMPLES) {
    arr.shift();
  }
}

function calculateStats(samples) {
  if (samples.length === 0) {
    return { min: 0, max: 0, avg: 0, p50: 0, p95: 0, p99: 0, count: 0 };
  }
  
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const count = sorted.length;
  
  return {
    min: sorted[0],
    max: sorted[count - 1],
    avg: Math.round(sum / count * 100) / 100,
    p50: sorted[Math.floor(count * 0.5)],
    p95: sorted[Math.floor(count * 0.95)],
    p99: sorted[Math.floor(count * 0.99)],
    count,
  };
}

export function recordToolSelection(result) {
  const { fromMemory, fallbackUsed, latencyMs, confidence } = result;
  
  metrics.selections.total++;
  pushSample(metrics.selections.latencySamples, latencyMs);
  
  if (fromMemory) {
    metrics.selections.memory++;
    metrics.memory.hits++;
    if (confidence !== undefined) {
      pushSample(metrics.memory.confidenceSamples, confidence);
    }
  } else if (fallbackUsed) {
    metrics.selections.fallback++;
    metrics.memory.misses++;
  } else {
    metrics.selections.semantic++;
    metrics.memory.misses++;
  }
}

export function recordEmbeddingCacheHit() {
  metrics.embedding.cacheHits++;
}

export function recordEmbeddingCacheMiss(latencyMs) {
  metrics.embedding.cacheMisses++;
  pushSample(metrics.embedding.generationLatencySamples, latencyMs);
}

export function getMetrics() {
  const now = Date.now();
  const elapsedMs = now - metrics.selections.lastReset;
  const elapsedMinutes = elapsedMs / 60000;
  
  const selectionLatency = calculateStats(metrics.selections.latencySamples);
  const embeddingLatency = calculateStats(metrics.embedding.generationLatencySamples);
  const confidenceStats = calculateStats(metrics.memory.confidenceSamples);
  
  const total = metrics.selections.total || 1;
  const totalMemory = metrics.memory.hits + metrics.memory.misses || 1;
  const totalEmbedding = metrics.embedding.cacheHits + metrics.embedding.cacheMisses || 1;
  
  return {
    uptime: {
      ms: elapsedMs,
      minutes: Math.round(elapsedMinutes * 100) / 100,
    },
    selections: {
      total: metrics.selections.total,
      perMinute: Math.round((metrics.selections.total / elapsedMinutes) * 100) / 100,
      semantic: {
        count: metrics.selections.semantic,
        percentage: Math.round((metrics.selections.semantic / total) * 10000) / 100,
      },
      memory: {
        count: metrics.selections.memory,
        percentage: Math.round((metrics.selections.memory / total) * 10000) / 100,
      },
      fallback: {
        count: metrics.selections.fallback,
        percentage: Math.round((metrics.selections.fallback / total) * 10000) / 100,
      },
      latency: selectionLatency,
    },
    memory: {
      hitRate: Math.round((metrics.memory.hits / totalMemory) * 10000) / 100,
      hits: metrics.memory.hits,
      misses: metrics.memory.misses,
      confidence: confidenceStats,
    },
    embedding: {
      cacheHitRate: Math.round((metrics.embedding.cacheHits / totalEmbedding) * 10000) / 100,
      cacheHits: metrics.embedding.cacheHits,
      cacheMisses: metrics.embedding.cacheMisses,
      generationLatency: embeddingLatency,
    },
  };
}

export function resetMetrics() {
  metrics.selections = {
    total: 0,
    semantic: 0,
    memory: 0,
    fallback: 0,
    lastReset: Date.now(),
    latencySamples: [],
  };
  metrics.memory = {
    hits: 0,
    misses: 0,
    confidenceSamples: [],
  };
  metrics.embedding = {
    cacheHits: 0,
    cacheMisses: 0,
    generationLatencySamples: [],
  };
}

export function logMetricsSummary() {
  const m = getMetrics();
  
  logger.info('semantic_tool_selection_metrics', {
    uptimeMinutes: m.uptime.minutes,
    selectionsTotal: m.selections.total,
    selectionsPerMinute: m.selections.perMinute,
    semanticPercent: m.selections.semantic.percentage,
    memoryPercent: m.selections.memory.percentage,
    fallbackPercent: m.selections.fallback.percentage,
    avgLatencyMs: m.selections.latency.avg,
    p95LatencyMs: m.selections.latency.p95,
    memoryHitRate: m.memory.hitRate,
    avgConfidence: m.memory.confidence.avg,
    embeddingCacheHitRate: m.embedding.cacheHitRate,
  });
}

let metricsInterval = null;

export function startMetricsLogging(intervalMs = 5 * 60 * 1000) {
  if (metricsInterval) {
    clearInterval(metricsInterval);
  }
  
  metricsInterval = setInterval(() => {
    if (metrics.selections.total > 0) {
      logMetricsSummary();
    }
  }, intervalMs);
  
  logger.info('semantic_tool_metrics_started', { intervalMs });
}

export function stopMetricsLogging() {
  if (metricsInterval) {
    clearInterval(metricsInterval);
    metricsInterval = null;
    logger.info('semantic_tool_metrics_stopped');
  }
}
