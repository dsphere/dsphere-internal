/**
 * AI Memory Routes — user controls for tool selection memory.
 * Allows users to view, clear, and provide feedback on memory entries.
 */

import express from 'express';
import {
  listMemoryEntries,
  clearMemory,
  getMemoryStats,
  recordUserFeedback,
  hashQuery,
  normalizeQuery,
} from '../aichat/toolCallMemory.service.js';
import { getMetrics as getSelectionMetrics } from '../aichat/semanticToolMetrics.service.js';

const router = express.Router();

/**
 * GET /api/ai/memory - List user's memory entries
 */
router.get('/', async (req, res) => {
  try {
    const tenantId = req.auth?.tenantId;
    const userId = req.auth?.userId;
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);

    if (!tenantId) {
      return res.status(400).json({ error: 'Missing tenant context' });
    }

    const entries = await listMemoryEntries(tenantId, { userId, limit });
    const stats = await getMemoryStats(tenantId);

    res.json({
      entries: entries.map(e => ({
        id: e.id,
        queryHash: e.query_hash,
        queryPreview: e.query_text?.substring(0, 100) + (e.query_text?.length > 100 ? '...' : ''),
        toolCount: Array.isArray(e.selected_tools) ? e.selected_tools.length : 0,
        successCount: e.success_count,
        failureCount: e.failure_count,
        confidence: parseFloat(e.confidence_score),
        isDisabled: e.disabled_until ? new Date(e.disabled_until) > new Date() : false,
        disableReason: e.disable_reason,
        lastUsedAt: e.last_used_at,
        createdAt: e.created_at,
      })),
      stats: {
        totalEntries: stats.totalEntries,
        avgConfidence: stats.avgConfidence,
        disabledCount: stats.disabledCount,
      },
    });
  } catch (error) {
    console.error('[ai_memory] List failed:', error);
    res.status(500).json({ error: 'Failed to list memory entries' });
  }
});

/**
 * DELETE /api/ai/memory - Clear all user's memory entries
 */
router.delete('/', async (req, res) => {
  try {
    const tenantId = req.auth?.tenantId;
    const userId = req.auth?.userId;

    if (!tenantId) {
      return res.status(400).json({ error: 'Missing tenant context' });
    }

    const count = await clearMemory(tenantId, { userId });

    res.json({
      success: true,
      clearedCount: count,
    });
  } catch (error) {
    console.error('[ai_memory] Clear failed:', error);
    res.status(500).json({ error: 'Failed to clear memory' });
  }
});

/**
 * DELETE /api/ai/memory/:queryHash - Clear a specific memory entry
 */
router.delete('/:queryHash', async (req, res) => {
  try {
    const tenantId = req.auth?.tenantId;
    const userId = req.auth?.userId;
    const { queryHash } = req.params;

    if (!tenantId) {
      return res.status(400).json({ error: 'Missing tenant context' });
    }

    if (!queryHash || queryHash.length !== 64) {
      return res.status(400).json({ error: 'Invalid query hash' });
    }

    const count = await clearMemory(tenantId, { userId, queryHash });

    res.json({
      success: true,
      clearedCount: count,
    });
  } catch (error) {
    console.error('[ai_memory] Clear entry failed:', error);
    res.status(500).json({ error: 'Failed to clear memory entry' });
  }
});

/**
 * POST /api/ai/memory/feedback - Record user feedback on a query
 */
router.post('/feedback', async (req, res) => {
  try {
    const tenantId = req.auth?.tenantId;
    const userId = req.auth?.userId;
    const { queryText, feedbackType } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'Missing tenant context' });
    }

    if (!queryText) {
      return res.status(400).json({ error: 'Missing queryText' });
    }

    const validFeedbackTypes = ['tool_selection_wrong', 'response_helpful', 'response_unhelpful'];
    if (!validFeedbackTypes.includes(feedbackType)) {
      return res.status(400).json({
        error: 'Invalid feedbackType',
        validTypes: validFeedbackTypes,
      });
    }

    await recordUserFeedback(tenantId, queryText, feedbackType, { userId });

    res.json({ success: true });
  } catch (error) {
    console.error('[ai_memory] Feedback failed:', error);
    res.status(500).json({ error: 'Failed to record feedback' });
  }
});

/**
 * GET /api/ai/memory/stats - Get memory statistics
 */
router.get('/stats', async (req, res) => {
  try {
    const tenantId = req.auth?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'Missing tenant context' });
    }

    const stats = await getMemoryStats(tenantId);

    res.json(stats);
  } catch (error) {
    console.error('[ai_memory] Stats failed:', error);
    res.status(500).json({ error: 'Failed to get memory stats' });
  }
});

/**
 * POST /api/ai/memory/hash - Hash a query for debugging
 */
router.post('/hash', async (req, res) => {
  try {
    const { query } = req.body;

    if (!query) {
      return res.status(400).json({ error: 'Missing query' });
    }

    const normalized = normalizeQuery(query);
    const hash = hashQuery(normalized);

    res.json({
      original: query,
      normalized,
      hash,
    });
  } catch (error) {
    console.error('[ai_memory] Hash failed:', error);
    res.status(500).json({ error: 'Failed to hash query' });
  }
});

/**
 * GET /api/ai/memory/metrics - Get tool selection metrics
 */
router.get('/metrics', async (req, res) => {
  try {
    const metrics = getSelectionMetrics();
    res.json(metrics);
  } catch (error) {
    console.error('[ai_memory] Metrics failed:', error);
    res.status(500).json({ error: 'Failed to get metrics' });
  }
});

export default router;
