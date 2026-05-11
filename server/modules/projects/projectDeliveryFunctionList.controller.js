import * as projectDeliveryFunctionListService from './projectDeliveryFunctionList.service.js';
import { getRequestActor } from './projectEvent.helper.js';
import {
  guardProjectDeliveryFunctionListById,
  guardProjectDeliveryFunctionListForRoute,
  requireSalesProjectAccessOr404,
} from './projectAccess.js';
import { sendEmail } from '../../emailService.js';

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null; // tenantId filter helper

/**
 * GET /api/projects/:projectId/delivery-function-lists/:id/preview
 * Returns merged menus, strategies, features for this single list (deduplicated).
 */
export async function preview(req, res) {
  try {
    const { id: listId } = req.params;
    if (!(await guardProjectDeliveryFunctionListById(req, res, listId))) return;
    const tenantId = tenantIdFromReq(req);
    const data = await projectDeliveryFunctionListService.previewList(listId, tenantId);
    if (data === null) return res.status(404).json({ error: 'List not found' });
    res.json(data);
  } catch (err) {
    console.error('Preview project delivery function list:', err);
    res.status(500).json({ error: 'Failed to load preview' });
  }
}

/**
 * GET /api/projects/:projectId/delivery-function-lists
 */
export async function list(req, res) {
  try {
    const { projectId } = req.params;
    if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
    const tenantId = tenantIdFromReq(req);
    const rows = await projectDeliveryFunctionListService.listByProject(projectId, tenantId);
    res.json(rows);
  } catch (err) {
    console.error('List project delivery function lists:', err);
    res.status(500).json({ error: 'Failed to list delivery function lists' });
  }
}

/**
 * POST /api/projects/:projectId/delivery-function-lists
 * Body: { delivery_mode_id, name?, function_item_ids }
 */
export async function create(req, res) {
  try {
    const { projectId } = req.params;
    if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
    const tenantId = tenantIdFromReq(req);
    const created = await projectDeliveryFunctionListService.create(projectId, req.body || {}, tenantId);
    res.status(201).json(created);
  } catch (err) {
    console.error('Create project delivery function list:', err);
    if (err?.message === 'Invalid project id' || err?.message === 'delivery_mode_id is required') {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: 'Failed to create delivery function list' });
  }
}

/**
 * PUT /api/projects/:projectId/delivery-function-lists/:id
 * Body: { delivery_mode_id?, name?, function_item_ids? }
 */
export async function update(req, res) {
  try {
    const { projectId, id } = req.params;
    if (!(await guardProjectDeliveryFunctionListForRoute(req, res, projectId, id))) return;
    const tenantId = tenantIdFromReq(req);
    const updated = await projectDeliveryFunctionListService.update(id, req.body || {}, tenantId);
    if (!updated) return res.status(404).json({ error: 'Not found' });
    res.json(updated);
  } catch (err) {
    console.error('Update project delivery function list:', err);
    res.status(500).json({ error: 'Failed to update delivery function list' });
  }
}

/**
 * DELETE /api/projects/:projectId/delivery-function-lists/:id
 * Sends a notification email to the current operator (x-user-email) after delete.
 */
export async function remove(req, res) {
  try {
    const { projectId, id } = req.params;
    if (!(await guardProjectDeliveryFunctionListForRoute(req, res, projectId, id))) return;
    const tenantId = tenantIdFromReq(req);
    const deleted = await projectDeliveryFunctionListService.remove(id, tenantId);
    if (!deleted) return res.status(404).json({ error: 'Not found' });

    const operatorEmail = req.headers['x-user-email'];
    const actor = getRequestActor(req);
    if (operatorEmail && String(operatorEmail).trim()) {
      const subject = '交付功能清单已删除 / Delivery function list deleted';
      const html = [
        '<p>您好，</p>',
        '<p>以下交付功能清单已被删除，操作人：' + (actor || 'System') + '</p>',
        '<ul>',
        '<li>ID: ' + deleted.id + '</li>',
        '<li>项目 ID: ' + projectId + '</li>',
        '<li>交付方式 ID: ' + deleted.delivery_mode_id + '</li>',
        '<li>名称: ' + (deleted.name || '-') + '</li>',
        '</ul>',
        '<p>This is an automated notification.</p>'
      ].join('');
      try {
        await sendEmail(String(operatorEmail).trim(), subject, html);
      } catch (emailErr) {
        console.error('Failed to send delete notification email:', emailErr);
      }
    }

    res.json({ message: 'Deleted', id: deleted.id });
  } catch (err) {
    console.error('Delete project delivery function list:', err);
    res.status(500).json({ error: 'Failed to delete delivery function list' });
  }
}
