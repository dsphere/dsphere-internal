import { getUserNotifications } from '../notifications/notification.service.js';
import { getTodos as getTodosRaw, getTodoCount as getTodoCountRaw } from '../todos/todo.service.js';

const safeCall = (fn) => fn().catch(() => []);

const mapNotification = (n) => ({
  source: 'notification',
  id: String(n.id),
  title: n.title || '',
  subtitle: n.message || '',
  priority: null,
  dueAt: null,
  actions: n.is_read ? [] : [{ key: 'mark_read', label: 'Mark Read', variant: 'secondary' }],
  entityUrl: n.link || null,
  createdAt: n.created_at || n.createdAt || null,
  isRead: !!n.is_read,
});

const mapTodo = (t) => ({
  source: 'todo',
  id: String(t.id),
  title: t.title || '',
  subtitle: t.description || '',
  priority: null,
  dueAt: t.due_date || t.dueDate || null,
  actions:
    (t.status || '').toLowerCase() === 'pending'
      ? [{ key: 'complete', label: 'Complete', variant: 'primary' }]
      : [{ key: 'reopen', label: 'Reopen', variant: 'secondary' }],
  entityUrl: t.project_id ? `/salesprojects/${t.project_id}?tab=TASKS&taskId=${t.id}` : null,
  createdAt: t.created_at || t.createdAt || null,
});

const mapApproval = (a) => ({
  source: 'approval',
  id: String(a.taskId || a.id),
  title: a.title || '',
  subtitle: a.category || a.workflowType || '',
  priority: null,
  dueAt: a.dueAt || null,
  actions: (a.actions || []).map((act) => ({
    key: act.key || act,
    label: act.label || act.key || String(act),
    variant: (act.key || '').toLowerCase().includes('reject') ? 'danger' : 'primary',
  })),
  entityUrl: null,
  createdAt: a.createdAt || null,
});

export const getMyWork = async (userId, auth) => {
  const tenantId = auth?.tenantId || null;
  const [notifications, todos, approvals] = await Promise.all([
    safeCall(() => getUserNotifications(userId, true, tenantId)),
    safeCall(() => getTodosRaw(null, String(userId), tenantId)),
    safeCall(async () => {
      try {
        const { listWorkflowTasks } = await import('../approval_center/approvalCenter.service.js');
        const result = await listWorkflowTasks({ userId, role: null, roles: [], query: {}, tenantId });
        return result?.data || result || [];
      } catch {
        return [];
      }
    }),
  ]);

  const items = [
    ...(Array.isArray(notifications) ? notifications : []).map(mapNotification),
    ...(Array.isArray(todos) ? todos : []).map(mapTodo),
    ...(Array.isArray(approvals) ? approvals : []).map(mapApproval),
  ];

  items.sort((a, b) => {
    const da = a.dueAt ? new Date(a.dueAt).getTime() : Infinity;
    const db = b.dueAt ? new Date(b.dueAt).getTime() : Infinity;
    if (da !== db) return da - db;
    const ca = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const cb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return cb - ca;
  });

  return items;
};

export const getMyWorkCount = async (userId, auth = null) => {
  const tenantId = auth?.tenantId || null;
  const [notifResult, todoResult, approvalCount] = await Promise.all([
    safeCall(() => getUserNotifications(userId, true, tenantId).then((n) => (Array.isArray(n) ? n.length : 0))),
    safeCall(() => getTodoCountRaw(String(userId), 'Pending', tenantId)),
    safeCall(async () => {
      try {
        const { countWorkflowTasks } = await import('../approval_center/approvalCenter.service.js');
        const result = await countWorkflowTasks({ userId, tenantId });
        return result?.count || 0;
      } catch {
        return 0;
      }
    }),
  ]);

  const notifications = typeof notifResult === 'number' ? notifResult : 0;
  const todos = typeof todoResult === 'number' ? todoResult : (todoResult?.count || 0);
  const approvals = typeof approvalCount === 'number' ? approvalCount : 0;

  return { total: notifications + todos + approvals, notifications, todos, approvals };
};
