import pool, { paginate } from './hrm.repository.shared.js';

export const createChecklistTemplate = async (payload) => {
    const normalizedTemplateJson = payload.templateJson == null
        ? null
        : (typeof payload.templateJson === 'string' ? payload.templateJson : JSON.stringify(payload.templateJson));
    await pool.query(
        `INSERT INTO hrm_checklist_templates
         (id, name, category, trigger_event, status, template_json, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
            payload.id,
            payload.name,
            payload.category || 'ONBOARDING',
            payload.triggerEvent || null,
            payload.status || 'ACTIVE',
            normalizedTemplateJson,
            payload.createdBy || null
        ]
    );
};

export const findChecklistTemplateById = async (id) => {
    const [rows] = await pool.query(
        `SELECT * FROM hrm_checklist_templates WHERE id = ? LIMIT 1`,
        [id]
    );
    return rows[0] || null;
};

export const listChecklistTemplates = async ({ category, status, page, limit }) => {
    const p = paginate(page, limit);
    const filters = [];
    const args = [];
    if (category) {
        filters.push('t.category = ?');
        args.push(category);
    }
    if (status) {
        filters.push('t.status = ?');
        args.push(status);
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const [rows] = await pool.query(
        `SELECT t.*
         FROM hrm_checklist_templates t
         ${where}
         ORDER BY t.created_at DESC
         LIMIT ? OFFSET ?`,
        [...args, p.limit, p.offset]
    );
    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM hrm_checklist_templates t ${where}`,
        args
    );
    return { rows, total: Number(countRows?.[0]?.total || 0), page: p.page, limit: p.limit };
};

export const createChecklistInstance = async (payload) => {
    await pool.query(
        `INSERT INTO hrm_checklist_instances
         (id, template_id, user_id, instance_type, status, due_date, started_at, completed_at, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
            payload.id,
            payload.templateId,
            payload.userId,
            payload.instanceType || 'ONBOARDING',
            payload.status || 'OPEN',
            payload.dueDate || null,
            payload.startedAt || null,
            payload.completedAt || null,
            payload.createdBy || null
        ]
    );
};

export const findChecklistInstanceById = async (id) => {
    const [rows] = await pool.query(
        `SELECT i.*,
                i.user_id,
                u.name AS employee_name,
                t.name AS template_name
         FROM hrm_checklist_instances i
         LEFT JOIN users u ON u.id = i.user_id
         LEFT JOIN hrm_checklist_templates t ON t.id = i.template_id
         WHERE i.id = ?
         LIMIT 1`,
        [id]
    );
    return rows[0] || null;
};

export const listChecklistInstances = async ({ teamMemberId, status, instanceType, page, limit }) => {
    const p = paginate(page, limit);
    const filters = [];
    const args = [];
    if (teamMemberId) {
        filters.push('i.user_id = ?');
        args.push(teamMemberId);
    }
    if (status) {
        filters.push('i.status = ?');
        args.push(status);
    }
    if (instanceType) {
        filters.push('i.instance_type = ?');
        args.push(instanceType);
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const [rows] = await pool.query(
        `SELECT i.*,
                i.user_id,
                u.name AS employee_name,
                t.name AS template_name
         FROM hrm_checklist_instances i
         LEFT JOIN users u ON u.id = i.user_id
         LEFT JOIN hrm_checklist_templates t ON t.id = i.template_id
         ${where}
         ORDER BY i.created_at DESC
         LIMIT ? OFFSET ?`,
        [...args, p.limit, p.offset]
    );
    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM hrm_checklist_instances i ${where}`,
        args
    );
    return { rows, total: Number(countRows?.[0]?.total || 0), page: p.page, limit: p.limit };
};

export const createChecklistTask = async (payload) => {
    await pool.query(
        `INSERT INTO hrm_checklist_tasks
         (id, instance_id, title, owner_user_id, status, due_date, completed_at, remark, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
            payload.id,
            payload.instanceId,
            payload.title,
            payload.ownerUserId || null,
            payload.status || 'TODO',
            payload.dueDate || null,
            payload.completedAt || null,
            payload.remark || null,
            payload.sortOrder || 0
        ]
    );
};

export const listChecklistTasksByInstanceId = async (instanceId) => {
    const [rows] = await pool.query(
        `SELECT t.*,
                owner.name AS owner_name
         FROM hrm_checklist_tasks t
         LEFT JOIN users owner ON owner.id = t.owner_user_id
         WHERE t.instance_id = ?
         ORDER BY t.sort_order ASC, t.created_at ASC`,
        [instanceId]
    );
    return rows;
};

export const findChecklistTaskById = async (id) => {
    const [rows] = await pool.query(
        `SELECT * FROM hrm_checklist_tasks WHERE id = ? LIMIT 1`,
        [id]
    );
    return rows[0] || null;
};

export const updateChecklistTask = async (id, payload) => {
    await pool.query(
        `UPDATE hrm_checklist_tasks
         SET owner_user_id = ?, status = ?, due_date = ?, completed_at = ?, remark = ?, updated_at = NOW()
         WHERE id = ?`,
        [
            payload.ownerUserId || null,
            payload.status,
            payload.dueDate || null,
            payload.completedAt || null,
            payload.remark || null,
            id
        ]
    );
};

export const updateChecklistInstanceStatus = async (id, payload) => {
    await pool.query(
        `UPDATE hrm_checklist_instances
         SET status = ?, completed_at = ?, updated_at = NOW()
         WHERE id = ?`,
        [
            payload.status,
            payload.completedAt || null,
            id
        ]
    );
};
