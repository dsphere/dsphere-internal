/**
 * Automation callbacks for cursor-agent / dsphere-flow / CI.
 *
 * Canonical surface: POST /api/automation/v1/...
 * - rd-tasks: branch | state | link | GET links
 * - product-requirements: branch | link | state (roadmap)
 */
import express from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../utils/prisma.js';
import { reportErrorToSystemLog } from '../utils/reportErrorToSystemLog.js';

const router = express.Router();

const isRecordNotFound = (err) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025';

function handleAutomationRouteError(req, res, error, logLabel) {
  if (isRecordNotFound(error)) {
    return res.status(404).json({
      error: 'No row found for this id.',
      errorCode: 'RECORD_NOT_FOUND',
    });
  }
  reportErrorToSystemLog(error, req);
  console.error(`[automation] ${logLabel}:`, error.message);
  return res.status(500).json({ error: error.message });
}

/** Canonical design-doc / PRD kinds (aligned with client RDTaskDrawerDesignDocConstants). */
export const AUTOMATION_LINK_KINDS = [
  'PRD_DESIGN',
  'FRONTEND_DESIGN',
  'BACKEND_DESIGN',
  'TEST_CASE',
  'BUSINESS_FLOW',
  'DB_DESIGN',
];

const LINK_KIND_ALIASES = {
  prd: 'PRD_DESIGN',
  PRD: 'PRD_DESIGN',
  PRD_DESIGN: 'PRD_DESIGN',
  frontend_design: 'FRONTEND_DESIGN',
  FRONTEND_DESIGN: 'FRONTEND_DESIGN',
  backend_design: 'BACKEND_DESIGN',
  BACKEND_DESIGN: 'BACKEND_DESIGN',
  test_case: 'TEST_CASE',
  TEST_CASE: 'TEST_CASE',
  business_flow: 'BUSINESS_FLOW',
  BUSINESS_FLOW: 'BUSINESS_FLOW',
  db_design: 'DB_DESIGN',
  DB_DESIGN: 'DB_DESIGN',
};

const normalizeLinkKind = (raw) => {
  const key = String(raw ?? '').trim();
  if (!key) return '';
  return LINK_KIND_ALIASES[key] || (AUTOMATION_LINK_KINDS.includes(key) ? key : '');
};

const normalizeBranch = (value) => {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value).trim();
  if (typeof value === 'boolean') return String(value).trim();
  return '';
};

/** Max length for rd_tasks.status (VARCHAR column). */
const RD_TASK_STATUS_MAX_LEN = 64;

async function upsertRdTaskDesignDoc(taskId, docType, docUrl) {
  const existing = await prisma.rd_task_design_docs.findFirst({
    where: { task_id: taskId, doc_type: docType },
  });

  if (existing) {
    if (!docUrl) {
      await prisma.rd_task_design_docs.delete({ where: { id: existing.id } });
      return { deleted: true };
    }
    const updated = await prisma.rd_task_design_docs.update({
      where: { id: existing.id },
      data: { doc_url: docUrl },
    });
    return {
      id: updated.id,
      taskId: updated.task_id,
      kind: updated.doc_type,
      docUrl: updated.doc_url,
    };
  }

  if (!docUrl) {
    return { deleted: true };
  }

  const created = await prisma.rd_task_design_docs.create({
    data: { task_id: taskId, doc_type: docType, doc_url: docUrl },
  });
  return {
    id: created.id,
    taskId: created.task_id,
    kind: created.doc_type,
    docUrl: created.doc_url,
  };
}

// ─── v1: RD tasks ─────────────────────────────────────────────

router.post('/v1/rd-tasks/:taskId/branch', async (req, res) => {
  try {
    const { taskId } = req.params;
    const branch = normalizeBranch(req.body?.branch);
    if (!branch) {
      return res.status(400).json({
        error: 'Parameter "branch" is required.',
        hint: 'JSON body: {"branch":"feature/my-branch"}',
      });
    }
    await prisma.rd_tasks.update({
      where: { id: taskId },
      data: { cursor_branch: branch.slice(0, 255), updated_at: new Date() },
    });
    console.log(`[automation] v1 branch task=${taskId} branch=${branch}`);
    return res.json({ success: true, branch });
  } catch (error) {
    return handleAutomationRouteError(req, res, error, 'v1 rd-tasks branch');
  }
});

router.post('/v1/rd-tasks/:taskId/state', async (req, res) => {
  try {
    const { taskId } = req.params;
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const taskStatusRaw = body.taskStatus != null ? String(body.taskStatus).trim() : '';
    const workflowProgressRaw =
      body.workflowProgress != null ? String(body.workflowProgress).trim() : '';

    if (!taskStatusRaw && !workflowProgressRaw) {
      return res.status(400).json({
        error: 'Provide at least one of "taskStatus" or "workflowProgress".',
        hint: 'taskStatus: string (stored on rd_tasks.status, max 64 chars). workflowProgress: pipeline label (ai_workflow_progress).',
      });
    }

    const data = {};
    if (taskStatusRaw) {
      data.status = taskStatusRaw.slice(0, RD_TASK_STATUS_MAX_LEN);
    }
    if (workflowProgressRaw) {
      data.ai_workflow_progress = workflowProgressRaw.slice(0, 512);
    }

    data.updated_at = new Date();
    await prisma.rd_tasks.update({
      where: { id: taskId },
      data,
    });
    console.log(`[automation] v1 state task=${taskId}`, data);
    return res.json({
      success: true,
      ...(taskStatusRaw ? { taskStatus: data.status } : {}),
      ...(workflowProgressRaw ? { workflowProgress: data.ai_workflow_progress } : {}),
    });
  } catch (error) {
    return handleAutomationRouteError(req, res, error, 'v1 rd-tasks state');
  }
});

