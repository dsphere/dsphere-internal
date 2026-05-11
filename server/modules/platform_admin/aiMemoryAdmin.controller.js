/**
 * AI Memory Admin Controller — admin controls for tool selection memory.
 * Allows admins to view and manage memory across all users.
 */

import {
  listMemoryEntries,
  clearMemory,
  getMemoryStats,
} from '../../aichat/toolCallMemory.service.js';

/**
 * GET /api/admin/ai/memory/stats - Get memory statistics
 */
export async function getAdminMemoryStats(req, res) {
  try {
    const tenantId = req.auth?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'Missing tenant context' });
    }

    const stats = await getMemoryStats(tenantId);

    res.json(stats);
  } catch (error) {
    console.error('[ai_memory_admin] Stats failed:', error);
    res.status(500).json({ error: 'Failed to get memory stats' });
  }
}

/**
 * GET /api/admin/ai/memory - List all memory entries (admin only)
 */
export async function listAdminMemoryEntries(req, res) {
  try {
    const tenantId = req.auth?.tenantId;
    const userId = req.query.userId ? parseInt(req.query.userId, 10) : null;
    const limit = Math.min(parseInt(req.query.limit, 10) || 100, 500);

    if (!tenantId) {
      return res.status(400).json({ error: 'Missing tenant context' });
    }

    const entries = await listMemoryEntries(tenantId, { userId, limit });

    res.json({
      entries: entries.map(e => ({
        id: e.id,
        userId: e.user_id,
        queryHash: e.query_hash,
        queryText: e.query_text,
        selectedTools: e.selected_tools,
        successCount: e.success_count,
        failureCount: e.failure_count,
        confidence: parseFloat(e.confidence_score),
        isDisabled: e.disabled_until ? new Date(e.disabled_until) > new Date() : false,
        disableReason: e.disable_reason,
        disabledUntil: e.disabled_until,
        lastUsedAt: e.last_used_at,
        createdAt: e.created_at,
      })),
    });
  } catch (error) {
    console.error('[ai_memory_admin] List failed:', error);
    res.status(500).json({ error: 'Failed to list memory entries' });
  }
}

/**
 * DELETE /api/admin/ai/memory - Clear memory entries (admin only)
 */
export async function clearAdminMemory(req, res) {
  try {
    const tenantId = req.auth?.tenantId;
    const userId = req.query.userId ? parseInt(req.query.userId, 10) : null;
    const queryHash = req.query.queryHash || null;

    if (!tenantId) {
      return res.status(400).json({ error: 'Missing tenant context' });
    }

    const count = await clearMemory(tenantId, { userId, queryHash });

    res.json({
      success: true,
      clearedCount: count,
    });
  } catch (error) {
    console.error('[ai_memory_admin] Clear failed:', error);
    res.status(500).json({ error: 'Failed to clear memory' });
  }
}

/**
 * DELETE /api/admin/ai/memory/low-confidence - Bulk cleanup low confidence entries
 */
export async function clearLowConfidenceMemory(req, res) {
  try {
    const tenantId = req.auth?.tenantId;
    const minConfidence = parseFloat(req.query.minConfidence || '0.3');

    if (!tenantId) {
      return res.status(400).json({ error: 'Missing tenant context' });
    }

    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();

    const result = await prisma.ai_tool_call_memory.deleteMany({
      where: {
        tenant_id: tenantId,
        confidence_score: { lt: minConfidence },
      },
    });

    res.json({
      success: true,
      clearedCount: result.count,
      minConfidenceThreshold: minConfidence,
    });
  } catch (error) {
    console.error('[ai_memory_admin] Clear low confidence failed:', error);
    res.status(500).json({ error: 'Failed to clear low confidence entries' });
  }
}
