import prisma from '../../utils/prisma.js';
import { logAction } from '../../auditService.js';
import * as notificationService from '../notifications/notification.service.js';
import { prismaTenantData, requireTenantId } from '../../utils/tenantScope.js';

/** Tenant scope for `todos`: include rows with matching tenant_id. */
const scopeTodosWhere = (where, tenantId) => {
  const t = requireTenantId(tenantId, 'scopeTodosWhere');
  return {
    AND: [where, { tenant_id: t }]
  };
};

/**
 * Prefer request tenant; else inherit from project when projectId is set.
 * @param {{ projectId?: string|number|null }} data
 * @param {string|null} [explicitTenantId]
 * @returns {Promise<string|null>}
 */
async function resolveTenantIdForTodoCreate(data, explicitTenantId) {
  const ex = explicitTenantId == null ? '' : String(explicitTenantId).trim();
  if (ex) return ex;
  const rawPid = data?.projectId ?? data?.project_id;
  if (rawPid === undefined || rawPid === null || rawPid === '') return null;
  const pid = typeof rawPid === 'number' ? rawPid : parseInt(String(rawPid), 10);
  if (!Number.isFinite(pid) || pid <= 0) return null;
  const p = await prisma.projects.findUnique({
    where: { id: pid },
    select: { tenant_id: true }
  });
  const tid = p?.tenant_id;
  return tid != null && String(tid).trim() !== '' ? String(tid).trim() : null;
}

function escapeHtmlForFollowUp(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toOptionalInt(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = parseInt(String(value), 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function isRecoverableTodoQueryError(error) {
  const msg = String(error?.message || '').toLowerCase();
  return (
    msg.includes('unknown column') ||
    msg.includes('unknown field') ||
    msg.includes('todo_followups') ||
    msg.includes('does not exist') ||
    msg.includes('p2022')
  );
}

function isLegacyTodoFollowupsSchemaError(error) {
  const msg = String(error?.message || '').toLowerCase();
  if (msg.includes('column `user_id` does not exist')) return true;
  return (
    msg.includes('todo_followups') &&
    (msg.includes('user_id') || msg.includes('p2022') || msg.includes('does not exist'))
  );
}

function normalizeIdArray(value) {
  if (value === null || value === undefined) return undefined;
  if (Array.isArray(value)) return value.map((item) => String(item));
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.map((item) => String(item));
      return [String(parsed)];
    } catch {
      return [trimmed];
    }
  }
  return undefined;
}

function mapTodoRecord(todo) {
  const latest = todo.todo_followups?.[0];
  return {
    id: todo.id,
    projectId: todo.project_id,
    title: todo.title,
    description: todo.description,
    status: todo.status,
    isImportant: todo.is_important,
    dueDate: todo.due_date ? new Date(todo.due_date).toISOString().split('T')[0] : '',
    assignedTo: todo.assigned_to ? todo.assigned_to.toString() : undefined,
    assignedToName: todo.users?.name,
    assignedToAvatar: todo.users?.avatar_url,
    customerIds: normalizeIdArray(todo.customer_ids),
    linkedRDTaskId: todo.linked_rd_task_id || undefined,
    linkedRDTaskTitle: todo.linked_rd_task_title || undefined,
    linkedRDTaskCategory: todo.linked_rd_task_category || undefined,
    linkedRDProjectId: todo.linked_rd_project_id || undefined,
    linkedRDProjectName: todo.linked_rd_project_name || undefined,
    createdAt: todo.created_at,
    followUpCount: todo._count?.todo_followups ?? 0,
    latestFollowUp: latest
      ? {
          userName: latest.users?.name,
          content: latest.content || '',
          createdAt: latest.created_at
        }
      : undefined
  };
}

function mapFallbackTodoRecord(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    description: row.description,
    status: row.status,
    isImportant: row.is_important,
    dueDate: row.due_date ? new Date(row.due_date).toISOString().split('T')[0] : '',
    assignedTo: row.assigned_to ? String(row.assigned_to) : undefined,
    assignedToName: row.assigned_to_name || undefined,
    assignedToAvatar: row.assigned_to_avatar || undefined,
    customerIds: normalizeIdArray(row.customer_ids),
    linkedRDTaskId: row.linked_rd_task_id || undefined,
    linkedRDTaskTitle: row.linked_rd_task_title || undefined,
    linkedRDTaskCategory: row.linked_rd_task_category || undefined,
    linkedRDProjectId: row.linked_rd_project_id || undefined,
    linkedRDProjectName: row.linked_rd_project_name || undefined,
    createdAt: row.created_at,
    followUpCount: 0,
    latestFollowUp: undefined
  };
}