router.post('/v1/rd-tasks/:taskId/link', async (req, res) => {
  try {
    const { taskId } = req.params;
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const kind = normalizeLinkKind(body.kind ?? body.type);
    const url = body.url != null ? String(body.url).trim() : '';

    if (!kind) {
      return res.status(400).json({
        error: 'Parameter "kind" is required.',
        allowedKinds: AUTOMATION_LINK_KINDS,
        hint: 'Aliases: prd, prd_design, PRD_DESIGN, frontend_design, …',
      });
    }
    if (!AUTOMATION_LINK_KINDS.includes(kind)) {
      return res.status(400).json({ error: `Invalid kind: ${kind}`, allowedKinds: AUTOMATION_LINK_KINDS });
    }
    if (!url) {
      return res.status(400).json({ error: 'Parameter "url" is required (non-empty string).' });
    }

    if (kind === 'PRD_DESIGN') {
      await prisma.rd_tasks.update({
        where: { id: taskId },
        data: { prd_link: url.slice(0, 2048), updated_at: new Date() },
      });
      console.log(`[automation] v1 link PRD task=${taskId}`);
      return res.json({ success: true, kind: 'PRD_DESIGN', url });
    }

    const result = await upsertRdTaskDesignDoc(taskId, kind, url);
    if (result.deleted) {
      return res.json({ success: true, kind, deleted: true });
    }
    console.log(`[automation] v1 link doc task=${taskId} kind=${kind}`);
    return res.json({ success: true, ...result, kind: result.kind || kind });
  } catch (error) {
    return handleAutomationRouteError(req, res, error, 'v1 rd-tasks link');
  }
});

router.get('/v1/rd-tasks/:taskId/links', async (req, res) => {
  try {
    const { taskId } = req.params;
    const task = await prisma.rd_tasks.findUnique({
      where: { id: taskId },
      select: { prd_link: true },
    });
    const docs = await prisma.rd_task_design_docs.findMany({
      where: { task_id: taskId },
      orderBy: { created_at: 'asc' },
    });
    return res.json({
      taskId,
      prdUrl: task?.prd_link || null,
      docs: docs.map((d) => ({
        kind: d.doc_type,
        url: d.doc_url,
        updatedAt: d.updated_at,
      })),
    });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error('[automation] v1 GET links failed:', error.message);
    return res.status(500).json({ error: error.message });
  }
});

// ─── v1: Product requirements (roadmap) ──────────────────────

router.post('/v1/product-requirements/:id/branch', async (req, res) => {
  try {
    const { id } = req.params;
    const branch = normalizeBranch(req.body?.branch);
    if (!branch) {
      return res.status(400).json({ error: 'Parameter "branch" is required.' });
    }
    await prisma.product_requirements.update({
      where: { id },
      data: { cursor_branch: branch.slice(0, 255) },
    });
    console.log(`[automation] v1 requirement branch id=${id}`);
    return res.json({ success: true, branch });
  } catch (error) {
    return handleAutomationRouteError(req, res, error, 'v1 product-requirements branch');
  }
});

router.post('/v1/product-requirements/:id/link', async (req, res) => {
  try {
    const { id } = req.params;
    const url = req.body?.url != null ? String(req.body.url).trim() : '';
    if (!url) {
      return res.status(400).json({ error: 'Parameter "url" is required (PRD link).' });
    }
    await prisma.product_requirements.update({
      where: { id },
      data: { prd_link: url.slice(0, 2048), prd_status: 'generated' },
    });
    console.log(`[automation] v1 requirement prd link id=${id}`);
    return res.json({ success: true, url });
  } catch (error) {
    return handleAutomationRouteError(req, res, error, 'v1 product-requirements link');
  }
});

router.post('/v1/product-requirements/:id/state', async (req, res) => {
  try {
    const { id } = req.params;
    const prdStatus = req.body?.prdStatus != null ? String(req.body.prdStatus).trim() : '';
    if (!prdStatus) {
      return res.status(400).json({ error: 'Parameter "prdStatus" is required.' });
    }
    await prisma.product_requirements.update({
      where: { id },
      data: { prd_status: prdStatus },
    });
    console.log(`[automation] v1 requirement prd_status id=${id} status=${prdStatus}`);
    return res.json({ success: true, prdStatus });
  } catch (error) {
    return handleAutomationRouteError(req, res, error, 'v1 product-requirements state');
  }
});

export default router;
