/**
 * Prod issue automation HTTP handlers.
 * Settings/reports/skills; admin-only for GET reports and settings write.
 */

import * as service from './prodIssueAutomation.service.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';
import { hasApiPermissionFromReq } from '../../config/authz.js';
const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export async function getSettings(req, res) {
  if (!hasApiPermissionFromReq(req, 'PROD_ISSUE_AUTOMATION', 'READ')) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const data = await service.getSettings(tenantIdFromReq(req));
    res.json(data);
  } catch (e) {
    reportErrorToSystemLog(e, req);
    console.error('[prod_issue_automation] getSettings', e);
    res.status(500).json({ error: 'Failed to fetch settings' });
  }
}

export async function putSettings(req, res) {
  if (!hasApiPermissionFromReq(req, 'PROD_ISSUE_AUTOMATION', 'EDIT')) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const data = await service.putSettings(req.body || {}, tenantIdFromReq(req));
    res.json(data);
  } catch (e) {
    reportErrorToSystemLog(e, req);
    console.error('[prod_issue_automation] putSettings', e);
    res.status(500).json({ error: 'Failed to save settings' });
  }
}

export async function getSkills(req, res) {
  if (!hasApiPermissionFromReq(req, 'PROD_ISSUE_AUTOMATION', 'READ')) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const list = await service.getSkills();
    res.json(list);
  } catch (e) {
    reportErrorToSystemLog(e, req);
    console.error('[prod_issue_automation] getSkills', e);
    res.status(500).json({ error: 'Failed to fetch skills' });
  }
}

export async function createSkill(req, res) {
  if (!hasApiPermissionFromReq(req, 'PROD_ISSUE_AUTOMATION', 'EDIT')) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const created = await service.createSkill(req.body || {});
    res.status(201).json(created);
  } catch (e) {
    reportErrorToSystemLog(e, req);
    console.error('[prod_issue_automation] createSkill', e);
    res.status(500).json({ error: 'Failed to create skill' });
  }
}

export async function updateSkill(req, res) {
  if (!hasApiPermissionFromReq(req, 'PROD_ISSUE_AUTOMATION', 'EDIT')) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const updated = await service.updateSkill(req.params.id, req.body || {});
    res.json(updated);
  } catch (e) {
    if (e?.code === 'P2025') return res.status(404).json({ error: 'Skill not found' });
    reportErrorToSystemLog(e, req);
    console.error('[prod_issue_automation] updateSkill', e);
    res.status(500).json({ error: 'Failed to update skill' });
  }
}

export async function deleteSkill(req, res) {
  if (!hasApiPermissionFromReq(req, 'PROD_ISSUE_AUTOMATION', 'DELETE')) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    await service.deleteSkill(req.params.id);
    res.status(204).send();
  } catch (e) {
    if (e?.code === 'P2025') return res.status(404).json({ error: 'Skill not found' });
    reportErrorToSystemLog(e, req);
    console.error('[prod_issue_automation] deleteSkill', e);
    res.status(500).json({ error: 'Failed to delete skill' });
  }
}

/** POST report: requires auth (any logged-in user). */
export async function postReport(req, res) {
  const userId = req.headers['x-user-id'] || req.user?.id;
  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  const body = req.body || {};
  if (body.source !== 'client' && body.source !== 'server') {
    body.source = 'client';
  }
  try {
    const result = await service.createReport(body, {
      path: req.originalUrl,
      method: req.method,
      userId: String(userId)
    });
    res.status(202).json(result);
  } catch (e) {
    reportErrorToSystemLog(e, req);
    console.error('[prod_issue_automation] postReport', e);
    res.status(500).json({ error: 'Failed to submit report' });
  }
}

/** GET reports list: admin only. */
export async function getReports(req, res) {
  if (!hasApiPermissionFromReq(req, 'PROD_ISSUE_AUTOMATION', 'READ')) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const result = await service.listReports({
      source: req.query.source,
      module: req.query.module,
      status: req.query.status,
      from: req.query.from,
      to: req.query.to,
      q: req.query.q,
      page: req.query.page,
      limit: req.query.limit,
      tenantId: tenantIdFromReq(req)
    });
    res.json(result);
  } catch (e) {
    if (e?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: e.message });
    }
    reportErrorToSystemLog(e, req);
    console.error('[prod_issue_automation] getReports', e);
    res.status(500).json({ error: 'Failed to fetch reports' });
  }
}

/** GET report detail: admin only. */
export async function getReportDetail(req, res) {
  if (!hasApiPermissionFromReq(req, 'PROD_ISSUE_AUTOMATION', 'READ')) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const report = await service.getReportById(req.params.id, tenantIdFromReq(req));
    if (!report) return res.status(404).json({ error: 'Report not found' });
    res.json(report);
  } catch (e) {
    if (e?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: e.message });
    }
    reportErrorToSystemLog(e, req);
    console.error('[prod_issue_automation] getReportDetail', e);
    res.status(500).json({ error: 'Failed to fetch report' });
  }
}

/** POST retry a failed report: re-enqueue for next preprocess cycle. */
export async function retryReport(req, res) {
  if (!hasApiPermissionFromReq(req, 'PROD_ISSUE_AUTOMATION', 'EDIT')) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const result = await service.retryReport(req.params.id, tenantIdFromReq(req));
    if (!result) return res.status(404).json({ error: 'Report not found' });
    res.json({ success: true });
  } catch (e) {
    if (e?.code === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: e.message });
    }
    reportErrorToSystemLog(e, req);
    console.error('[prod_issue_automation] retryReport', e);
    res.status(500).json({ error: 'Failed to retry report' });
  }
}