/**
 * Get all todos, optionally filtered by projectId
 * @param {string|null} projectId 
 * @returns {Promise<Array>}
 */
export const getTodos = async (projectId = null, assignedTo = null, tenantId = null) => {
  const base = {};
  const projectIdNum = toOptionalInt(projectId);
  const assignedToNum = toOptionalInt(assignedTo);
  if (projectIdNum !== null) {
    base.project_id = projectIdNum;
  }
  if (assignedToNum !== null) {
    base.assigned_to = assignedToNum;
  }
  const where = scopeTodosWhere(base, tenantId);

  try {
    const todos = await prisma.todos.findMany({
      where,
      include: {
        users: {
          select: {
            id: true,
            name: true,
            avatar_url: true
          }
        },
        todo_followups: {
          take: 1,
          orderBy: { created_at: 'desc' },
          include: {
            users: {
              select: { name: true, avatar_url: true }
            }
          }
        },
        _count: {
          select: { todo_followups: true }
        }
      },
      orderBy: [
        { is_important: 'desc' },
        { created_at: 'desc' }
      ]
    });

    return todos.map(mapTodoRecord);
  } catch (error) {
    if (!isRecoverableTodoQueryError(error)) throw error;
    console.error('[todo] getTodos fallback to raw query due to schema mismatch:', error);

    const clauses = [];
    const params = [];
    if (projectIdNum !== null) {
      clauses.push('t.project_id = ?');
      params.push(projectIdNum);
    }
    if (assignedToNum !== null) {
      clauses.push('t.assigned_to = ?');
      params.push(assignedToNum);
    }
    const t = tenantId == null ? '' : String(tenantId).trim();
    if (t) {
      clauses.push('(t.tenant_id = ? OR t.tenant_id IS NULL)');
      params.push(t);
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const fallbackSql = `
      SELECT
        t.id,
        t.project_id,
        t.title,
        t.description,
        t.status,
        t.is_important,
        t.due_date,
        t.customer_ids,
        t.linked_rd_task_id,
        t.linked_rd_task_title,
        t.linked_rd_task_category,
        t.linked_rd_project_id,
        t.linked_rd_project_name,
        t.created_at,
        t.updated_at,
        t.assigned_to,
        u.name AS assigned_to_name,
        u.avatar_url AS assigned_to_avatar
      FROM todos t
      LEFT JOIN users u ON u.id = t.assigned_to
      ${whereSql}
      ORDER BY t.is_important DESC, t.created_at DESC
    `;
    const rows = await prisma.$queryRawUnsafe(fallbackSql, ...params);
    return rows.map(mapFallbackTodoRecord);
  }
};

/**
 * Get todo count by optional filters.
 * @param {string|null} assignedTo
 * @param {string|null} status
 * @returns {Promise<number>}
 */
export const getTodoCount = async (assignedTo = null, status = 'Pending', tenantId = null) => {
  const base = {};
  if (assignedTo) {
    const parsedAssignedTo = parseInt(assignedTo);
    if (!Number.isNaN(parsedAssignedTo)) {
      base.assigned_to = parsedAssignedTo;
    }
  }
  if (status) {
    base.status = status;
  }

  return prisma.todos.count({ where: scopeTodosWhere(base, tenantId) });
};

/**
 * Get todo summary for one assignee.
 * @param {string|null} assignedTo
 * @param {string|null} todayDate
 * @returns {Promise<{ totalAssigned: number; todayPending: number }>}
 */
export const getTodoSummary = async (assignedTo = null, todayDate = null, tenantId = null) => {
  const assignedUserId = parseInt(assignedTo);
  if (Number.isNaN(assignedUserId)) {
    return { totalAssigned: 0, todayPending: 0 };
  }

  const dateBase = todayDate ? new Date(`${todayDate}T00:00:00`) : new Date();
  const startOfDay = new Date(dateBase);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(startOfDay);
  endOfDay.setDate(endOfDay.getDate() + 1);

  const [totalAssigned, todayPending] = await Promise.all([
    prisma.todos.count({
      where: scopeTodosWhere({ assigned_to: assignedUserId }, tenantId)
    }),
    prisma.todos.count({
      where: scopeTodosWhere(
        {
          assigned_to: assignedUserId,
          status: 'Pending',
          due_date: {
            gte: startOfDay,
            lt: endOfDay
          }
        },
        tenantId
      )
    })
  ]);

  return { totalAssigned, todayPending };
};

/**
 * Create a new todo
 * @param {Object} data 
 * @param {string} userName 
 * @param {string|number|undefined} userId — current user (x-user-id); used for auto follow-up row
 * @returns {Promise<Object>}
 */
export const createTodo = async (data, userName, userId, tenantId = null) => {
  const {
    title,
    description,
    isImportant,
    is_important,
    dueDate,
    due_date,
    projectId,
    assignedTo,
    customerIds,
    linkedRDTaskId,
    linkedRDTaskTitle,
    linkedRDTaskCategory,
    linkedRDProjectId,
    linkedRDProjectName
  } = data;

  // Coalesce values
  const importantVal = isImportant !== undefined ? isImportant : is_important;
  const dateVal = dueDate !== undefined ? dueDate : due_date;

  const effectiveTenantId = requireTenantId(
    await resolveTenantIdForTodoCreate(data, tenantId),
    'createTodo'
  );

  const todo = await prisma.todos.create({
    data: {
      title,
      description,
      is_important: importantVal || false,
      due_date: dateVal ? new Date(dateVal) : null,
      project_id: projectId ? parseInt(projectId) : null,
      assigned_to: assignedTo ? parseInt(assignedTo) : null,
      customer_ids: customerIds || null,
      linked_rd_task_id: linkedRDTaskId || null,
      linked_rd_task_title: linkedRDTaskTitle || null,
      linked_rd_task_category: linkedRDTaskCategory || null,
      linked_rd_project_id: linkedRDProjectId || null,
      linked_rd_project_name: linkedRDProjectName || null,
      status: 'Pending',
      ...prismaTenantData(effectiveTenantId)
    },
    include: {
      users: {
        select: { name: true, avatar_url: true }
      }
    }
  });

  await logAction(
    '0',
    userName || 'System',
    'CREATE',
    'Todo',
    todo.id.toString(),
    `Created todo: ${title}`
  );

  // Send notification if todo is assigned to a user
  if (todo.assigned_to) {
    try {
      let projectName = null;
      if (todo.project_id) {
        const project = await prisma.projects.findUnique({
          where: { id: todo.project_id },
          select: { name: true }
        });
        projectName = project?.name;
      }
      await notificationService.notifyTodoAssignment(
        todo.assigned_to,
        todo.id,
        title,
        projectName,
        userName || 'System',
        todo.project_id,
        effectiveTenantId
      );
    } catch (error) {
      console.error('Failed to send todo assignment notification:', error);
    }
  }

  await appendTodoSystemFollowUp(userId, todo.id, 'created', { title: todo.title }, tenantId);

  return {
    id: todo.id,
    projectId: todo.project_id,
    title: todo.title,
    description: todo.description,
    status: todo.status,
    isImportant: todo.is_important,
    dueDate: todo.due_date ? todo.due_date.toISOString().split('T')[0] : '',
    assignedTo: todo.assigned_to ? todo.assigned_to.toString() : undefined,
    assignedToName: todo.users?.name,
    assignedToAvatar: todo.users?.avatar_url,
    customerIds: todo.customer_ids,
    linkedRDTaskId: todo.linked_rd_task_id || undefined,
    linkedRDTaskTitle: todo.linked_rd_task_title || undefined,
    linkedRDTaskCategory: todo.linked_rd_task_category || undefined,
    linkedRDProjectId: todo.linked_rd_project_id || undefined,
    linkedRDProjectName: todo.linked_rd_project_name || undefined,
    createdAt: todo.created_at
  };
};

/**
 * Update a todo
 * @param {string} id 
 * @param {Object} data 
 * @param {string} userName 
 * @param {string|number|undefined} userId — current user; used for auto follow-up row on edit
 * @returns {Promise<Object>}
 */
export const updateTodo = async (id, data, userName, userId, tenantId = null) => {
  const todoId = parseInt(id);
  const existingScoped = await prisma.todos.findFirst({
    where: scopeTodosWhere({ id: todoId }, tenantId),
    select: { id: true }
  });
  if (!existingScoped) {
    throw new Error('Todo not found');
  }
  const {
    title,
    description,
    status,
    isImportant,
    is_important,
    dueDate,
    due_date,
    assignedTo,
    customerIds,
    linkedRDTaskId,
    linkedRDTaskTitle,
    linkedRDTaskCategory,
    linkedRDProjectId,
    linkedRDProjectName
  } = data;

  // Coalesce values
  const importantVal = isImportant !== undefined ? isImportant : is_important;
  const dateVal = dueDate !== undefined ? dueDate : due_date;

  const updateData = {};
  if (title !== undefined) updateData.title = title;
  if (description !== undefined) updateData.description = description;
  if (status !== undefined) updateData.status = status;
  if (importantVal !== undefined) updateData.is_important = importantVal;
  if (dateVal !== undefined) updateData.due_date = dateVal ? new Date(dateVal) : null;

  if (assignedTo !== undefined) updateData.assigned_to = assignedTo ? parseInt(assignedTo) : null;
  if (customerIds !== undefined) updateData.customer_ids = customerIds;
  if (linkedRDTaskId !== undefined) updateData.linked_rd_task_id = linkedRDTaskId || null;
  if (linkedRDTaskTitle !== undefined) updateData.linked_rd_task_title = linkedRDTaskTitle || null;
  if (linkedRDTaskCategory !== undefined) updateData.linked_rd_task_category = linkedRDTaskCategory || null;
  if (linkedRDProjectId !== undefined) updateData.linked_rd_project_id = linkedRDProjectId || null;
  if (linkedRDProjectName !== undefined) updateData.linked_rd_project_name = linkedRDProjectName || null;

  const todo = await prisma.todos.update({
    where: { id: todoId },
    data: updateData,
    include: {
      users: {
        select: { name: true, avatar_url: true }
      }
    }
  });

  await logAction(
    '0',
    userName || 'System',
    'UPDATE',
    'Todo',
    todo.id.toString(),
    `Updated todo: ${todo.title}`
  );

  // Send notification if assignment changed to a new user
  if (assignedTo !== undefined && updateData.assigned_to) {
    try {
      // Check if assignment actually changed
      const oldTodo = await prisma.todos.findFirst({
        where: scopeTodosWhere({ id: todoId }, tenantId),
        select: { assigned_to: true }
      });

      if (!oldTodo || oldTodo.assigned_to !== updateData.assigned_to) {
        let projectName = null;
        if (todo.project_id) {
          const project = await prisma.projects.findUnique({
            where: { id: todo.project_id },
            select: { name: true, tenant_id: true }
          });
          if (project && project.tenant_id != null) {
            const tid = requireTenantId(tenantId, 'updateTodo-notify');
            if (String(project.tenant_id).trim() !== String(tid).trim()) {
              projectName = null;
            } else {
              projectName = project?.name;
            }
          } else {
            projectName = project?.name;
          }
        }
        await notificationService.notifyTodoAssignment(
          updateData.assigned_to,
          todo.id,
          todo.title,
          projectName,
          userName || 'System',
          todo.project_id,
          todo.tenant_id ? String(todo.tenant_id) : null
        );
      }
    } catch (error) {
      console.error('Failed to send todo assignment notification:', error);
    }
  }

  await appendTodoSystemFollowUp(userId, todo.id, 'updated', { title: todo.title }, tenantId);

  return {
    id: todo.id,
    projectId: todo.project_id,
    title: todo.title,
    description: todo.description,
    status: todo.status,
    isImportant: todo.is_important,
    dueDate: todo.due_date ? todo.due_date.toISOString().split('T')[0] : '',
    assignedTo: todo.assigned_to ? todo.assigned_to.toString() : undefined,
    assignedToName: todo.users?.name,
    assignedToAvatar: todo.users?.avatar_url,
    customerIds: todo.customer_ids,
    linkedRDTaskId: todo.linked_rd_task_id || undefined,
    linkedRDTaskTitle: todo.linked_rd_task_title || undefined,
    linkedRDTaskCategory: todo.linked_rd_task_category || undefined,
    linkedRDProjectId: todo.linked_rd_project_id || undefined,
    linkedRDProjectName: todo.linked_rd_project_name || undefined,
    createdAt: todo.created_at
  };
};

/**
 * Delete a todo
 * @param {string} id 
 * @param {string} userName 
 * @returns {Promise<void>}
 */
export const deleteTodo = async (id, userName, tenantId = null) => {
  const todoId = parseInt(id);

  // Check if exists
  const todo = await prisma.todos.findFirst({
    where: scopeTodosWhere({ id: todoId }, tenantId)
  });

  if (!todo) {
    throw new Error('Todo not found');
  }

  await prisma.todos.delete({
    where: { id: todoId }
  });

  await logAction(
    '0',
    userName || 'System',
    'DELETE',
    'Todo',
    id,
    `Deleted todo: ${todo.title}`
  );
};

const mapTodoFollowUpRow = (row) => ({
  id: String(row.id),
  todoId: String(row.todo_id),
  userId: String(row.user_id),
  userName: row.users?.name,
  userAvatar: row.users?.avatar_url,
  content: row.content || '',
  createdAt: row.created_at
});

const mapLegacyTodoFollowUpRawRow = (row) => ({
  id: String(row.id),
  todoId: String(row.todo_id),
  userId: String(row.user_id),
  userName: row.user_name || undefined,
  userAvatar: row.user_avatar || undefined,
  content: row.content || '',
  createdAt: row.created_at
});

/**
 * @param {string} todoId
 */
export const getTodoFollowUps = async (todoId, tenantId = null) => {
  const id = parseInt(String(todoId), 10);
  if (Number.isNaN(id)) return [];

  const parent = await prisma.todos.findFirst({
    where: scopeTodosWhere({ id }, tenantId),
    select: { id: true, tenant_id: true }
  });
  if (!parent) return [];

  const followTenantId = parent.tenant_id;
  try {
    const rows = await prisma.todo_followups.findMany({
      where: { todo_id: id, ...(followTenantId != null ? { tenant_id: followTenantId } : {}) },
      include: {
        users: {
          select: { name: true, avatar_url: true }
        }
      },
      orderBy: { created_at: 'desc' }
    });

    return rows.map(mapTodoFollowUpRow);
  } catch (error) {
    if (!isLegacyTodoFollowupsSchemaError(error)) throw error;
    console.error('[todo] getTodoFollowUps fallback to legacy created_by schema:', error);
    const rows = await prisma.$queryRawUnsafe(
      `SELECT
         tf.id,
         tf.todo_id,
         tf.created_by AS user_id,
         tf.content,
         tf.created_at,
         u.name AS user_name,
         u.avatar_url AS user_avatar
       FROM todo_followups tf
       LEFT JOIN users u ON u.id = tf.created_by
       WHERE tf.todo_id = ?
       ORDER BY tf.created_at DESC`,
      id
    );
    return rows.map(mapLegacyTodoFollowUpRawRow);
  }
};

/**
 * @param {string} userId
 * @param {string} content
 * @param {string} todoId
 */
export const createTodoFollowUp = async (userId, content, todoId, tenantId = null) => {
  const uid = parseInt(String(userId), 10);
  const tid = parseInt(String(todoId), 10);
  if (Number.isNaN(uid) || Number.isNaN(tid)) {
    throw new Error('Invalid todo or user');
  }

  const todo = await prisma.todos.findFirst({
    where: scopeTodosWhere({ id: tid }, tenantId),
    select: { id: true, tenant_id: true }
  });
  if (!todo) {
    throw new Error('Todo not found');
  }

  try {
    const followTenantId = requireTenantId(
      (todo.tenant_id != null && String(todo.tenant_id).trim() !== ''
        ? String(todo.tenant_id).trim()
        : null) ||
        (tenantId != null && String(tenantId).trim() !== '' ? String(tenantId).trim() : null),
      'createTodoFollowUp'
    );
    const row = await prisma.todo_followups.create({
      data: {
        todo_id: tid,
        user_id: uid,
        content: content || '',
        created_at: new Date(),
        updated_at: new Date(),
        ...prismaTenantData(followTenantId)
      },
      include: {
        users: {
          select: { name: true, avatar_url: true }
        }
      }
    });

    await prisma.todos.update({
      where: { id: tid },
      data: { updated_at: new Date() }
    });

    return mapTodoFollowUpRow(row);
  } catch (error) {
    if (!isLegacyTodoFollowupsSchemaError(error)) throw error;
    console.error('[todo] createTodoFollowUp fallback to legacy created_by schema:', error);
    await prisma.$queryRawUnsafe(
      `INSERT INTO todo_followups (todo_id, created_by, content, created_at, updated_at)
       VALUES (?, ?, ?, NOW(), NOW())`,
      tid,
      uid,
      content || ''
    );
    const rows = await prisma.$queryRawUnsafe(
      `SELECT
         tf.id,
         tf.todo_id,
         tf.created_by AS user_id,
         tf.content,
         tf.created_at,
         u.name AS user_name,
         u.avatar_url AS user_avatar
       FROM todo_followups tf
       LEFT JOIN users u ON u.id = tf.created_by
       WHERE tf.todo_id = ?
       ORDER BY tf.id DESC
       LIMIT 1`,
      tid
    );
    await prisma.todos.update({
      where: { id: tid },
      data: { updated_at: new Date() }
    });
    return rows[0] ? mapLegacyTodoFollowUpRawRow(rows[0]) : {
      id: '',
      todoId: String(tid),
      userId: String(uid),
      userName: undefined,
      userAvatar: undefined,
      content: content || '',
      createdAt: new Date()
    };
  }
};

/**
 * Auto follow-up when todo is created or updated via API (mirrors task history in UI).
 * @param {'created'|'updated'} kind
 */
async function appendTodoSystemFollowUp(userId, todoId, kind, { title } = {}, tenantId = null) {
  const uid = parseInt(String(userId || ''), 10);
  if (Number.isNaN(uid) || uid <= 0) return;
  const tid = parseInt(String(todoId), 10);
  if (Number.isNaN(tid)) return;
  const html =
    kind === 'created'
      ? `<p>${title ? `已创建待办「${escapeHtmlForFollowUp(title)}」` : '已创建待办'}</p>`
      : '<p>已更新待办</p>';
  try {
    await createTodoFollowUp(String(uid), html, String(tid), tenantId);
  } catch (e) {
    console.error('[todo] appendTodoSystemFollowUp failed', e);
  }
}

/**
 * @param {string} userId
 * @param {string} id follow-up id
 * @param {string} content
 */
export const updateTodoFollowUp = async (userId, id, content, tenantId = null) => {
  const followUpId = parseInt(String(id), 10);
  const uid = parseInt(String(userId), 10);
  if (Number.isNaN(followUpId) || Number.isNaN(uid)) {
    throw new Error('Invalid id');
  }

  const existing = await prisma.todo_followups.findUnique({
    where: { id: followUpId },
    include: { todos: { select: { tenant_id: true } } }
  });
  if (!existing) {
    throw new Error('Follow-up not found');
  }
  const parentTenantId = existing.todos?.tenant_id;
  if (parentTenantId != null) {
    const tid = requireTenantId(tenantId, 'updateTodoFollowUp');
    if (String(parentTenantId).trim() !== String(tid).trim()) {
      throw new Error('Follow-up not found');
    }
  }
  const parentOk = await prisma.todos.findFirst({
    where: scopeTodosWhere({ id: existing.todo_id }, tenantId),
    select: { id: true }
  });
  if (!parentOk) {
    throw new Error('Follow-up not found');
  }
  if (existing.user_id !== uid) {
    throw new Error('Unauthorized');
  }

  const row = await prisma.todo_followups.update({
    where: { id: followUpId },
    data: {
      content: content || '',
      updated_at: new Date()
    },
    include: {
      users: {
        select: { name: true, avatar_url: true }
      }
    }
  });

  await prisma.todos.update({
    where: { id: existing.todo_id },
    data: { updated_at: new Date() }
  });

  return mapTodoFollowUpRow(row);
};

/**
 * @param {string} userId
 * @param {string} id follow-up id
 */
export const deleteTodoFollowUp = async (userId, id, tenantId = null) => {
  const followUpId = parseInt(String(id), 10);
  const uid = parseInt(String(userId), 10);
  if (Number.isNaN(followUpId) || Number.isNaN(uid)) {
    throw new Error('Invalid id');
  }

  const existing = await prisma.todo_followups.findUnique({
    where: { id: followUpId },
    include: { todos: { select: { tenant_id: true } } }
  });
  if (!existing) {
    throw new Error('Follow-up not found');
  }
  const parentTenantId = existing.todos?.tenant_id;
  if (parentTenantId != null) {
    const tid = requireTenantId(tenantId, 'deleteTodoFollowUp');
    if (String(parentTenantId).trim() !== String(tid).trim()) {
      throw new Error('Follow-up not found');
    }
  }
  const parentOk = await prisma.todos.findFirst({
    where: scopeTodosWhere({ id: existing.todo_id }, tenantId),
    select: { id: true }
  });
  if (!parentOk) {
    throw new Error('Follow-up not found');
  }
  if (existing.user_id !== uid) {
    throw new Error('Unauthorized');
  }

  await prisma.todo_followups.delete({
    where: { id: followUpId }
  });

  await prisma.todos.update({
    where: { id: existing.todo_id },
    data: { updated_at: new Date() }
  });
};
