import { getMyWork, getMyWorkCount } from './mywork.service.js';
import { markAsRead } from '../notifications/notification.service.js';
import { updateTodo as updateTodoRaw } from '../todos/todo.service.js';

export const listWork = async (req, res) => {
  try {
    const userId = req.auth?.userId;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const items = await getMyWork(userId, req.auth);
    res.json(items);
  } catch (err) {
    console.error('[MyWork] listWork error:', err);
    res.status(500).json({ error: 'Failed to load work items' });
  }
};

export const countWork = async (req, res) => {
  try {
    const userId = req.auth?.userId;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const counts = await getMyWorkCount(userId, req.auth);
    res.json(counts);
  } catch (err) {
    console.error('[MyWork] countWork error:', err);
    res.status(500).json({ error: 'Failed to count work items' });
  }
};

export const performAction = async (req, res) => {
  try {
    const userId = req.auth?.userId;
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    if (!tenantId) return res.status(403).json({ error: 'Tenant context is required' });
    const { source, id, actionKey } = req.params;

    if (source === 'notification' && actionKey === 'mark_read') {
      await markAsRead(parseInt(id, 10), parseInt(userId, 10), tenantId);
      return res.json({ success: true });
    }

    if (source === 'todo') {
      if (actionKey === 'complete') {
        await updateTodoRaw(String(id), { status: 'Completed' }, null, userId, tenantId);
        return res.json({ success: true });
      }
      if (actionKey === 'reopen') {
        await updateTodoRaw(String(id), { status: 'Pending' }, null, userId, tenantId);
        return res.json({ success: true });
      }
    }

    if (source === 'approval') {
      try {
        const { performWorkflowTaskAction } = await import('../approval_center/approvalCenter.service.js');
        await performWorkflowTaskAction({ userId, role: null, roles: [], taskId: id, actionKey, payload: req.body || {} });
        return res.json({ success: true });
      } catch (err) {
        return res.status(400).json({ error: err.message || 'Approval action failed' });
      }
    }

    return res.status(400).json({ error: `Unknown action: ${source}/${actionKey}` });
  } catch (err) {
    console.error('[MyWork] performAction error:', err);
    res.status(500).json({ error: 'Failed to perform action' });
  }
};
