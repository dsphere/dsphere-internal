/**
 * Tool Call Memory Service — stores and retrieves learned tool selections
 * for fast-path semantic tool selection.
 */

import { PrismaClient } from '@prisma/client';
import crypto from 'crypto';
import { createAiLogger } from './logger.js';

const prisma = new PrismaClient();
const logger = createAiLogger('tool-call-memory');

const MEMORY_SCOPE = process.env.TOOL_MEMORY_SCOPE || 'tenant';
const MIN_CONFIDENCE_DEFAULT = parseFloat(process.env.TOOL_MEMORY_MIN_CONFIDENCE || '0.85');
const FALSE_LOOP_THRESHOLD = parseInt(process.env.TOOL_MEMORY_FALSE_LOOP_THRESHOLD || '3', 10);
const MAX_ENTRIES_PER_TENANT = parseInt(process.env.TOOL_MEMORY_MAX_ENTRIES_PER_TENANT || '10000', 10);

/**
 * Normalize a query for consistent hashing.
 * @param {string} query
 * @returns {string}
 */
export function normalizeQuery(query) {
  return String(query || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Hash a normalized query.
 * @param {string} normalizedQuery
 * @returns {string}
 */
export function hashQuery(normalizedQuery) {
  return crypto.createHash('sha256').update(normalizedQuery).digest('hex');
}

/**
 * Calculate confidence score using Wilson score interval.
 * Provides a lower bound on the true success probability.
 * @param {number} successCount
 * @param {number} failureCount
 * @returns {number}
 */
export function calculateConfidence(successCount, failureCount) {
  const n = successCount + failureCount;
  if (n === 0) return 0.5;
  
  const p = successCount / n;
  const z = 1.96; // 95% confidence interval
  
  const denominator = 1 + z * z / n;
  const center = p + z * z / (2 * n);
  const spread = z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n);
  
  const confidence = (center - spread) / denominator;
  return Math.max(0, Math.min(1, confidence));
}

/**
 * Lookup memory entry by exact query hash.
 * @param {string} tenantId - Tenant UUID
 * @param {string} query
 * @param {{ userId?: number, minConfidence?: number }} [options]
 * @returns {Promise<{ tools: string[], source: 'exact'|'similar', confidence: number }|null>}
 */
export async function lookupMemory(tenantId, query, options = {}) {
  const { userId = null, minConfidence = MIN_CONFIDENCE_DEFAULT } = options;
  const normalizedQuery = normalizeQuery(query);
  const queryHash = hashQuery(normalizedQuery);

  try {
    const whereClause = {
      tenant_id: tenantId,
      query_hash: queryHash,
      OR: [
        { disabled_until: null },
        { disabled_until: { lt: new Date() } },
      ],
    };

    if (MEMORY_SCOPE === 'user' && userId) {
      whereClause.user_id = userId;
    }

    const entry = await prisma.ai_tool_call_memory.findFirst({
      where: whereClause,
    });

    if (!entry) {
      return null;
    }

    const confidence = parseFloat(entry.confidence_score);
    if (confidence < minConfidence) {
      logger.debug('memory_lookup_low_confidence', {
        tenantId,
        queryHash: queryHash.substring(0, 8),
        confidence,
        minConfidence,
      });
      return null;
    }

    await prisma.ai_tool_call_memory.update({
      where: { id: entry.id },
      data: { last_used_at: new Date() },
    });

    const tools = Array.isArray(entry.selected_tools) ? entry.selected_tools : [];
    
    logger.info('memory_lookup_hit', {
      tenantId,
      queryHash: queryHash.substring(0, 8),
      confidence,
      toolCount: tools.length,
    });

    return {
      tools,
      source: 'exact',
      confidence,
    };
  } catch (error) {
    logger.error('memory_lookup_error', {
      tenantId,
      error: error?.message,
    });
    return null;
  }
}

/**
 * Record a tool selection for learning.
 * @param {string} tenantId - Tenant UUID
 * @param {string} query
 * @param {string[]} selectedTools
 * @param {{ userId?: number }} [options]
 */
export async function recordSelection(tenantId, query, selectedTools, options = {}) {
  const { userId = null } = options;
  const normalizedQuery = normalizeQuery(query);
  const queryHash = hashQuery(normalizedQuery);

  try {
    const existing = await prisma.ai_tool_call_memory.findFirst({
      where: {
        tenant_id: tenantId,
        query_hash: queryHash,
      },
    });

    if (existing) {
      return;
    }

    const count = await prisma.ai_tool_call_memory.count({
      where: { tenant_id: tenantId },
    });

    if (count >= MAX_ENTRIES_PER_TENANT) {
      await evictLowestConfidenceEntries(tenantId, Math.floor(MAX_ENTRIES_PER_TENANT * 0.1));
    }

    await prisma.ai_tool_call_memory.create({
      data: {
        tenant_id: tenantId,
        user_id: MEMORY_SCOPE === 'user' ? userId : null,
        query_hash: queryHash,
        query_text: normalizedQuery.substring(0, 5000),
        selected_tools: selectedTools,
        success_count: 0,
        failure_count: 0,
        confidence_score: 0.5,
      },
    });

    logger.debug('memory_selection_recorded', {
      tenantId,
      queryHash: queryHash.substring(0, 8),
      toolCount: selectedTools.length,
    });
  } catch (error) {
    logger.error('memory_record_selection_error', {
      tenantId,
      error: error?.message,
    });
  }
}

/**
 * Record outcome of a tool selection (success or failure).
 * @param {string} tenantId - Tenant UUID
 * @param {string} query
 * @param {boolean} success
 * @param {{ userId?: number, failureWeight?: number }} [options]
 */
export async function recordOutcome(tenantId, query, success, options = {}) {
  const { failureWeight = 1 } = options;
  const normalizedQuery = normalizeQuery(query);
  const queryHash = hashQuery(normalizedQuery);

  try {
    const entry = await prisma.ai_tool_call_memory.findFirst({
      where: {
        tenant_id: tenantId,
        query_hash: queryHash,
      },
    });

    if (!entry) {
      return;
    }

    const newSuccessCount = success ? entry.success_count + 1 : entry.success_count;
    const newFailureCount = success ? entry.failure_count : entry.failure_count + failureWeight;
    const newConfidence = calculateConfidence(newSuccessCount, newFailureCount);

    await prisma.ai_tool_call_memory.update({
      where: { id: entry.id },
      data: {
        success_count: newSuccessCount,
        failure_count: newFailureCount,
        confidence_score: newConfidence,
        updated_at: new Date(),
      },
    });

    if (!success) {
      await checkAndHandleFalseLoop(tenantId, queryHash, newFailureCount, entry.success_count);
    }

    logger.debug('memory_outcome_recorded', {
      tenantId,
      queryHash: queryHash.substring(0, 8),
      success,
      newConfidence: newConfidence.toFixed(4),
    });
  } catch (error) {
    logger.error('memory_record_outcome_error', {
      tenantId,
      error: error?.message,
    });
  }
}

/**
 * Check for and handle false loop detection.
 * Disables memory entry if too many recent failures.
 * @param {string} tenantId - Tenant UUID
 * @param {string} queryHash
 * @param {number} totalFailures
 * @param {number} totalSuccesses
 */
async function checkAndHandleFalseLoop(tenantId, queryHash, totalFailures, totalSuccesses) {
  const recentFailureRatio = totalFailures / (totalFailures + totalSuccesses + 1);
  
  if (totalFailures >= FALSE_LOOP_THRESHOLD && recentFailureRatio > 0.5) {
    const disableUntil = new Date(Date.now() + 24 * 60 * 60 * 1000);
    
    await prisma.ai_tool_call_memory.updateMany({
      where: {
        tenant_id: tenantId,
        query_hash: queryHash,
      },
      data: {
        disabled_until: disableUntil,
        disable_reason: 'auto_false_loop_detected',
      },
    });

    logger.warn('memory_false_loop_detected', {
      tenantId,
      queryHash: queryHash.substring(0, 8),
      totalFailures,
      disabledUntil: disableUntil.toISOString(),
    });
  }
}

/**
 * Evict lowest confidence entries to make room for new ones.
 * @param {string} tenantId - Tenant UUID
 * @param {number} count
 */
async function evictLowestConfidenceEntries(tenantId, count) {
  try {
    const toEvict = await prisma.ai_tool_call_memory.findMany({
      where: { tenant_id: tenantId },
      orderBy: [
        { confidence_score: 'asc' },
        { last_used_at: 'asc' },
      ],
      take: count,
      select: { id: true },
    });

    if (toEvict.length > 0) {
      await prisma.ai_tool_call_memory.deleteMany({
        where: {
          id: { in: toEvict.map(e => e.id) },
        },
      });

      logger.info('memory_evicted', {
        tenantId,
        count: toEvict.length,
      });
    }
  } catch (error) {
    logger.error('memory_eviction_error', {
      tenantId,
      error: error?.message,
    });
  }
}

/**
 * Record explicit user feedback on a tool selection.
 * @param {string} tenantId - Tenant UUID
 * @param {string} query
 * @param {'tool_selection_wrong'|'response_helpful'|'response_unhelpful'} feedbackType
 * @param {{ userId?: number }} [options]
 */
export async function recordUserFeedback(tenantId, query, feedbackType, options = {}) {
  if (feedbackType === 'tool_selection_wrong') {
    await recordOutcome(tenantId, query, false, { ...options, failureWeight: 3 });
    logger.info('memory_user_feedback_negative', {
      tenantId,
      feedbackType,
    });
  } else if (feedbackType === 'response_helpful') {
    await recordOutcome(tenantId, query, true, options);
  }
}

/**
 * Clear memory for a specific query or all queries for a user/tenant.
 * @param {string} tenantId - Tenant UUID
 * @param {{ userId?: number, queryHash?: string }} [options]
 * @returns {Promise<number>} Number of entries deleted
 */
export async function clearMemory(tenantId, options = {}) {
  const { userId = null, queryHash = null } = options;

  try {
    const whereClause = { tenant_id: tenantId };
    
    if (userId) {
      whereClause.user_id = userId;
    }
    if (queryHash) {
      whereClause.query_hash = queryHash;
    }

    const result = await prisma.ai_tool_call_memory.deleteMany({
      where: whereClause,
    });

    logger.info('memory_cleared', {
      tenantId,
      userId,
      queryHash: queryHash?.substring(0, 8),
      count: result.count,
    });

    return result.count;
  } catch (error) {
    logger.error('memory_clear_error', {
      tenantId,
      error: error?.message,
    });
    return 0;
  }
}

/**
 * Get memory statistics for a tenant.
 * @param {string} tenantId - Tenant UUID
 * @returns {Promise<{ totalEntries: number, avgConfidence: number, disabledCount: number }>}
 */
export async function getMemoryStats(tenantId) {
  try {
    const [totalResult, avgResult, disabledResult] = await Promise.all([
      prisma.ai_tool_call_memory.count({
        where: { tenant_id: tenantId },
      }),
      prisma.ai_tool_call_memory.aggregate({
        where: { tenant_id: tenantId },
        _avg: { confidence_score: true },
      }),
      prisma.ai_tool_call_memory.count({
        where: {
          tenant_id: tenantId,
          disabled_until: { gt: new Date() },
        },
      }),
    ]);

    return {
      totalEntries: totalResult,
      avgConfidence: avgResult._avg?.confidence_score || 0,
      disabledCount: disabledResult,
    };
  } catch (error) {
    logger.error('memory_stats_error', {
      tenantId,
      error: error?.message,
    });
    return {
      totalEntries: 0,
      avgConfidence: 0,
      disabledCount: 0,
    };
  }
}

/**
 * List recent memory entries for admin/debugging.
 * @param {string} tenantId - Tenant UUID
 * @param {{ userId?: number, limit?: number }} [options]
 * @returns {Promise<Array>}
 */
export async function listMemoryEntries(tenantId, options = {}) {
  const { userId = null, limit = 50 } = options;

  try {
    const whereClause = { tenant_id: tenantId };
    if (userId) {
      whereClause.user_id = userId;
    }

    return await prisma.ai_tool_call_memory.findMany({
      where: whereClause,
      orderBy: { last_used_at: 'desc' },
      take: limit,
      select: {
        id: true,
        query_hash: true,
        query_text: true,
        selected_tools: true,
        success_count: true,
        failure_count: true,
        confidence_score: true,
        disabled_until: true,
        disable_reason: true,
        last_used_at: true,
        created_at: true,
      },
    });
  } catch (error) {
    logger.error('memory_list_error', {
      tenantId,
      error: error?.message,
    });
    return [];
  }
}

/**
 * Check if memory is enabled.
 * @returns {boolean}
 */
export function isMemoryEnabled() {
  return process.env.TOOL_MEMORY_ENABLED !== 'false';
}
