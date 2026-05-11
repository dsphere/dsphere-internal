import { v4 as uuidv4 } from 'uuid';
import prisma from '../../utils/prisma.js';
import { logAction } from '../../auditService.js';
import { notifyTaskAssignment, notifyBatchTaskAssignment, notifyTaskUpdateParticipants } from './rdProject.notifications.js';
import { encrypt, decrypt } from '../../encryption.js';

// Helper to format date for DB (Prisma handles Date objects, but we might need to ensure valid dates)
export const toDate = (date) => {
    if (!date) return null;
    return new Date(date);
};

/** @param {string|null} tenantId @returns {Promise<Set<string>|null>} */
async function rdProjectIdSetForTenant(tenantId) {
    if (!tenantId) return null;
    const rows = await prisma.$queryRawUnsafe(
        'SELECT id FROM rd_projects WHERE tenant_id = ? OR tenant_id IS NULL',
        tenantId
    );
    return new Set((rows || []).map((r) => String(r.id)));
}

/** @param {string|null|undefined} projectId @param {string|null} tenantId */
async function rdProjectExistsForTenant(projectId, tenantId) {
    if (!projectId || !tenantId) return false;
    const rows = await prisma.$queryRawUnsafe(
        'SELECT 1 AS ok FROM rd_projects WHERE id = ? AND (tenant_id = ? OR tenant_id IS NULL)',
        projectId,
        tenantId
    );
    return Boolean(rows?.length);
}

/** Prisma WHERE fragment: matches rows belonging to given tenant. */
function tenantMatch(tid) {
    return { tenant_id: tid };
}

function requireTenantId(tenantId) {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const err = new Error('Tenant context is required');
        err.code = 'TENANT_REQUIRED';
        throw err;
    }
    return normalized;
}

/** Persist tenant_id on insert when the column exists in DB (Prisma model may omit it). */
async function setRdProjectTenantColumn(projectId, tenantId) {
    if (!projectId) return;
    const tid = requireTenantId(tenantId);
    await prisma.$executeRawUnsafe(
        'UPDATE `rd_projects` SET tenant_id = ? WHERE id = ?',
        tid,
        projectId
    );
}

/**
 * New canonical RD task statuses (7 values, single-word PascalCase).
 * "Closed" display text = 已完成/Completed (renamed from 已关闭).
 * Terminal: Closed, Rejected. "Incomplete" excludes these two.
 */
const RD_TASK_NEW_STATUSES = ['New', 'InProgress', 'ReadyForTest', 'Testing', 'TestFailed', 'Closed', 'Rejected', 'Suspended'];
const RD_TASK_TERMINAL_STATUSES = new Set(['Closed', 'Rejected']);

const LEGACY_STATUS_MAP = {
    'New': 'New',
    'Under PRD': 'InProgress', 'Under_PRD': 'InProgress',
    'Done PRD': 'InProgress', 'Done_PRD': 'InProgress',
    'Developing': 'InProgress',
    'Developed': 'ReadyForTest',
    'Ready for Testing': 'ReadyForTest', 'Ready_for_Testing': 'ReadyForTest',
    'Testing': 'Testing',
    'Tested': 'Closed',
    'Test Failed': 'TestFailed', 'Test_Failed': 'TestFailed',
    'On Hold': 'Suspended', 'On_Hold': 'Suspended',
    'Rejected': 'Rejected',
    'Online': 'Closed',
    'Deployed': 'Closed',
    'Closed': 'Closed',
    'Completed': 'Closed',
    'Pending': 'New',
};

/** Normalize status: maps legacy values to new canonical values; new values pass through. */
const normalizeStatus = (status) => {
    if (!status) return status;
    const trimmed = String(status).trim();
    if (RD_TASK_NEW_STATUSES.includes(trimmed)) return trimmed;
    if (LEGACY_STATUS_MAP[trimmed]) return LEGACY_STATUS_MAP[trimmed];
    const spaced = trimmed.replace(/_/g, ' ');
    if (LEGACY_STATUS_MAP[spaced]) return LEGACY_STATUS_MAP[spaced];
    return trimmed;
};

/** Check if a (possibly legacy) status is terminal. */
const isStatusTerminal = (status) => RD_TASK_TERMINAL_STATUSES.has(normalizeStatus(status) || '');

/** DB may store either underscore or space form; OR both in `in` filter */
const expandStatusFilterValues = (statusList) => {
    const out = new Set();
    for (const s of statusList) {
        const raw = String(s || '').trim();
        if (!raw || raw === 'all') continue;
        const n = normalizeStatus(raw);
        out.add(n);
        out.add(n.replace(/_/g, ' '));
        out.add(raw);
        out.add(raw.replace(/ /g, '_'));
    }
    return [...out];
};

/** Query may send `status=a,b` as one string or repeated params (array) */
const parseStatusFilterList = (raw) => {
    if (raw == null || raw === '' || raw === 'all') return [];
    if (Array.isArray(raw)) {
        return raw
            .flatMap((s) => String(s).split(','))
            .map((s) => s.trim())
            .filter((s) => s && s !== 'all');
    }
    return String(raw)
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s && s !== 'all');
};

/** Denormalize status: maps DB values (including legacy) to new canonical display values. */
const denormalizeStatus = (status) => {
    if (!status) return status;
    const raw = status.replace(/_/g, ' ');
    return LEGACY_STATUS_MAP[raw] || (RD_TASK_NEW_STATUSES.includes(status) ? status : raw);
};

const escapeHtml = (value) => String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const parseJsonArray = (value) => {
    if (!value) return [];
    if (Array.isArray(value)) return value.map((v) => String(v));
    try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed.map((v) => String(v)) : [];
    } catch {
        return [];
    }
};

const parseJsonObject = (value) => {
    if (!value) return {};
    if (typeof value === 'object' && !Array.isArray(value)) return value;
    try {
        const parsed = JSON.parse(value);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
};

const _VALID_TASK_CATEGORIES = ['Product Demand', 'Issue', 'Dev Task', 'Test Task', 'Product Task'];

const stripRichText = (value) => String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .trim();

const hasRichTextContent = (value) => {
    const raw = String(value || '');
    if (stripRichText(raw)) return true;
    return /<(img|video|audio|iframe|embed|object|svg|canvas)\b/i.test(raw);
};

const assertQaDefectRequiredFields = ({
    title,
    description,
    status,
    priority,
    assignedTo,
    productLineId
}) => {
    const missing = [];
    if (!String(title || '').trim()) missing.push('title');
    if (!hasRichTextContent(description)) missing.push('description');
    if (!String(status || '').trim()) missing.push('status');
    if (!String(priority || '').trim()) missing.push('priority');
    if (!String(assignedTo || '').trim()) missing.push('assignedTo');
    if (!String(productLineId || '').trim()) missing.push('productLineId');
    if (missing.length > 0) {
        throw new Error(`QA defect required fields missing: ${missing.join(', ')}`);
    }
};

const RD_TASK_VIEW_FILTER_KEYS = ['search', 'priority', 'status', 'assignee', 'quick', 'iteration', 'category', 'sort'];

const sanitizeTaskViews = (views) => {
    if (!Array.isArray(views)) return [];
    return views
        .map((view, index) => {
            const id = String(view?.id || `${Date.now()}_${index}`).trim();
            const name = String(view?.name || '').trim();
            const rawFilters = parseJsonObject(view?.filters);
            const filters = {};
            RD_TASK_VIEW_FILTER_KEYS.forEach((key) => {
                const value = rawFilters[key];
                if (value === null || value === undefined) return;
                filters[key] = String(value);
            });
            if (!id || !name) return null;
            return { id, name, filters };
        })
        .filter(Boolean)
        .slice(0, 20);
};

const normalizeFollowerIds = (value) => {
    if (value === null || value === undefined || value === '') return [];
    const raw = Array.isArray(value) ? value : parseJsonArray(value);
    const normalized = raw
        .map((id) => Number.parseInt(String(id), 10))
        .filter((id) => Number.isInteger(id) && id > 0);
    return Array.from(new Set(normalized));
};

const normalizeSecretText = (value) => {
    if (value == null) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    return '';
};

const collectTaskNotificationRecipientIds = (task) => {
    const recipients = new Set();
    const addUserId = (value) => {
        const parsed = Number.parseInt(String(value), 10);
        if (Number.isInteger(parsed) && parsed > 0) {
            recipients.add(parsed);
        }
    };
    addUserId(task?.assigned_to);
    addUserId(task?.created_by);
    normalizeFollowerIds(task?.follower_ids).forEach((id) => recipients.add(id));
    return Array.from(recipients);
};

const notifyTaskUpdates = async (task, actorName, action) => {
    try {
        const recipientIds = collectTaskNotificationRecipientIds(task);
        if (recipientIds.length === 0) return;
        let projectName = 'Unknown Project';
        if (task.project_id) {
            const project = await prisma.rd_projects.findUnique({
                where: { id: task.project_id, tenant_id: task.tenant_id },
                select: { name: true }
            });
            projectName = project?.name || projectName;
        }
        await notifyTaskUpdateParticipants({
            recipientIds,
            task,
            projectName,
            actorName: actorName || 'System',
            actionType: action?.type || 'updated',
            actionMeta: action?.meta || {}
        });
    } catch (error) {
        console.error('Failed to notify RD task updates:', error);
    }
};

const toDateText = (value) => {
    if (!value) return '';
    try {
        return new Date(value).toISOString().split('T')[0];
    } catch {
        return String(value || '');
    }
};

const textPreview = (value) => {
    if (!value) return '';
    const plain = String(value).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!plain) return '';
    return plain.length > 120 ? `${plain.slice(0, 120)}...` : plain;
};

const formatNamedValue = (value, namesMap = {}, options = {}) => {
    if (value === null || value === undefined || value === '') return '';
    const key = String(value);
    const name = namesMap[key];
    if (!name) return options.unknownLabel || '';
    return name;
};

const buildTaskUpdateLookupContext = async (oldTask, newTask, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const userIds = new Set();
    const productLineIds = new Set();
    const productRequirementIds = new Set();
    const iterationIds = new Set();
    const blockedTaskIds = new Set();
    const customerIds = new Set();

    const addId = (set, value) => {
        if (value === null || value === undefined || value === '') return;
        set.add(String(value));
    };

    addId(userIds, oldTask?.assigned_to);
    addId(userIds, newTask?.assigned_to);
    addId(productLineIds, oldTask?.product_line_id);
    addId(productLineIds, newTask?.product_line_id);
    addId(productRequirementIds, oldTask?.product_requirement_id);
    addId(productRequirementIds, newTask?.product_requirement_id);
    addId(iterationIds, oldTask?.iteration_id);
    addId(iterationIds, newTask?.iteration_id);
    addId(blockedTaskIds, oldTask?.blocked_by_task_id);
    addId(blockedTaskIds, newTask?.blocked_by_task_id);

    parseJsonArray(oldTask?.customer_ids).forEach((id) => addId(customerIds, id));
    parseJsonArray(newTask?.customer_ids).forEach((id) => addId(customerIds, id));

    const userNumericIds = Array.from(userIds)
        .map((id) => Number.parseInt(id, 10))
        .filter((id) => Number.isInteger(id));
    const customerNumericIds = Array.from(customerIds)
        .map((id) => Number.parseInt(id, 10))
        .filter((id) => Number.isInteger(id));
    const [
        users,
        productLines,
        productRequirements,
        iterations,
        customers,
        blockedTasks
    ] = await Promise.all([
        (userNumericIds.length > 0 && prisma.users?.findMany)
            ? prisma.users.findMany({
                where: { id: { in: userNumericIds }, tenant_id: tid },
                select: { id: true, name: true }
            })
            : Promise.resolve([]),
        (productLineIds.size > 0 && prisma.product_lines?.findMany)
            ? prisma.product_lines.findMany({
                where: { id: { in: Array.from(productLineIds) }, tenant_id: tid },
                select: { id: true, name: true }
            })
            : Promise.resolve([]),
        (productRequirementIds.size > 0 && prisma.product_requirements?.findMany)
            ? prisma.product_requirements.findMany({
                where: { id: { in: Array.from(productRequirementIds) }, tenant_id: tid },
                select: { id: true, title: true }
            })
            : Promise.resolve([]),
        (iterationIds.size > 0 && prisma.product_iterations?.findMany)
            ? prisma.product_iterations.findMany({
                where: { id: { in: Array.from(iterationIds) }, tenant_id: tid },
                select: { id: true, name: true }
            })
            : Promise.resolve([]),
        (customerNumericIds.length > 0 && prisma.customers?.findMany)
            ? prisma.customers.findMany({
                where: { id: { in: customerNumericIds }, tenant_id: tid },
                select: { id: true, company_name: true, short_name: true }
            })
            : Promise.resolve([]),
        (blockedTaskIds.size > 0 && prisma.rd_tasks?.findMany)
            ? prisma.rd_tasks.findMany({
                where: { id: { in: Array.from(blockedTaskIds) }, tenant_id: tid },
                select: { id: true, title: true }
            })
            : Promise.resolve([])
    ]);

    const toNameMap = (rows, getName) => (Array.isArray(rows) ? rows : []).reduce((acc, row) => {
        acc[String(row.id)] = getName(row);
        return acc;
    }, {});

    return {
        userNames: toNameMap(users, (u) => u.name || String(u.id)),
        productLineNames: toNameMap(productLines, (p) => p.name || String(p.id)),
        productRequirementNames: toNameMap(productRequirements, (r) => r.title || String(r.id)),
        iterationNames: toNameMap(iterations, (it) => it.name || String(it.id)),
        customerNames: toNameMap(customers, (c) => c.short_name || c.company_name || String(c.id)),
        blockedTaskNames: toNameMap(blockedTasks, (t) => t.title || String(t.id))
    };
};

const buildTaskUpdateActivityContent = (oldTask, newTask, lookupContext = {}) => {
    const changes = [];
    const {
        userNames = {},
        productLineNames = {},
        productRequirementNames = {},
        iterationNames = {},
        customerNames = {},
        blockedTaskNames = {}
    } = lookupContext;

    const addChange = (field, before, after) => {
        const b = String(before || '');
        const a = String(after || '');
        if (b === a) return;
        changes.push({ field, before: b, after: a });
    };
    const addTextChange = (field, before, after) => {
        const b = textPreview(before);
        const a = textPreview(after);
        if (b === a) return;
        changes.push({ field, before: b, after: a });
    };
    const addArrayChange = (field, before, after) => {
        const b = parseJsonArray(before).sort();
        const a = parseJsonArray(after).sort();
        if (b.join(',') === a.join(',')) return;
        changes.push({ field, before: b, after: a });
    };

    addChange('title', oldTask.title, newTask.title);
    addTextChange('description', oldTask.description, newTask.description);
    addTextChange('expectation', oldTask.expectation, newTask.expectation);
    addChange('status', denormalizeStatus(oldTask.status), denormalizeStatus(newTask.status));
    addChange('priority', oldTask.priority, newTask.priority);
    addChange('assignedTo',
        formatNamedValue(oldTask.assigned_to, userNames, { unknownLabel: '' }),
        formatNamedValue(newTask.assigned_to, userNames, { unknownLabel: '' })
    );
    {
        const b = normalizeFollowerIds(oldTask.follower_ids).sort((x, y) => x - y).join(',');
        const a = normalizeFollowerIds(newTask.follower_ids).sort((x, y) => x - y).join(',');
        if (b !== a) {
            changes.push({ field: 'followers', before: b, after: a });
        }
    }
    addArrayChange('attachments', oldTask.attachments, newTask.attachments);
    addChange('dueDate', toDateText(oldTask.due_date), toDateText(newTask.due_date));
    addChange('category', oldTask.category, newTask.category);
    addChange('prdLink', oldTask.prd_link, newTask.prd_link);
    addChange('productModule', oldTask.product_module, newTask.product_module);
    addChange('productLine',
        formatNamedValue(oldTask.product_line_id, productLineNames, { unknownLabel: '' }),
        formatNamedValue(newTask.product_line_id, productLineNames, { unknownLabel: '' })
    );
    addChange('productRequirement',
        formatNamedValue(oldTask.product_requirement_id, productRequirementNames, { unknownLabel: '' }),
        formatNamedValue(newTask.product_requirement_id, productRequirementNames, { unknownLabel: '' })
    );
    addChange('productPage', oldTask.product_page, newTask.product_page);
    addChange('iteration',
        formatNamedValue(oldTask.iteration_id, iterationNames, { unknownLabel: '' }),
        formatNamedValue(newTask.iteration_id, iterationNames, { unknownLabel: '' })
    );
    addArrayChange('customers',
        parseJsonArray(oldTask.customer_ids).map((id) => formatNamedValue(id, customerNames, { unknownLabel: id })),
        parseJsonArray(newTask.customer_ids).map((id) => formatNamedValue(id, customerNames, { unknownLabel: id }))
    );
    addArrayChange('tickets', oldTask.ticket_titles, newTask.ticket_titles);
    addChange('blockedByTask',
        formatNamedValue(oldTask.blocked_by_task_id, blockedTaskNames, { unknownLabel: '' }),
        formatNamedValue(newTask.blocked_by_task_id, blockedTaskNames, { unknownLabel: '' })
    );
    addTextChange('blockerReason', oldTask.blocker_reason, newTask.blocker_reason);
    addTextChange('envServerAddress', oldTask.env_server_address, newTask.env_server_address);
    addTextChange('envBackendBranch', oldTask.env_backend_branch, newTask.env_backend_branch);
    addTextChange('envFrontendBranch', oldTask.env_frontend_branch, newTask.env_frontend_branch);
    addTextChange('envExtensionBaseBranch', oldTask.env_extension_base_branch, newTask.env_extension_base_branch);
    addTextChange('envExtensionBizBranch', oldTask.env_extension_biz_branch, newTask.env_extension_biz_branch);
    addTextChange('envBrowserVersionMac', oldTask.env_browser_version_mac, newTask.env_browser_version_mac);
    addTextChange('envBrowserVersionWindows', oldTask.env_browser_version_windows, newTask.env_browser_version_windows);
    addTextChange('envExtensionBaseVersion', oldTask.env_extension_base_version, newTask.env_extension_base_version);
    addTextChange('envExtensionBizVersion', oldTask.env_extension_biz_version, newTask.env_extension_biz_version);
    addTextChange('envUserAccount', oldTask.env_user_account, newTask.env_user_account);
    if ((oldTask.env_user_password || '') !== (newTask.env_user_password || '')) {
        changes.push({ field: 'envUserPassword', before: '***', after: '***' });
    }

    if (changes.length === 0) return null;
    return JSON.stringify({ __activity__: true, changes });
};

/** Idle after last buffered autosave before flush; default 60s (client also nudges via GET). */
const RD_TASK_ACTIVITY_IDLE_MS = Number.parseInt(process.env.RD_TASK_ACTIVITY_IDLE_MS || '60000', 10);

const isActivityContentOnlyDescriptionExpectation = (activityContent) => {
    try {
        const o = JSON.parse(activityContent);
        if (!o?.__activity__ || !Array.isArray(o.changes)) return false;
        return o.changes.length > 0 && o.changes.every((c) => c.field === 'description' || c.field === 'expectation');
    } catch {
        return false;
    }
};

/** Persisted on first autosave in a session; used to diff baseline → current on flush. */
const snapshotTaskRowForBaselineJson = (task) => {
    if (!task) return '{}';
    return JSON.stringify({
        title: task.title,
        description: task.description,
        expectation: task.expectation,
        status: task.status,
        priority: task.priority,
        assigned_to: task.assigned_to,
        follower_ids: task.follower_ids,
        due_date: task.due_date,
        category: task.category,
        customer_ids: task.customer_ids,
        attachments: task.attachments,
        prd_link: task.prd_link,
        product_module: task.product_module,
        product_line_id: task.product_line_id,
        product_requirement_id: task.product_requirement_id,
        product_page: task.product_page,
        iteration_id: task.iteration_id,
        ticket_ids: task.ticket_ids,
        ticket_titles: task.ticket_titles,
        blocked_by_task_id: task.blocked_by_task_id,
        blocker_reason: task.blocker_reason,
        env_server_address: task.env_server_address,
        env_backend_branch: task.env_backend_branch,
        env_frontend_branch: task.env_frontend_branch,
        env_extension_base_branch: task.env_extension_base_branch,
        env_extension_biz_branch: task.env_extension_biz_branch,
        env_browser_version_mac: task.env_browser_version_mac,
        env_browser_version_windows: task.env_browser_version_windows,
        env_extension_base_version: task.env_extension_base_version,
        env_extension_biz_version: task.env_extension_biz_version,
        env_user_account: task.env_user_account,
        env_user_password: task.env_user_password,
        qa_module_id: task.qa_module_id,
        qa_resource_menu_ref: task.qa_resource_menu_ref,
        severity: task.severity,
        parent_id: task.parent_id,
        project_id: task.project_id
    });
};

const parseBaselineTask = (json) => {
    try {
        return JSON.parse(json);
    } catch {
        return null;
    }
};

/** Prisma P2021, MySQL ER_NO_SUCH_TABLE (1146), or unknown table message for rd_task_activity_buffer. */
const isActivityBufferTableMissingError = (err) => {
    if (!err) return false;
    if (err.code === 'P2021') return true;
    if (String(err.code) === '1146') return true;
    const m = String(err.message || '');
    if (!m.includes('rd_task_activity_buffer')) return false;
    return m.includes("doesn't exist") || m.includes("Doesn't exist") || m.includes('Unknown table');
};

async function flushOneActivityBuffer(bufferRow, tenantId) {
    const tid = requireTenantId(tenantId);
    const baseline = parseBaselineTask(bufferRow.baseline_json);
    if (!baseline) {
        await prisma.rd_task_activity_buffer.delete({ where: { id: bufferRow.id } });
        return;
    }
    const current = await prisma.rd_tasks.findUnique({ where: { id: bufferRow.task_id, tenant_id: tid } });
    if (!current) {
        await prisma.rd_task_activity_buffer.delete({ where: { id: bufferRow.id } });
        return;
    }
    const lookupContext = await buildTaskUpdateLookupContext(baseline, current, tid);
    const activityContent = buildTaskUpdateActivityContent(baseline, current, lookupContext);
    if (!activityContent) {
        await prisma.rd_task_activity_buffer.delete({ where: { id: bufferRow.id } });
        return;
    }

    const actor = await prisma.users.findUnique({
        where: { id: bufferRow.user_id, tenant_id: tid },
        select: { name: true }
    });
    const actorName = actor?.name || 'System';

    await prisma.rd_task_followups.create({
        data: {
            task_id: bufferRow.task_id,
            user_id: bufferRow.user_id,
            content: activityContent,
            created_at: new Date(),
            updated_at: new Date()
        }
    });
    await prisma.rd_task_activity_buffer.delete({ where: { id: bufferRow.id } });
    await notifyTaskUpdates(current, actorName, { type: 'updated' });
}

export async function flushStaleActivityBuffersForTask(taskId, tenantId = null) {
    try {
        const cutoff = new Date(Date.now() - RD_TASK_ACTIVITY_IDLE_MS);
        const rows = await prisma.rd_task_activity_buffer.findMany({
            where: { task_id: taskId, last_activity_at: { lt: cutoff } }
        });
        for (const row of rows) {
            await flushOneActivityBuffer(row, tenantId);
        }
    } catch (err) {
        if (!isActivityBufferTableMissingError(err)) throw err;
        console.error('[rd_task_activity_buffer] flushStale skipped (table missing — run migrations):', err.message);
    }
}

/** @returns {Promise<boolean>} true if a buffer row existed and was flushed into a follow-up */
async function flushUserActivityBufferForTask(taskId, userId, tenantId = null) {
    if (userId === undefined || userId === null) return false;
    const uid = Number.parseInt(String(userId), 10);
    if (Number.isNaN(uid)) return false;
    try {
        const row = await prisma.rd_task_activity_buffer.findUnique({
            where: { task_id_user_id: { task_id: taskId, user_id: uid } }
        });
        if (row) {
            await flushOneActivityBuffer(row, tenantId);
            return true;
        }
        return false;
    } catch (err) {
        if (!isActivityBufferTableMissingError(err)) throw err;
        console.error('[rd_task_activity_buffer] flushUser skipped (table missing — run migrations):', err.message);
        return false;
    }
}

/**
 * Flush current user's buffered description/expectation into one follow-up immediately (close drawer, reopen, navigate away).
 */
export const flushTaskActivityBufferForUser = async (userId, isFullAccess, taskId, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const task = await prisma.rd_tasks.findUnique({
        where: { id: taskId, tenant_id: tid },
        select: { id: true, project_id: true }
    });
    if (!task) throw new Error('Task not found');
    const hasAccess = await checkTaskAccess(task.id, task.project_id, userId, isFullAccess, tenantId);
    if (!hasAccess) throw new Error('Unauthorized');
    await flushUserActivityBufferForTask(taskId, userId, tenantId);
    return { ok: true };
};

// Helper to fetch user map
const fetchUserMap = async (userIds, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    if (!userIds || userIds.size === 0) return {};
    const ids = Array.from(userIds).filter(id => id !== null && id !== undefined);
    if (ids.length === 0) return {};

    const users = await prisma.users.findMany({
        where: { id: { in: ids }, tenant_id: tid },
        select: { id: true, name: true }
    });

    const map = {};
    (Array.isArray(users) ? users : []).forEach((u) => {
        map[u.id] = u.name;
    });
    return map;
};

const fetchProductLineMap = async (productLineIds, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    if (!productLineIds || productLineIds.size === 0) return {};
    const ids = Array.from(productLineIds).filter(id => id !== null && id !== undefined && id !== '');
    if (ids.length === 0) return {};

    const productLines = await prisma.product_lines.findMany({
        where: { id: { in: ids }, tenant_id: tid },
        select: { id: true, name: true, logo_url: true }
    });

    const map = {};
    productLines.forEach(p => {
        map[p.id] = p;
    });
    return map;
};

const fetchIterationMap = async (iterationIds, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    if (!iterationIds || iterationIds.size === 0) return {};
    const ids = Array.from(iterationIds).filter(id => id !== null && id !== undefined && id !== '');
    if (ids.length === 0) return {};

    const iterations = await prisma.product_iterations.findMany({
        where: { id: { in: ids }, tenant_id: tid },
        select: { id: true, name: true }
    });

    const map = {};
    iterations.forEach(i => {
        map[i.id] = i;
    });
    return map;
};

// Helper to map project to frontend format
const mapProject = (p, unfinishedTaskCounts = {}) => {
    let members = [];
    try {
        members = p.members ? (typeof p.members === 'string' ? JSON.parse(p.members) : p.members) : [];
    } catch (e) {
        console.error('Error parsing project members:', e);
    }

    let customerIds = [];
    try {
        customerIds = p.customer_ids ? (typeof p.customer_ids === 'string' ? JSON.parse(p.customer_ids) : p.customer_ids) : [];
    } catch (e) {
        console.error('Error parsing project customerIds:', e);
    }

    let tags = [];
    try {
        tags = p.tags ? (typeof p.tags === 'string' ? JSON.parse(p.tags) : p.tags) : [];
    } catch (e) {
        console.error('Error parsing project tags:', e);
    }

    return {
        ...p,
        members,
        customerIds,
        tags,
        // Map DB columns to frontend camelCase
        teamLeadId: p.team_lead_id,
        teamLeadName: p.users_rd_projects_team_lead_idTousers?.name,
        createdBy: p.created_by,
        createdByName: p.users_rd_projects_created_byTousers?.name,
        startDate: p.start_date,
        targetDate: p.target_date,
        actualCost: p.actual_cost,
        updatedAt: p.updated_at,
        createdAt: p.created_at,
        productLineId: p.product_line_id,
        productLineName: p.product_line?.name,
        productLineLogoUrl: p.product_line?.logo_url,
        unfinishedTaskCount: unfinishedTaskCounts[p.id] || 0
    };
};

const mapWeeklyReport = (row) => ({
    id: row.id,
    projectId: row.project_id,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    content: row.content || '',
    rows: Array.isArray(row.rows_json) ? row.rows_json : [],
    stats: row.stats_json || {},
    generatedBy: row.generated_by ? String(row.generated_by) : '',
    generatedByName: row.users?.name || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

const normalizeTaskAgentAssigneeInput = (data = {}) => {
    const has = (key) => Object.prototype.hasOwnProperty.call(data || {}, key);
    const assigneeTypeRaw = String(data?.assigneeType || '').trim().toLowerCase();
    const agentTypeRaw = String(data?.assigneeAgentType || '').trim().toLowerCase();
    const agentNameRaw = String(data?.assigneeAgentName || '').trim();
    const hasAgentSignal = has('assigneeType') || has('assigneeAgentType') || has('assigneeAgentName');
    const wantsAgent = hasAgentSignal && (assigneeTypeRaw === 'agent' || Boolean(agentTypeRaw) || Boolean(agentNameRaw));
    return {
        hasAgentSignal,
        wantsAgent,
        agentType: agentTypeRaw || '',
        agentName: agentNameRaw || ''
    };
};

// Helper to map task to frontend format
const mapTask = (t, customerMap = {}, userMap = {}, mapOpts = {}) => {
    const compactList = Boolean(mapOpts.compactList);
    let customerNames = [];
    let customerShortNames = [];
    let customerIds = [];

    if (t.customer_ids) {
        try {
            customerIds = Array.isArray(t.customer_ids) ? t.customer_ids : JSON.parse(t.customer_ids);
            if (Array.isArray(customerIds)) {
                // Ensure IDs are strings to match frontend type definition
                customerIds = customerIds.map(id => String(id));
                customerNames = customerIds.map(id => customerMap[id]?.company_name).filter(Boolean);
                customerShortNames = customerIds.map(id => customerMap[id]?.short_name || customerMap[id]?.company_name).filter(Boolean);
            }
        } catch (e) {
            console.error('Error parsing customer_ids:', e);
        }
    }

    // Parse ticket fields
    let ticketIds = [];
    let ticketTitles = [];
    if (t.ticket_ids) {
        try {
            ticketIds = Array.isArray(t.ticket_ids) ? t.ticket_ids : JSON.parse(t.ticket_ids);
        } catch (e) {
            console.error('Error parsing ticket_ids:', e);
        }
    }
    if (t.ticket_titles) {
        try {
            ticketTitles = Array.isArray(t.ticket_titles) ? t.ticket_titles : JSON.parse(t.ticket_titles);
        } catch (e) {
            console.error('Error parsing ticket_titles:', e);
        }
    }
    const followerIds = normalizeFollowerIds(t.follower_ids).map((id) => String(id));
    const followerNames = followerIds
        .map((id) => userMap[Number.parseInt(id, 10)] || userMap[id])
        .filter(Boolean);

    const latestFollowUpObj = t.rd_task_followups?.[0];
    const isClosedTask = isStatusTerminal(t.status);
    let slaCountdownDays = null;
    if (t.due_date && !isClosedTask) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const due = new Date(t.due_date);
        due.setHours(0, 0, 0, 0);
        slaCountdownDays = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    }
    const isAtRisk = typeof slaCountdownDays === 'number' && slaCountdownDays >= 0 && slaCountdownDays <= 3;
    const blockedDays = t.blocked_by_task_id
        ? Math.max(0, Math.ceil((Date.now() - new Date(t.updated_at || t.created_at || Date.now()).getTime()) / (1000 * 60 * 60 * 24)))
        : 0;
    const linkWarnings = [];
    if (!t.prd_link) linkWarnings.push('missing_prd_link');
    if (!ticketIds || ticketIds.length === 0) linkWarnings.push('missing_ticket_link');

    const productLine = t.product_lines || t.productLine;
    const iteration = t.iteration;
    const agentAssignee = t.rd_task_agent_assignee || null;
    const hasAgentAssignee = Boolean(String(agentAssignee?.agent_type || '').trim());
    const assignedToNameFromUser = t.users_rd_tasks_assigned_toTousers?.name || t.users?.name;

    return {
        ...t,
        taskNo: t.task_no ?? undefined,
        status: denormalizeStatus(t.status),
        projectId: t.project_id,
        expectation: t.expectation,
        assignedTo: hasAgentAssignee ? undefined : t.assigned_to,
        assignedToName: hasAgentAssignee
            ? (String(agentAssignee?.agent_name || '').trim() || assignedToNameFromUser)
            : assignedToNameFromUser,
        assigneeType: hasAgentAssignee ? 'agent' : (t.assigned_to ? 'member' : undefined),
        assigneeAgentType: hasAgentAssignee ? String(agentAssignee?.agent_type || '').trim() || undefined : undefined,
        assigneeAgentName: hasAgentAssignee ? String(agentAssignee?.agent_name || '').trim() || undefined : undefined,
        followerIds,
        followerNames,
        createdBy: t.created_by,
        createdByName: t.users_rd_tasks_created_byTousers?.name || userMap[t.created_by],
        dueDate: t.due_date,
        completedAt: t.completed_at,
        createdAt: t.created_at,
        updatedAt: t.updated_at,
        customerIds: customerIds,
        customerNames: customerNames,
        customerShortNames: customerShortNames,
        ticketIds: ticketIds,
        ticketTitles: ticketTitles,
        category: t.category,
        productModule: t.product_module,
        prdLink: t.prd_link,
        productLineId: t.product_line_id,
        productRequirementId: t.product_requirement_id,
        productLineName: productLine?.name,
        productLineLogoUrl: productLine?.logo_url,
        productPage: t.product_page,
        iterationId: t.iteration_id,
        iterationName: iteration?.name || undefined,
        envServerAddress: t.env_server_address || '',
        envBackendBranch: t.env_backend_branch || '',
        envFrontendBranch: t.env_frontend_branch || '',
        envExtensionBaseBranch: t.env_extension_base_branch || '',
        envExtensionBizBranch: t.env_extension_biz_branch || '',
        envBrowserVersionMac: t.env_browser_version_mac || '',
        envBrowserVersionWindows: t.env_browser_version_windows || '',
        envExtensionBaseVersion: t.env_extension_base_version || '',
        envExtensionBizVersion: t.env_extension_biz_version || '',
        envUserAccount: t.env_user_account || '',
        envUserPassword: compactList ? '' : decrypt(t.env_user_password || ''),
        qaModuleId: t.qa_module_id || undefined,
        qaModuleName: t.qa_module?.name || undefined,
        qaModulePath: (() => {
            if (!t.qa_module) return undefined;
            const parts = [];
            let node = t.qa_module;
            while (node) {
                parts.unshift(node.name);
                node = node.parent;
            }
            return parts.join(' / ');
        })(),
        qaResourceMenuRef: t.qa_resource_menu_ref || null,
        severity: t.severity || null,
        blockedByTaskId: t.blocked_by_task_id || undefined,
        blockedByTaskTitle: t.blocked_by_task?.title || undefined,
        blockerReason: t.blocker_reason || undefined,
        blockedDays,
        cursorBranch: t.cursor_branch || undefined,
        aiWorkflowProgress: t.ai_workflow_progress || undefined,
        parentId: t.parent_id || undefined,
        parentTaskTitle: t.parent_task?.title || undefined,
        hasChildren: t._count?.child_tasks > 0 || undefined,
        slaCountdownDays,
        isAtRisk,
        linkWarnings,
        attachments: (() => {
            try {
                return t.attachments ? (typeof t.attachments === 'string' ? JSON.parse(t.attachments) : t.attachments) : [];
            } catch (e) {
                console.error('Error parsing task attachments:', e);
                return [];
            }
        })(),
        followUpCount: t._count?.rd_task_followups || 0,
        latestFollowUp: latestFollowUpObj ? {
            content: latestFollowUpObj.content,
            userName: latestFollowUpObj.users?.name,
            createdAt: latestFollowUpObj.created_at
        } : undefined
    };
};

const validateNoCircularParent = async (taskId, newParentId, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const visited = new Set([taskId]);
    let currentId = newParentId;
    while (currentId) {
        if (visited.has(currentId)) {
            throw new Error('Circular parent reference detected');
        }
        visited.add(currentId);
        const row = await prisma.rd_tasks.findUnique({
            where: { id: currentId, tenant_id: tid },
            select: { parent_id: true }
        });
        currentId = row?.parent_id || null;
    }
};

const validateSameProjectParent = async (projectId, parentId, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const parentTask = await prisma.rd_tasks.findUnique({
        where: { id: parentId, tenant_id: tid },
        select: { project_id: true }
    });
    if (!parentTask) throw new Error('Parent task not found');
    const childPid = projectId || null;
    const parentPid = parentTask.project_id || null;
    if (childPid !== parentPid) {
        throw new Error('Parent task must belong to the same project');
    }
};

// Helper to check project access (exported for AI Skills / other callers)
/** Verify a task belongs to the given tenant (works regardless of project_id). */
async function taskBelongsToTenant(taskId, tenantId) {
    if (!taskId) return false;
    const tid = requireTenantId(tenantId);
    const row = await prisma.rd_tasks.findFirst({
        where: { id: taskId, tenant_id: tid },
        select: { id: true }
    });
    return Boolean(row);
}

/**
 * Check task-level access: if task has a project, delegate to project access;
 * otherwise verify the task belongs to the current tenant.
 */
async function checkTaskAccess(taskId, projectId, userId, isFullAccess, tenantId) {
    if (projectId) return checkProjectAccess(projectId, userId, isFullAccess, tenantId);
    return taskBelongsToTenant(taskId, tenantId);
}

export async function checkProjectAccess(projectId, userId, isFullAccess, tenantId = null) {
    if (!(await rdProjectExistsForTenant(projectId, tenantId))) return false;
    if (isFullAccess) return true;

    const project = await prisma.rd_projects.findUnique({
        where: { id: projectId },
        select: { created_by: true, team_lead_id: true, members: true }
    });

    if (!project) return false;

    const uid = parseInt(userId);
    if (project.created_by === uid) return true;
    if (project.team_lead_id === uid) return true;

    let members = [];
    if (project.members) {
        try {
            members = Array.isArray(project.members) ? project.members : JSON.parse(project.members);
        } catch { }
    }

    return Array.isArray(members) && members.some(m => parseInt(m) === uid);
}

const getAccessibleProjectIds = async (userId, isFullAccess, tenantId = null) => {
    let ids;
    if (isFullAccess) {
        const projects = await prisma.rd_projects.findMany({
            select: { id: true }
        });
        ids = projects.map((p) => p.id);
    } else {
        const projects = await prisma.rd_projects.findMany({
            select: { id: true, created_by: true, team_lead_id: true, members: true }
        });

        const uid = parseInt(userId);
        ids = projects
            .filter((p) => {
                if (p.created_by === uid) return true;
                if (p.team_lead_id === uid) return true;
                let members = [];
                if (p.members) {
                    try {
                        members = Array.isArray(p.members) ? p.members : JSON.parse(p.members);
                    } catch { }
                }
                return Array.isArray(members) && members.some((m) => parseInt(m) === uid);
            })
            .map((p) => p.id);
    }

    if (!tenantId) return ids;
    const tenantSet = await rdProjectIdSetForTenant(tenantId);
    if (!tenantSet || tenantSet.size === 0) return [];
    return ids.filter((id) => tenantSet.has(String(id)));
};

// Helper to update tickets' linked_task_ids when R&D tasks are created/updated
const updateTicketLinkedTasks = async (ticketIds, taskId, operation, tenantId = null) => {
    if (!ticketIds || ticketIds.length === 0) return;
    const tid = requireTenantId(tenantId);

    for (const ticketId of ticketIds) {
        try {
            const ticket = await prisma.tickets.findUnique({
                where: { id: parseInt(ticketId), tenant_id: tid },
                select: { linked_task_ids: true }
            });

            if (!ticket) continue;

            let linkedTaskIds = [];
            if (ticket.linked_task_ids) {
                linkedTaskIds = Array.isArray(ticket.linked_task_ids)
                    ? ticket.linked_task_ids
                    : JSON.parse(ticket.linked_task_ids);
            }

            if (operation === 'add') {
                // Add task ID if not already present
                if (!linkedTaskIds.includes(taskId)) {
                    linkedTaskIds.push(taskId);
                }
            } else if (operation === 'remove') {
                // Remove task ID
                linkedTaskIds = linkedTaskIds.filter(id => id !== taskId);
            }

            await prisma.tickets.update({
                where: { id: parseInt(ticketId), tenant_id: tid },
                data: { linked_task_ids: linkedTaskIds }
            });
        } catch (error) {
            console.error(`Failed to update ticket ${ticketId} linked_task_ids:`, error);
        }
    }
};

const parseTicketLinkedTaskIdList = (raw) => {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.map((x) => String(x)).filter(Boolean);
    try {
        const p = typeof raw === 'string' ? JSON.parse(raw) : raw;
        return Array.isArray(p) ? p.map((x) => String(x)).filter(Boolean) : [];
    } catch {
        return [];
    }
};

/** One support ticket may link to at most one RD task (aligned with ticket UI). */
const assertTicketsAllowNewRdTaskLinks = async (ticketIds, excludeRdTaskId, tenantId = null) => {
    if (!ticketIds || !Array.isArray(ticketIds) || ticketIds.length === 0) return;
    const ex = excludeRdTaskId != null && String(excludeRdTaskId).trim() !== '' ? String(excludeRdTaskId) : null;
    const tid = requireTenantId(tenantId);
    for (const ticketId of ticketIds) {
        const tidNum = parseInt(String(ticketId), 10);
        if (!Number.isFinite(tidNum)) continue;
        const row = await prisma.tickets.findUnique({
            where: { id: tidNum, tenant_id: tid },
            select: { linked_task_ids: true }
        });
        const linked = parseTicketLinkedTaskIdList(row?.linked_task_ids);
        const blocking = ex ? linked.filter((lid) => lid !== ex) : linked;
        if (blocking.length > 0) {
            const err = new Error('TICKET_ALREADY_HAS_LINKED_RD_TASK');
            err.code = 'TICKET_ALREADY_HAS_LINKED_RD_TASK';
            throw err;
        }
    }
};

// Helper to calculate and update project progress based on task completion
const updateProjectProgress = async (projectId, tenantId = null) => {
    if (!projectId) return;
    const tid = requireTenantId(tenantId);
    try {
        const tasks = await prisma.rd_tasks.findMany({
            where: { project_id: projectId, tenant_id: tid },
            select: { status: true }
        });

        if (tasks.length === 0) {
            // No tasks, set progress to 0
            await prisma.rd_projects.update({
                where: { id: projectId },
                data: { progress: 0 }
            });
            return;
        }

        const closedCount = tasks.filter(t => normalizeStatus(t.status) === 'Closed').length;

        // Calculate progress percentage
        const progress = Math.round((closedCount / tasks.length) * 100);

        // Update project progress
        await prisma.rd_projects.update({
            where: { id: projectId },
            data: { progress }
        });
    } catch (error) {
        console.error(`Failed to update project ${projectId} progress:`, error);
    }
};

// --- Projects ---

export const getProjects = async (userId, isFullAccess, tenantId = null) => {
    const tenantSet = await rdProjectIdSetForTenant(tenantId);
    if (tenantId && (!tenantSet || tenantSet.size === 0)) {
        return [];
    }

    const projects = await prisma.rd_projects.findMany({
        where: tenantSet && tenantSet.size > 0 ? { id: { in: [...tenantSet] } } : undefined,
        include: {
            users_rd_projects_team_lead_idTousers: {
                select: { name: true }
            },
            users_rd_projects_created_byTousers: {
                select: { name: true }
            },
            product_line: {
                select: { id: true, name: true, logo_url: true }
            }
        },
        orderBy: { updated_at: 'desc' }
    });

    const projectIdsForCounts = projects.map((p) => p.id);
    // Count unfinished tasks per project (exclude tasks without a project)
    const unfinishedCounts = projectIdsForCounts.length === 0
        ? []
        : await prisma.rd_tasks.groupBy({
            by: ['project_id'],
            where: {
                project_id: { in: projectIdsForCounts },
                status: {
                    notIn: [...RD_TASK_TERMINAL_STATUSES, 'Deployed', 'Online', 'Tested']
                }
            },
            _count: true
        });

    const countMap = {};
    unfinishedCounts.forEach(c => {
        countMap[c.project_id] = c._count;
    });

    const results = projects.map(p => mapProject(p, countMap));

    if (isFullAccess) return results;

    const uid = parseInt(userId);
    return results.filter(p => {
        if (p.createdBy === uid) return true;
        if (p.teamLeadId === uid) return true;
        // members is guaranteed to be an array by mapProject
        return p.members.some(m => parseInt(m) === uid);
    });
};

export const getProjectsBasic = async (userId, isFullAccess, idsCsv = '', tenantId = null) => {
    const tid = tenantId ? String(tenantId) : null;
    const accessibleProjectIds = await getAccessibleProjectIds(userId, isFullAccess, tenantId);
    if (accessibleProjectIds.length === 0) return [];

    const requestedIds = String(idsCsv || '')
        .split(',')
        .map((id) => String(id || '').trim())
        .filter(Boolean);
    const requestedSet = new Set(requestedIds);
    const targetIds = requestedSet.size > 0
        ? accessibleProjectIds.filter((id) => requestedSet.has(String(id)))
        : accessibleProjectIds;

    if (targetIds.length === 0) return [];

    const projects = await prisma.rd_projects.findMany({
        where: { id: { in: targetIds }, ...(tid ? { tenant_id: tid } : {}) },
        select: { id: true, name: true },
        orderBy: { updated_at: 'desc' }
    });

    return projects.map((project) => ({
        id: String(project.id),
        name: project.name || ''
    }));
};

export const getMyActiveProjectCount = async (userId, isFullAccess, tenantId = null) => {
    const accessibleProjectIds = await getAccessibleProjectIds(userId, isFullAccess, tenantId);
    if (accessibleProjectIds.length === 0) return 0;
    return prisma.rd_projects.count({
        where: {
            id: { in: accessibleProjectIds },
            status: { in: ['Planning', 'In_Progress'] }
        }
    });
};

export const getProjectsByCustomer = async (userId, isFullAccess, customerId, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const accessibleProjectIds = await getAccessibleProjectIds(userId, isFullAccess, tenantId);
    if (accessibleProjectIds.length === 0) return [];

    const normalizedCustomerId = String(customerId || '').trim();
    const numericCustomerId = Number(normalizedCustomerId);
    const customerJsonValues = [JSON.stringify(normalizedCustomerId)];
    if (Number.isFinite(numericCustomerId)) {
        customerJsonValues.push(JSON.stringify(numericCustomerId));
    }

    const inClause = accessibleProjectIds.map(() => '?').join(', ');
    const customerClause = customerJsonValues.map(() => `JSON_CONTAINS(COALESCE(customer_ids, JSON_ARRAY()), ?)`).join(' OR ');

    const projectIdRows = await prisma.$queryRawUnsafe(
        `SELECT id FROM rd_projects WHERE id IN (${inClause}) AND (${customerClause}) AND tenant_id = ? ORDER BY updated_at DESC`,
        ...accessibleProjectIds,
        ...customerJsonValues,
        tid
    );
    const projectIds = projectIdRows.map((row) => row.id);
    if (projectIds.length === 0) return [];

    const projects = await prisma.rd_projects.findMany({
        where: {
            id: { in: projectIds },
            tenant_id: tid
        },
        include: {
            users_rd_projects_team_lead_idTousers: {
                select: { name: true }
            },
            users_rd_projects_created_byTousers: {
                select: { name: true }
            }
        }
    });

    const unfinishedCounts = await prisma.rd_tasks.groupBy({
        by: ['project_id'],
        where: {
            tenant_id: tid,
            project_id: { in: projectIds },
            status: {
                notIn: [...RD_TASK_TERMINAL_STATUSES, 'Deployed', 'Online', 'Tested']
            }
        },
        _count: true
    });

    const countMap = {};
    unfinishedCounts.forEach(c => {
        countMap[c.project_id] = c._count;
    });

    const orderMap = new Map(projectIds.map((id, index) => [id, index]));
    return projects
        .map(p => mapProject(p, countMap))
        .sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));
};

export const getProjectWeeklyReports = async (userId, isFullAccess, projectId, tenantId = null) => {
    const hasAccess = await checkProjectAccess(projectId, userId, isFullAccess, tenantId);
    if (!hasAccess) throw new Error('Unauthorized');

    const rows = await prisma.rd_project_weekly_reports.findMany({
        where: { project_id: projectId },
        include: {
            users: {
                select: { id: true, name: true }
            }
        },
        orderBy: { created_at: 'desc' }
    });

    return rows.map(mapWeeklyReport);
};

export const createProjectWeeklyReport = async (userId, isFullAccess, userName, ipAddress, projectId, payload = {}, tenantId = null) => {
    const hasAccess = await checkProjectAccess(projectId, userId, isFullAccess, tenantId);
    if (!hasAccess) throw new Error('Unauthorized');

    const id = uuidv4();
    const generatedBy = Number.parseInt(String(userId || ''), 10);
    const row = await prisma.rd_project_weekly_reports.create({
        data: {
            id,
            project_id: projectId,
            period_start: payload.periodStart ? new Date(payload.periodStart) : null,
            period_end: payload.periodEnd ? new Date(payload.periodEnd) : null,
            content: payload.content || '',
            rows_json: Array.isArray(payload.rows) ? payload.rows : [],
            stats_json: payload.stats || {},
            generated_by: Number.isFinite(generatedBy) ? generatedBy : null,
            created_at: new Date(),
            updated_at: new Date()
        },
        include: {
            users: {
                select: { id: true, name: true }
            }
        }
    });

    await logAction(
        userId,
        userName,
        'CREATE',
        'RDProjectWeeklyReport',
        id,
        `Created weekly report for RD project ${projectId}`,
        ipAddress,
        tenantId
    );

    return mapWeeklyReport(row);
};

export const createProject = async (userId, userName, ipAddress, data, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const {
        name, description, status, priority,
        startDate, targetDate, budget,
        teamLeadId, members, customerIds, tags, progress,
        productLineId
    } = data;

    const id = uuidv4();
    const safeTeamLeadId = (teamLeadId && teamLeadId !== '') ? parseInt(teamLeadId) : null;
    const safeBudget = (budget && budget !== '') ? budget : null;
    const safeProgress = (progress !== undefined && progress !== '') ? parseInt(progress) : 0;

    const project = await prisma.rd_projects.create({
        data: {
            id,
            name,
            description,
            status: normalizeStatus(status),
            priority,
            start_date: toDate(startDate),
            target_date: toDate(targetDate),
            budget: safeBudget,
            team_lead_id: safeTeamLeadId,
            members: JSON.stringify(members || []),
            customer_ids: JSON.stringify(customerIds || []),
            tags: JSON.stringify(tags || []),
            progress: safeProgress,
            product_line_id: productLineId || null,
            created_by: parseInt(userId) || null,
            updated_at: new Date(),
            created_at: new Date()
        },
        include: {
            users_rd_projects_team_lead_idTousers: { select: { name: true } },
            users_rd_projects_created_byTousers: { select: { name: true } },
            product_line: { select: { id: true, name: true, logo_url: true } }
        }
    });

    await logAction(userId, userName, 'CREATE', 'RDProject', id, `Created RD Project: "${name}"`, ipAddress, tid);

    await setRdProjectTenantColumn(id, tid);

    return mapProject(project);
};

export const updateProject = async (userId, userName, isFullAccess, ipAddress, id, data, tenantId = null) => {
    const hasAccess = await checkProjectAccess(id, userId, isFullAccess, tenantId);
    if (!hasAccess) throw new Error('Unauthorized');

    const {
        name, description, status, priority,
        startDate, targetDate, budget, actualCost,
        teamLeadId, members, customerIds, tags, progress,
        productLineId
    } = data;

    const safeTeamLeadId = (teamLeadId && teamLeadId !== '') ? parseInt(teamLeadId) : null;
    const safeBudget = (budget && budget !== '') ? budget : null;
    const safeActualCost = (actualCost && actualCost !== '') ? actualCost : 0;
    const safeProgress = (progress !== undefined && progress !== '') ? parseInt(progress) : 0;

    const updateData = {
        name,
        description,
        status: normalizeStatus(status),
        priority,
        start_date: toDate(startDate),
        target_date: toDate(targetDate),
        budget: safeBudget,
        actual_cost: safeActualCost,
        team_lead_id: safeTeamLeadId,
        members: JSON.stringify(members || []),
        customer_ids: JSON.stringify(customerIds || []),
        tags: JSON.stringify(tags || []),
        progress: safeProgress,
        updated_at: new Date()
    };
    if (productLineId !== undefined) {
        updateData.product_line_id = productLineId || null;
    }

    const project = await prisma.rd_projects.update({
        where: { id },
        data: updateData,
        include: {
            users_rd_projects_team_lead_idTousers: { select: { name: true } },
            users_rd_projects_created_byTousers: { select: { name: true } },
            product_line: { select: { id: true, name: true, logo_url: true } }
        }
    });

    await logAction(userId, userName, 'UPDATE', 'RDProject', id, `Updated RD Project: "${name}". Status: ${status}`, ipAddress, tenantId);

    return mapProject(project);
};

export const deleteProject = async (userId, userName, isFullAccess, ipAddress, id, tenantId = null) => {
    const tid = tenantId ? String(tenantId) : null;
    const hasAccess = await checkProjectAccess(id, userId, isFullAccess, tenantId);
    if (!hasAccess) throw new Error('Unauthorized');

    const project = await prisma.rd_projects.findUnique({
        where: { id, ...(tid ? { tenant_id: tid } : {}) },
        select: { name: true }
    });

    const details = project ? `Deleted RD Project: "${project.name}"` : 'Deleted RD Project';

    // Delete related tasks first (Prisma handles cascade if configured, but explicit is safer/clearer given the old code did it)
    // However, schema says onDelete: Cascade for rd_tasks -> rd_projects. So we can just delete the project.
    // But old code did: DELETE FROM rd_tasks WHERE project_id = ?
    // Let's rely on Prisma/DB cascade if it works, or do it explicitly to be sure.
    // The schema says `onDelete: Cascade` for `rd_tasks.project_id`.
    // So deleting project should delete tasks.

    await prisma.rd_projects.delete({
        where: { id }
    });

    await logAction(userId, userName, 'DELETE', 'RDProject', id, details, ipAddress, tid);

    return { success: true };
};

// --- Tasks ---

export const getTasks = async (userId, isFullAccess, projectId, search = null, page = 1, limit = 50, filters = {}, options = {}, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const _bypassMembershipScope = Boolean(options?.bypassMembershipScope);
    const compactList = Boolean(options?.compactList);
    const where = tid ? { tenant_id: tid } : {};

    if (projectId) {
        const hasAccess = await checkProjectAccess(projectId, userId, isFullAccess, tenantId);
        if (!hasAccess) throw new Error('Unauthorized');
        where.project_id = projectId;
    }

    if (search) {
        if (!where.AND) where.AND = [];
        const searchConditions = [
            { title: { contains: search } },
            { description: { contains: search } },
            { expectation: { contains: search } },
            {
                rd_task_followups: {
                    some: {
                        content: { contains: search }
                    }
                }
            }
        ];
        const bugIdMatch = search.match(/^BUG-?(\d+)$/i);
        if (bugIdMatch) {
            searchConditions.push({ task_no: parseInt(bugIdMatch[1], 10) });
        } else {
            const numSearch = parseInt(search, 10);
            if (!isNaN(numSearch) && String(numSearch) === search.trim()) {
                searchConditions.push({ task_no: numSearch });
            }
        }
        where.AND.push({ OR: searchConditions });
    }

    if (filters.status && filters.status !== 'all') {
        const parts = parseStatusFilterList(filters.status);
        const statuses = expandStatusFilterValues(parts);
        if (statuses.length > 0) {
            where.status = statuses.length === 1 ? statuses[0] : { in: statuses };
        }
    }

    if (filters.excludeIncompleteTerminal && where.status === undefined) {
        const statusExplicit = parseStatusFilterList(filters.status).length > 0;
        if (!statusExplicit) {
            where.status = { notIn: [...RD_TASK_TERMINAL_STATUSES, 'Deployed', 'Online', 'Tested'] };
        }
    }

    if (filters.priority && filters.priority !== 'all') {
        if (Array.isArray(filters.priority)) {
            const priorities = filters.priority.filter(p => p !== 'all');
            if (priorities.length > 0) {
                where.priority = { in: priorities };
            }
        } else {
            where.priority = filters.priority;
        }
    }

    if (filters.category && filters.category !== 'all') {
        const cat = String(filters.category).trim();
        if (cat.toLowerCase() === 'task') {
            where.category = { in: ['Dev Task', 'Test Task', 'Product Task'] };
        } else {
            where.category = cat;
        }
    }

    if (filters.assignee && filters.assignee !== 'all') {
        if (Array.isArray(filters.assignee)) {
            const assignees = filters.assignee
                .filter(a => a !== 'all')
                .map(a => parseInt(a))
                .filter(a => !isNaN(a));
            if (assignees.length > 0) {
                where.assigned_to = { in: assignees };
            }
        } else if (filters.assignee === 'unassigned') {
            where.assigned_to = null;
        } else {
            const assigneeId = parseInt(filters.assignee);
            if (!isNaN(assigneeId)) {
                where.assigned_to = assigneeId;
            }
        }
    }

    if (filters.iterationId !== undefined && filters.iterationId !== null) {
        const iterArr = Array.isArray(filters.iterationId) ? filters.iterationId : [filters.iterationId];
        const hasNone = iterArr.some(id => id === 'none' || id === '');
        const ids = iterArr.filter(id => id && id !== 'all' && id !== 'none');
        if (hasNone && ids.length > 0) {
            where.OR = [{ iteration_id: null }, { iteration_id: { in: ids } }];
        } else if (hasNone) {
            where.iteration_id = null;
        } else if (ids.length > 0) {
            where.iteration_id = { in: ids };
        }
    }

    if (filters.productLineIds && Array.isArray(filters.productLineIds) && filters.productLineIds.length > 0) {
        const ids = filters.productLineIds.map((id) => String(id).trim()).filter(Boolean);
        if (ids.length > 0) {
            where.product_line_id = { in: ids };
        }
    }

    if (filters.createdBy && Array.isArray(filters.createdBy) && filters.createdBy.length > 0) {
        const ids = filters.createdBy.map((id) => parseInt(id)).filter((n) => !isNaN(n));
        if (ids.length > 0) {
            where.created_by = { in: ids };
        }
    }

    if (filters.customerIds && Array.isArray(filters.customerIds) && filters.customerIds.length > 0) {
        const cids = [...new Set(filters.customerIds.map((id) => String(id).trim()).filter(Boolean))];
        if (cids.length > 0) {
            if (!where.AND) where.AND = [];
            const orParts = [];
            for (const cid of cids) {
                const n = Number(cid);
                if (!Number.isNaN(n) && String(n) === cid) {
                    orParts.push({ customer_ids: { array_contains: n } });
                }
                orParts.push({ customer_ids: { array_contains: cid } });
            }
            where.AND.push({ OR: orParts });
        }
    }

    if (filters.qaModuleId) {
        if (Array.isArray(filters.qaModuleId)) {
            const ids = filters.qaModuleId.filter(Boolean);
            if (ids.length > 0) where.qa_module_id = { in: ids };
        } else {
            where.qa_module_id = String(filters.qaModuleId).trim();
        }
    }

    if (filters.severity) {
        if (Array.isArray(filters.severity)) {
            const vals = filters.severity.filter(Boolean);
            if (vals.length > 0) where.severity = { in: vals };
        } else {
            where.severity = String(filters.severity).trim();
        }
    }

    if (filters.productModule) {
        if (Array.isArray(filters.productModule)) {
            const vals = filters.productModule.filter(Boolean);
            if (vals.length > 0) where.product_module = { in: vals };
        } else {
            where.product_module = String(filters.productModule).trim();
        }
    }

    if (filters.createdAtStart || filters.createdAtEnd) {
        const dateFilter = {};
        if (filters.createdAtStart) {
            dateFilter.gte = new Date(`${filters.createdAtStart}T00:00:00.000Z`);
        }
        if (filters.createdAtEnd) {
            dateFilter.lte = new Date(`${filters.createdAtEnd}T23:59:59.999Z`);
        }
        where.created_at = dateFilter;
    }

    const skip = (page - 1) * limit;
    const sortBy = String(filters.sortBy || 'createdAt').trim();
    const sortOrder = (filters.sortOrder === 'asc' || filters.sortOrder === 'desc') ? filters.sortOrder : 'desc';
    const legacySort = String(filters.sort || '').toLowerCase();
    const taskOrderBy = (() => {
        if (legacySort === 'asc' || legacySort === 'desc') {
            return [{ priority: legacySort }, { created_at: 'desc' }];
        }
        const fieldMap = {
            createdAt: 'created_at',
            updatedAt: 'updated_at',
            priority: 'priority',
            status: 'status',
            category: 'category',
            productLineName: 'product_line_id',
            iterationName: 'iteration_id',
            createdByName: 'created_by',
            assigneeName: 'assigned_to',
            customerName: 'customer_ids'
        };
        const prismaField = fieldMap[sortBy] || 'created_at';
        return [{ [prismaField]: sortOrder }, { created_at: 'desc' }];
    })();

    const taskListInclude = compactList
        ? {
            users_rd_tasks_assigned_toTousers: {
                select: { name: true }
            },
            rd_task_agent_assignee: {
                select: { agent_type: true, agent_name: true }
            },
            qa_module: {
                select: { id: true, name: true }
            },
            _count: {
                select: { rd_task_followups: true, child_tasks: true }
            }
        }
        : {
            users_rd_tasks_assigned_toTousers: {
                select: { name: true }
            },
            rd_task_agent_assignee: {
                select: { agent_type: true, agent_name: true }
            },
            blocked_by_task: {
                select: { id: true, title: true, status: true }
            },
            parent_task: {
                select: { id: true, title: true }
            },
            qa_module: {
                select: {
                    id: true, name: true,
                    parent: { select: { id: true, name: true,
                        parent: { select: { id: true, name: true,
                            parent: { select: { id: true, name: true,
                                parent: { select: { id: true, name: true } }
                            } }
                        } }
                    } }
                }
            },
            rd_task_followups: {
                orderBy: { created_at: 'desc' },
                take: 1,
                include: {
                    users: { select: { name: true } }
                }
            },
            _count: {
                select: { rd_task_followups: true, child_tasks: true }
            }
        };

    const [tasks, total] = await Promise.all([
        prisma.rd_tasks.findMany({
            where: { ...where, tenant_id: tid },
            include: taskListInclude,
            take: Number(limit),
            skip: Number(skip),
            orderBy: taskOrderBy
        }),
        prisma.rd_tasks.count({ where: { ...where, tenant_id: tid } })
    ]);

    // Collect all customer IDs to fetch names
    const allCustomerIds = new Set();
    const createdByIds = new Set();
    const productLineIds = new Set();
    const iterationIds = new Set();

    tasks.forEach(t => {
        if (t.created_by) createdByIds.add(t.created_by);
        normalizeFollowerIds(t.follower_ids).forEach((id) => createdByIds.add(id));
        if (t.product_line_id) productLineIds.add(t.product_line_id);
        if (t.iteration_id) iterationIds.add(t.iteration_id);
        if (t.customer_ids) {
            try {
                const ids = Array.isArray(t.customer_ids) ? t.customer_ids : JSON.parse(t.customer_ids);
                if (Array.isArray(ids)) {
                    ids.forEach(id => allCustomerIds.add(id));
                }
            } catch {
                // ignore parse error
            }
        }
    });

    const userMap = await fetchUserMap(createdByIds, tid);
    const productLineMap = await fetchProductLineMap(productLineIds, tid);
    const iterationMap = await fetchIterationMap(iterationIds, tid);

    const customerMap = {};
    if (allCustomerIds.size > 0) {
        const customers = await prisma.customers.findMany({
            where: {
                id: { in: Array.from(allCustomerIds).map(id => parseInt(id)).filter(id => !isNaN(id)) },
                tenant_id: tid
            },
            select: { id: true, company_name: true, short_name: true }
        });
        customers.forEach(c => {
            customerMap[c.id] = c;
        });
    }

    return {
        data: tasks.map(t => mapTask({ ...t, productLine: productLineMap[t.product_line_id], iteration: iterationMap[t.iteration_id] }, customerMap, userMap, { compactList })),
        pagination: {
            page: Number(page),
            limit: Number(limit),
            total,
            totalPages: Math.ceil(total / limit)
        }
    };
};

// Get all tasks across all accessible projects (for general view/search)
export const getAllTasks = async (userId, isFullAccess, tenantId = null) => {
    const tid = requireTenantId(tenantId);

    const tasks = await prisma.rd_tasks.findMany({
        where: tenantMatch(tid),
        include: {
            users_rd_tasks_assigned_toTousers: {
                select: { name: true }
            },
            rd_task_agent_assignee: {
                select: { agent_type: true, agent_name: true }
            },
            blocked_by_task: {
                select: { id: true, title: true, status: true }
            },
            rd_task_followups: {
                orderBy: { created_at: 'desc' },
                take: 1,
                include: {
                    users: { select: { name: true } }
                }
            },
            _count: {
                select: { rd_task_followups: true }
            }
        },
        orderBy: { created_at: 'desc' }
    });

    // Collect all customer IDs to fetch names
    const allCustomerIds = new Set();
    const createdByIds = new Set();
    const productLineIds = new Set();
    const iterationIds = new Set();

    tasks.forEach(t => {
        if (t.created_by) createdByIds.add(t.created_by);
        normalizeFollowerIds(t.follower_ids).forEach((id) => createdByIds.add(id));
        if (t.product_line_id) productLineIds.add(t.product_line_id);
        if (t.iteration_id) iterationIds.add(t.iteration_id);
        if (t.customer_ids) {
            try {
                const ids = Array.isArray(t.customer_ids) ? t.customer_ids : JSON.parse(t.customer_ids);
                if (Array.isArray(ids)) {
                    ids.forEach(id => allCustomerIds.add(id));
                }
            } catch {
                // ignore parse error
            }
        }
    });

    const userMap = await fetchUserMap(createdByIds, tid);
    const productLineMap = await fetchProductLineMap(productLineIds, tid);
    const iterationMap = await fetchIterationMap(iterationIds, tid);

    const customerMap = {};
    if (allCustomerIds.size > 0) {
        const customers = await prisma.customers.findMany({
            where: {
                id: { in: Array.from(allCustomerIds).map(id => parseInt(id)).filter(id => !isNaN(id)) },
                tenant_id: tid
            },
            select: { id: true, company_name: true, short_name: true }
        });
        customers.forEach(c => {
            customerMap[c.id] = c;
        });
    }

    return tasks.map(t => mapTask({ ...t, productLine: productLineMap[t.product_line_id], iteration: iterationMap[t.iteration_id] }, customerMap, userMap));
};

export const getAllTasksForSalesProjectDetail = async (userId, isFullAccess, { customerId, iterationIds, tenantId } = {}) => {
    let tasks = [];

    if (customerId) {
        const result = await getTasksByCustomer(userId, isFullAccess, customerId, 1, 1000, tenantId);
        tasks = Array.isArray(result?.data) ? result.data : [];
    } else {
        tasks = await getAllTasks(userId, isFullAccess, tenantId);
    }

    const iterationIdSet = new Set(
        (Array.isArray(iterationIds) ? iterationIds : String(iterationIds || '').split(','))
            .map((id) => String(id || '').trim())
            .filter(Boolean)
    );
    const filteredTasks = iterationIdSet.size > 0
        ? tasks.filter((task) => task?.iterationId && iterationIdSet.has(String(task.iterationId)))
        : tasks;

    // Return full mapTask-shaped objects so clients get customerNames, productLineName, etc.
    return filteredTasks;
};

export const getUrgentTaskCountByCustomer = async (userId, isFullAccess, customerId, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const cid = String(customerId || '').trim();
    if (!cid) return 0;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const customerMatch = [{ customer_ids: { array_contains: cid } }];
    const numCid = Number(cid);
    if (Number.isFinite(numCid)) customerMatch.push({ customer_ids: { array_contains: numCid } });

    return prisma.rd_tasks.count({
        where: {
            AND: [
                tenantMatch(tid),
                { OR: customerMatch },
                { status: { notIn: [...RD_TASK_TERMINAL_STATUSES, 'Deployed', 'Online', 'Tested'] } },
                { OR: [
                    { priority: 'Critical' },
                    { due_date: { lt: today } }
                ]}
            ]
        }
    });
};

export const getTasksByCustomer = async (userId, isFullAccess, customerId, page = 1, limit = 50, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const pageNum = Number(page) > 0 ? Number(page) : 1;
    const limitNum = Number(limit) > 0 ? Number(limit) : 50;
    const skip = (pageNum - 1) * limitNum;
    const normalizedCustomerId = String(customerId || '').trim();
    const numericCustomerId = Number(normalizedCustomerId);
    const customerJsonValues = [JSON.stringify(normalizedCustomerId)];
    if (Number.isFinite(numericCustomerId)) {
        customerJsonValues.push(JSON.stringify(numericCustomerId));
    }

    const customerClause = customerJsonValues.map(() => `JSON_CONTAINS(COALESCE(customer_ids, JSON_ARRAY()), ?)`).join(' OR ');
    const whereClause = `t.tenant_id = ? AND (${customerClause})`;

    const countRows = await prisma.$queryRawUnsafe(
        `SELECT COUNT(*) AS total FROM rd_tasks t WHERE ${whereClause}`,
        tid,
        ...customerJsonValues
    );
    const total = Number(countRows?.[0]?.total || 0);
    if (total === 0) {
        return {
            data: [],
            pagination: {
                page: pageNum,
                limit: limitNum,
                total: 0,
                totalPages: 1
            }
        };
    }

    const taskIdRows = await prisma.$queryRawUnsafe(
        `SELECT t.id FROM rd_tasks t WHERE ${whereClause} ORDER BY t.created_at DESC LIMIT ? OFFSET ?`,
        tid,
        ...customerJsonValues,
        limitNum,
        skip
    );
    const pageTaskIds = taskIdRows.map((row) => row.id);
    if (pageTaskIds.length === 0) {
        return {
            data: [],
            pagination: {
                page: pageNum,
                limit: limitNum,
                total,
                totalPages: Math.ceil(total / limitNum) || 1
            }
        };
    }

    const tasks = await prisma.rd_tasks.findMany({
        where: { id: { in: pageTaskIds }, tenant_id: tid },
        include: {
            users_rd_tasks_assigned_toTousers: {
                select: { name: true }
            },
            rd_task_agent_assignee: {
                select: { agent_type: true, agent_name: true }
            },
            blocked_by_task: {
                select: { id: true, title: true, status: true }
            },
            rd_task_followups: {
                orderBy: { created_at: 'desc' },
                take: 1,
                include: {
                    users: { select: { name: true } }
                }
            },
            _count: {
                select: { rd_task_followups: true }
            }
        },
        orderBy: { created_at: 'desc' }
    });

    const allCustomerIds = new Set();
    const createdByIds = new Set();
    const productLineIds = new Set();

    const iterationIds = new Set();
    tasks.forEach((t) => {
        if (t.created_by) createdByIds.add(t.created_by);
        normalizeFollowerIds(t.follower_ids).forEach((id) => createdByIds.add(id));
        if (t.product_line_id) productLineIds.add(t.product_line_id);
        if (t.iteration_id) iterationIds.add(t.iteration_id);
        if (t.customer_ids) {
            try {
                const ids = Array.isArray(t.customer_ids) ? t.customer_ids : JSON.parse(t.customer_ids);
                if (Array.isArray(ids)) {
                    ids.forEach((id) => allCustomerIds.add(id));
                }
            } catch {
                // ignore parse error
            }
        }
    });

    const userMap = await fetchUserMap(createdByIds, tid);
    const productLineMap = await fetchProductLineMap(productLineIds, tid);
    const iterationMap = await fetchIterationMap(iterationIds, tid);

    const customerMap = {};
    if (allCustomerIds.size > 0) {
        const customers = await prisma.customers.findMany({
            where: {
                id: { in: Array.from(allCustomerIds).map(id => parseInt(id)).filter(id => !isNaN(id)) },
                tenant_id: tid
            },
            select: { id: true, company_name: true, short_name: true }
        });
        customers.forEach((c) => {
            customerMap[c.id] = c;
        });
    }

    const data = tasks.map((t) => mapTask({ ...t, productLine: productLineMap[t.product_line_id], iteration: iterationMap[t.iteration_id] }, customerMap, userMap));

    return {
        data,
        pagination: {
            page: pageNum,
            limit: limitNum,
            total,
            totalPages: Math.ceil(total / limitNum) || 1
        }
    };
};

// Get all tasks assigned to the current user across all accessible projects
export const getMyTasks = async (userId, isFullAccess, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const uid = parseInt(userId);

    const tasks = await prisma.rd_tasks.findMany({
        where: {
            AND: [
                tenantMatch(tid),
                { assigned_to: uid },
                { status: { notIn: [...RD_TASK_TERMINAL_STATUSES, 'Deployed', 'Online', 'Tested'] } }
            ]
        },
        include: {
            users_rd_tasks_assigned_toTousers: {
                select: { name: true }
            },
            rd_task_agent_assignee: {
                select: { agent_type: true, agent_name: true }
            },
            blocked_by_task: {
                select: { id: true, title: true, status: true }
            },
            rd_task_followups: {
                orderBy: { created_at: 'desc' },
                take: 1,
                include: {
                    users: { select: { name: true } }
                }
            },
            _count: {
                select: { rd_task_followups: true }
            }
        },
        orderBy: { created_at: 'desc' }
    });

    // Collect all customer IDs to fetch names
    const allCustomerIds = new Set();
    const createdByIds = new Set();
    const productLineIds = new Set();
    const iterationIds = new Set();

    tasks.forEach(t => {
        if (t.created_by) createdByIds.add(t.created_by);
        normalizeFollowerIds(t.follower_ids).forEach((id) => createdByIds.add(id));
        if (t.product_line_id) productLineIds.add(t.product_line_id);
        if (t.iteration_id) iterationIds.add(t.iteration_id);
        if (t.customer_ids) {
            try {
                const ids = Array.isArray(t.customer_ids) ? t.customer_ids : JSON.parse(t.customer_ids);
                if (Array.isArray(ids)) {
                    ids.forEach(id => allCustomerIds.add(id));
                }
            } catch {
                // ignore parse error
            }
        }
    });

    const userMap = await fetchUserMap(createdByIds, tid);
    const productLineMap = await fetchProductLineMap(productLineIds, tid);
    const iterationMap = await fetchIterationMap(iterationIds, tid);

    const customerMap = {};
    if (allCustomerIds.size > 0) {
        const customers = await prisma.customers.findMany({
            where: {
                id: { in: Array.from(allCustomerIds).map(id => parseInt(id)).filter(id => !isNaN(id)) },
                tenant_id: tid
            },
            select: { id: true, company_name: true, short_name: true }
        });
        customers.forEach(c => {
            customerMap[c.id] = c;
        });
    }

    return tasks.map(t => mapTask({ ...t, productLine: productLineMap[t.product_line_id], iteration: iterationMap[t.iteration_id] }, customerMap, userMap));
};

export const getMyTaskProjectStats = async (userId, isFullAccess, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const uid = parseInt(userId);
    if (Number.isNaN(uid)) {
        return { total: 0, projects: [] };
    }

    const terminalList = [...RD_TASK_TERMINAL_STATUSES, 'Deployed', 'Online', 'Tested'];

    const where = {
        AND: [
            tenantMatch(tid),
            { assigned_to: uid },
            { status: { notIn: terminalList } }
        ]
    };

    const total = await prisma.rd_tasks.count({ where });

    return { total, projects: [] };
};

export const getStarredTaskIds = async (userId, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const uid = parseInt(userId, 10);
    if (!Number.isFinite(uid) || uid <= 0) return [];
    const rows = await prisma.$queryRaw`
        SELECT entity_id
        FROM user_starred_entities
        WHERE user_id = ${uid} AND entity_type = 'rdtask' AND tenant_id = ${tid}
        ORDER BY created_at DESC
    `;
    return Array.isArray(rows) ? rows.map((row) => String(row.entity_id || '').trim()).filter(Boolean) : [];
};

export const getTaskViews = async (userId, isFullAccess, projectId, tenantId = null) => {
    const uid = parseInt(userId, 10);
    if (!Number.isFinite(uid) || uid <= 0) throw new Error('Unauthorized');
    if (projectId !== '__all__') {
        const hasAccess = await checkProjectAccess(projectId, userId, isFullAccess, tenantId);
        if (!hasAccess) throw new Error('Unauthorized');
    }
    const rows = await prisma.rd_task_saved_views.findMany({
        where: { user_id: uid, project_id: String(projectId) },
        orderBy: [{ updated_at: 'desc' }, { created_at: 'desc' }]
    });
    return rows.map((row) => ({
        id: String(row.view_id || ''),
        name: String(row.name || ''),
        filters: parseJsonObject(row.filters)
    }));
};

export const putTaskViews = async (userId, isFullAccess, projectId, views, tenantId = null) => {
    const uid = parseInt(userId, 10);
    if (!Number.isFinite(uid) || uid <= 0) throw new Error('Unauthorized');
    if (projectId !== '__all__') {
        const hasAccess = await checkProjectAccess(projectId, userId, isFullAccess, tenantId);
        if (!hasAccess) throw new Error('Unauthorized');
    }

    const nextViews = sanitizeTaskViews(views);
    await prisma.$transaction(async (tx) => {
        await tx.rd_task_saved_views.deleteMany({
            where: { user_id: uid, project_id: String(projectId) }
        });
        if (nextViews.length > 0) {
            await tx.rd_task_saved_views.createMany({
                data: nextViews.map((view) => ({
                    user_id: uid,
                    project_id: String(projectId),
                    view_id: String(view.id),
                    name: String(view.name),
                    filters: view.filters || {}
                }))
            });
        }
    });

    return nextViews;
};

export const setTaskStarred = async (userId, isFullAccess, taskId, starred, tenantId = null) => {
    const uid = parseInt(userId, 10);
    const normalizedTaskId = String(taskId || '').trim();
    if (!Number.isFinite(uid) || uid <= 0) throw new Error('Unauthorized');
    if (!normalizedTaskId) throw new Error('Invalid task id');

    const tid = requireTenantId(tenantId);
    try {
        await getTaskById(String(uid), isFullAccess, normalizedTaskId, tenantId);
    } catch {
        throw new Error('Task not found');
    }

    if (starred) {
        await prisma.$executeRaw`
            INSERT IGNORE INTO user_starred_entities (tenant_id, user_id, entity_type, entity_id)
            VALUES (${tid}, ${uid}, 'rdtask', ${normalizedTaskId})
        `;
    } else {
        await prisma.$executeRaw`
            DELETE FROM user_starred_entities
            WHERE tenant_id = ${tid} AND user_id = ${uid} AND entity_type = 'rdtask' AND entity_id = ${normalizedTaskId}
        `;
    }

    return { taskId: normalizedTaskId, starred: Boolean(starred) };
};

// Get a single task by ID
export const getTaskById = async (userId, isFullAccess, id, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const task = await prisma.rd_tasks.findUnique({
        where: { id, tenant_id: tid },
        include: {
            users_rd_tasks_assigned_toTousers: {
                select: { name: true }
            },
            blocked_by_task: {
                select: { id: true, title: true, status: true }
            },
            rd_task_followups: {
                orderBy: { created_at: 'desc' },
                take: 1,
                include: {
                    users: { select: { name: true } }
                }
            },
            _count: {
                select: { rd_task_followups: true }
            }
        }
    });

    if (!task) throw new Error('Task not found');

    const hasAccess = await checkTaskAccess(task.id, task.project_id, userId, isFullAccess, tenantId);
    if (!hasAccess) throw new Error('Unauthorized');

    await flushStaleActivityBuffersForTask(id, tenantId);

    // Fetch user map
    const taskUserIds = new Set([task.created_by]);
    normalizeFollowerIds(task.follower_ids).forEach((id) => taskUserIds.add(id));
    const userMap = await fetchUserMap(taskUserIds, tenantId);

    // Fetch customer info
    let customerIds = [];
    if (task.customer_ids) {
        try {
            customerIds = Array.isArray(task.customer_ids) ? task.customer_ids : JSON.parse(task.customer_ids);
            if (Array.isArray(customerIds)) {
                customerIds = customerIds.map(id => String(id));
            }
        } catch { }
    }

    const allCustomerIds = new Set(customerIds);
    const customerMap = {};
    if (allCustomerIds.size > 0) {
        const customers = await prisma.customers.findMany({
            where: {
                id: { in: Array.from(allCustomerIds).map(id => parseInt(id)).filter(id => !isNaN(id)) },
                tenant_id: tid
            },
            select: { id: true, company_name: true, short_name: true }
        });
        customers.forEach(c => {
            customerMap[c.id] = c;
        });
    }

    const productLineMap = await fetchProductLineMap(new Set(task.product_line_id ? [task.product_line_id] : []), tenantId);
    return mapTask({ ...task, productLine: productLineMap[task.product_line_id] }, customerMap, userMap);
};

export const createTask = async (userId, isFullAccess, userName, ipAddress, data, tenantId = null) => {
    const {
        projectId, title, description, expectation, status, priority,
        assignedTo, dueDate, category, customerIds, attachments, prdLink, productModule,
        followerIds,
        assigneeType, assigneeAgentType, assigneeAgentName,
        ticketIds, ticketTitles, productLineId, productRequirementId, productPage, iterationId,
        blockedByTaskId, blockerReason, parentId, createdBy, qaModuleId, qaResourceMenuRef, severity,
        envServerAddress, envBackendBranch, envFrontendBranch, envExtensionBaseBranch, envExtensionBizBranch,
        envBrowserVersionMac, envBrowserVersionWindows, envExtensionBaseVersion, envExtensionBizVersion,
        envUserAccount, envUserPassword
    } = data;

    const id = uuidv4();
    let validCustomerIds = [];
    if (customerIds && Array.isArray(customerIds)) {
        validCustomerIds = customerIds
            .filter(cid => cid !== null && cid !== undefined && cid !== '')
            .map(cid => parseInt(cid))
            .filter(cid => !isNaN(cid));
    }
    const requirementCustomerIds = (customerIds && Array.isArray(customerIds))
        ? customerIds
            .filter(cid => cid !== null && cid !== undefined && cid !== '')
            .map(cid => String(cid).trim())
            .filter(Boolean)
        : validCustomerIds.map((cid) => String(cid));

    const safeProductLineId = productLineId != null && String(productLineId).trim() !== '' ? String(productLineId) : null;
    const _parsedCreateAssignee = (assignedTo && assignedTo !== '') ? parseInt(String(assignedTo).trim(), 10) : null;
    const safeAssignedTo = Number.isFinite(_parsedCreateAssignee) ? _parsedCreateAssignee : null;
    const normalizedAgentAssignee = normalizeTaskAgentAssigneeInput({
        assigneeType,
        assigneeAgentType,
        assigneeAgentName
    });
    const finalAssignedTo = normalizedAgentAssignee.wantsAgent ? null : safeAssignedTo;
    const safeFollowerIds = normalizeFollowerIds(followerIds);
    const requestedCreatedBy = (createdBy && createdBy !== '') ? parseInt(createdBy) : null;
    const isPrivilegedCreatorOverride = Boolean(isFullAccess);
    const safeCreatedBy = (isPrivilegedCreatorOverride && requestedCreatedBy && !isNaN(requestedCreatedBy))
        ? requestedCreatedBy
        : (userId ? parseInt(userId) : null);
    const isProductDemandCategory = String(category || '').trim().toLowerCase() === 'product demand';
    const isIssueCategory = String(category || '').trim().toLowerCase() === 'issue';
    if (isIssueCategory) {
        assertQaDefectRequiredFields({
            title,
            description,
            status,
            priority,
            severity,
            assignedTo,
            productLineId: safeProductLineId,
            qaModuleId,
            qaResourceMenuRef,
            productModule
        });
    }

    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const safeProjectId = (typeof projectId === 'string' && UUID_RE.test(projectId)) ? projectId : null;
    const safeParentId = (typeof parentId === 'string' && UUID_RE.test(parentId)) ? parentId : null;

    if (safeParentId) {
        await validateSameProjectParent(safeProjectId, safeParentId, tenantId);
    }

    if (safeProjectId) {
        const hasAccess = await checkProjectAccess(safeProjectId, userId, isFullAccess, tenantId);
        if (!hasAccess) throw new Error('Unauthorized');
    }

    const project = safeProjectId
        ? await prisma.rd_projects.findUnique({ where: { id: safeProjectId, tenant_id: tenantId }, select: { name: true } })
        : null;
    const projectName = project?.name || '';
    const autoRequirementSource = 'RDProject';

    if (ticketIds && Array.isArray(ticketIds) && ticketIds.length > 0) {
        await assertTicketsAllowNewRdTaskLinks(ticketIds, null, tenantId);
    }

    const task = await prisma.$transaction(async (tx) => {
        const [maxTaskNoRow] = await tx.$queryRawUnsafe(
            'SELECT COALESCE(MAX(task_no), 999) AS maxTaskNo FROM rd_tasks FOR UPDATE'
        );
        const maxTaskNo = Number(maxTaskNoRow?.maxTaskNo ?? 999);
        const nextTaskNo = Number.isFinite(maxTaskNo) ? Math.max(1000, maxTaskNo + 1) : 1000;

        const createdTask = await tx.rd_tasks.create({
            data: {
                id,
                tenant_id: requireTenantId(tenantId),
                task_no: nextTaskNo,
                project_id: safeProjectId,
                title,
                description,
                expectation: expectation || null,
                status: normalizeStatus(status),
                priority,
                assigned_to: finalAssignedTo,
                follower_ids: safeFollowerIds,
                created_by: safeCreatedBy,
                due_date: toDate(dueDate),
                category,
                customer_ids: validCustomerIds.length > 0 ? validCustomerIds : [], // Store as JSON array directly if Prisma supports it, or use validCustomerIds
                // Prisma Json type supports array directly.
                attachments: attachments || [],
                prd_link: prdLink,
                product_module: productModule,
                product_line_id: safeProductLineId,
                product_requirement_id: isProductDemandCategory ? null : (productRequirementId || null),
                product_page: productPage || null,
                iteration_id: iterationId || null,
                env_server_address: envServerAddress || null,
                env_backend_branch: envBackendBranch || null,
                env_frontend_branch: envFrontendBranch || null,
                env_extension_base_branch: envExtensionBaseBranch || null,
                env_extension_biz_branch: envExtensionBizBranch || null,
                env_browser_version_mac: envBrowserVersionMac || null,
                env_browser_version_windows: envBrowserVersionWindows || null,
                env_extension_base_version: envExtensionBaseVersion || null,
                env_extension_biz_version: envExtensionBizVersion || null,
                env_user_account: envUserAccount || null,
                env_user_password: normalizeSecretText(envUserPassword)
                    ? await encrypt(normalizeSecretText(envUserPassword), tenantId)
                    : null,
                blocked_by_task_id: blockedByTaskId || null,
                blocker_reason: blockerReason || null,
                parent_id: safeParentId || null,
                qa_module_id: qaResourceMenuRef ? null : (qaModuleId || null),
                qa_resource_menu_ref: qaResourceMenuRef || null,
                severity: severity || null,
                ticket_ids: ticketIds && Array.isArray(ticketIds) ? ticketIds : [],
                ticket_titles: ticketTitles && Array.isArray(ticketTitles) ? ticketTitles : [],
                created_at: new Date(),
                updated_at: new Date()
            },
            include: {
                users_rd_tasks_assigned_toTousers: { select: { name: true } },
                rd_task_agent_assignee: { select: { agent_type: true, agent_name: true } },
                blocked_by_task: { select: { id: true, title: true, status: true } },
                parent_task: { select: { id: true, title: true } }
            }
        });

        if (
            normalizedAgentAssignee.wantsAgent
            && normalizedAgentAssignee.agentType
            && normalizedAgentAssignee.agentName
            && tx.rd_task_agent_assignees?.upsert
        ) {
            await tx.rd_task_agent_assignees.upsert({
                where: { task_id: id },
                update: {
                    agent_type: normalizedAgentAssignee.agentType,
                    agent_name: normalizedAgentAssignee.agentName,
                    updated_at: new Date()
                },
                create: {
                    tenant_id: requireTenantId(tenantId),
                    task_id: id,
                    agent_type: normalizedAgentAssignee.agentType,
                    agent_name: normalizedAgentAssignee.agentName,
                    created_at: new Date(),
                    updated_at: new Date()
                }
            });
        }

        if (!isProductDemandCategory) {
            if (normalizedAgentAssignee.wantsAgent && normalizedAgentAssignee.agentType && normalizedAgentAssignee.agentName) {
                return {
                    ...createdTask,
                    rd_task_agent_assignee: {
                        agent_type: normalizedAgentAssignee.agentType,
                        agent_name: normalizedAgentAssignee.agentName
                    }
                };
            }
            return createdTask;
        }

        const autoRequirement = await tx.product_requirements.create({
            data: {
                id: uuidv4(),
                title,
                description: description || '',
                priority: priority || 'Medium',
                status: 'Pending',
                source: autoRequirementSource,
                expected_delivery_date: dueDate ? new Date(dueDate) : null,
                requirement_field: `Auto-created from RD task ${id}`,
                project_ids: safeProjectId ? JSON.stringify([String(safeProjectId)]) : null,
                ticket_ids: ticketIds && Array.isArray(ticketIds) && ticketIds.length > 0 ? JSON.stringify(ticketIds) : null,
                customer_ids: requirementCustomerIds.length > 0 ? JSON.stringify(requirementCustomerIds) : null,
                product_line_ids: safeProductLineId ? JSON.stringify([safeProductLineId]) : null,
                iteration_ids: iterationId ? JSON.stringify([String(iterationId)]) : null,
                created_by: safeCreatedBy ?? null,
                updated_by: safeCreatedBy ?? null
            }
        });

        return tx.rd_tasks.update({
            where: { id },
            data: {
                product_requirement_id: autoRequirement.id,
                updated_at: new Date()
            },
            include: {
                users_rd_tasks_assigned_toTousers: { select: { name: true } },
                rd_task_agent_assignee: { select: { agent_type: true, agent_name: true } },
                blocked_by_task: { select: { id: true, title: true, status: true } },
                parent_task: { select: { id: true, title: true } }
            }
        });
    });

    if (ticketIds && Array.isArray(ticketIds) && ticketIds.length > 0) {
        await seedFollowUpForTicketLinkedTask(userId, id, ticketIds, ticketTitles, tenantId);
    }

    // Fetch customer info for response
    const customerMap = {};
    if (validCustomerIds.length > 0) {
        const customers = await prisma.customers.findMany({
            where: { id: { in: validCustomerIds }, tenant_id: tenantId },
            select: { id: true, company_name: true, short_name: true }
        });
        customers.forEach(c => customerMap[c.id] = c);
    }

    await logAction(userId, userName, 'CREATE', 'RDTask', id, `Created RD Task: \"${title}\"${safeProjectId ? ` in Project: ${safeProjectId}` : ''}`, ipAddress, tid);

    // Update linked tickets' linked_task_ids
    if (ticketIds && Array.isArray(ticketIds)) {
        await updateTicketLinkedTasks(ticketIds, id, 'add', tenantId);
    }

    // Send notification if task is assigned to a user
    if (finalAssignedTo) {
        try {
            notifyTaskAssignment(finalAssignedTo, { id, title, project_id: safeProjectId, customer_ids: validCustomerIds }, projectName, userName || 'System');
        } catch (error) {
            console.error('Failed to send task assignment notification:', error);
        }
    }

    // Feishu realtime alert (PRD 056-2): task assignment + high-risk detection
    // 高危判定：Critical 优先级 | 缺陷(Issue) + High/Critical 优先级 | 缺陷(Issue) + Fatal/Serious 严重度
    if (finalAssignedTo) {
        const isCritical = priority === 'Critical';
        const isDefect = category === 'Issue';
        const isHighPriorityDefect = isDefect && (priority === 'High' || priority === 'Critical');
        const isSevereDefect = isDefect && (severity === 'Fatal' || severity === 'Serious');
        const isHighRisk = isCritical || isHighPriorityDefect || isSevereDefect;
        const isSelfAssign = finalAssignedTo === Number(userId);
        console.log(`[FEISHU_ALERT] createTask: assignedTo=${finalAssignedTo} userId=${userId} priority=${priority} category=${category} severity=${severity} isHighRisk=${isHighRisk} isSelfAssign=${isSelfAssign} shouldSend=${!isSelfAssign || isHighRisk}`);
        if (!isSelfAssign || isHighRisk) {
            const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
            const triggerReason = isHighRisk
                ? `${isDefect ? '严重缺陷' : 'Critical 任务'}已指派给你，请立即处理`
                : `任务已指派给你`;
            import('../feishu/feishu.personal-summary.service.js')
                .then(mod => mod.sendRealtimeAlert({
                    userId: finalAssignedTo,
                    taskTitle: `#${task.task_no || '-'} ${title}`,
                    taskType: category === 'Issue' ? '缺陷' : '研发任务',
                    priority,
                    triggerReason,
                    taskUrl: safeProjectId ? `${appUrl}/rd-projects/${safeProjectId}/tasks/${id}` : null,
                    tenantId,
                }))
                .catch(err => console.error('[FEISHU_ALERT] createTask sendRealtimeAlert failed:', err));
        }
    }

    // Update project progress
    await updateProjectProgress(projectId, tenantId);

    const responseUserIds = new Set();
    if (safeCreatedBy) responseUserIds.add(safeCreatedBy);
    normalizeFollowerIds(task.follower_ids).forEach((id) => responseUserIds.add(id));
    const userMap = await fetchUserMap(responseUserIds, tenantId);
    if (safeCreatedBy && !userMap[safeCreatedBy]) {
        userMap[safeCreatedBy] = userName;
    }

    const productLineMap = await fetchProductLineMap(new Set(task.product_line_id ? [task.product_line_id] : []), tenantId);
    return mapTask({ ...task, productLine: productLineMap[task.product_line_id] }, customerMap, userMap);
};

export const updateTask = async (userId, userName, ipAddress, id, data, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const autosaveRequested = Boolean(data?.autosave);
    if (data && Object.prototype.hasOwnProperty.call(data, 'autosave')) {
        delete data.autosave;
    }
    const {
        title, description, expectation, status, priority,
        assignedTo, dueDate, category, customerIds, attachments, prdLink, productModule,
        followerIds,
        assigneeType, assigneeAgentType, assigneeAgentName,
        ticketIds, ticketTitles, productLineId, productRequirementId, productPage, iterationId,
        blockedByTaskId, blockerReason, parentId, qaModuleId, qaResourceMenuRef, severity,
        envServerAddress, envBackendBranch, envFrontendBranch, envExtensionBaseBranch, envExtensionBizBranch,
        envBrowserVersionMac, envBrowserVersionWindows, envExtensionBaseVersion, envExtensionBizVersion,
        envUserAccount, envUserPassword,
        cursorBranch,
        aiWorkflowProgress
    } = data;

    let validCustomerIds = [];
    if (customerIds && Array.isArray(customerIds)) {
        validCustomerIds = customerIds
            .filter(cid => cid !== null && cid !== undefined && cid !== '')
            .map(cid => parseInt(cid))
            .filter(cid => !isNaN(cid));
    }

    const normalizedCategory = String(category || '').trim();
    const isTargetProductDemand = normalizedCategory.toLowerCase() === 'product demand';
    const actorUserId = userId ? parseInt(userId) : null;
    const autoRequirementSource = 'RDProject';

    // Get the old task to check if assignment changed
    const oldTask = await prisma.rd_tasks.findUnique({
        where: { id, tenant_id: tid },
        select: {
            title: true,
            description: true,
            expectation: true,
            status: true,
            priority: true,
            assigned_to: true,
            follower_ids: true,
            created_by: true,
            project_id: true,
            due_date: true,
            category: true,
            customer_ids: true,
            prd_link: true,
            product_module: true,
            product_line_id: true,
            product_requirement_id: true,
            product_page: true,
            ticket_ids: true,
            ticket_titles: true,
            iteration_id: true,
            blocked_by_task_id: true,
            blocker_reason: true,
            env_server_address: true,
            env_backend_branch: true,
            env_frontend_branch: true,
            env_extension_base_branch: true,
            env_extension_biz_branch: true,
            env_browser_version_mac: true,
            env_browser_version_windows: true,
            env_extension_base_version: true,
            env_extension_biz_version: true,
            env_user_account: true,
            env_user_password: true,
            qa_module_id: true,
            qa_resource_menu_ref: true
        }
    });

    if (!oldTask) {
        throw new Error('Task not found');
    }

    if (!(await taskBelongsToTenant(id, tid))) {
        throw new Error('Unauthorized');
    }

    await flushStaleActivityBuffersForTask(id, tid);

    const requestedRequirementId = String(productRequirementId || '').trim();
    const oldCategory = String(oldTask?.category || '').trim().toLowerCase();
    const wasIssueCategory = oldCategory === 'issue' || oldCategory === 'application issue';
    const hasExistingRequirement = Boolean(String(oldTask?.product_requirement_id || '').trim());
    const shouldAutoCreateRequirement = Boolean(
        oldTask
        && isTargetProductDemand
        && wasIssueCategory
        && !requestedRequirementId
        && !hasExistingRequirement
    );
    const safeFollowerIds = followerIds === undefined
        ? normalizeFollowerIds(oldTask?.follower_ids)
        : normalizeFollowerIds(followerIds);
    const normalizedAgentAssignee = normalizeTaskAgentAssigneeInput({
        assigneeType,
        assigneeAgentType,
        assigneeAgentName
    });
    const shouldPersistAgentAssignee = normalizedAgentAssignee.wantsAgent
        && Boolean(normalizedAgentAssignee.agentType)
        && Boolean(normalizedAgentAssignee.agentName);
    const shouldClearAgentAssignee = normalizedAgentAssignee.hasAgentSignal && !shouldPersistAgentAssignee;
    const taskInclude = {
        users_rd_tasks_assigned_toTousers: {
            select: { name: true }
        },
        rd_task_agent_assignee: {
            select: { agent_type: true, agent_name: true }
        },
        blocked_by_task: {
            select: { id: true, title: true, status: true }
        },
        parent_task: {
            select: { id: true, title: true }
        },
        rd_task_followups: {
            orderBy: { created_at: 'desc' },
            take: 1,
            include: {
                users: { select: { name: true } }
            }
        },
        _count: {
            select: { rd_task_followups: true, child_tasks: true }
        }
    };

    // Partial update: only change fields that are present in the request. Never update created_by;
    // do not overwrite assignee, follow-ups, or other data when only a subset of fields is sent (e.g. batch status/iteration/dueDate).
    const has = (key) => Object.prototype.hasOwnProperty.call(data, key);
    const effectiveCategory = has('category') ? String(category || '').trim() : String(oldTask.category || '').trim();
    const shouldValidateIssueRequiredFields = effectiveCategory.toLowerCase() === 'issue';
    if (shouldValidateIssueRequiredFields) {
        const nextQaResourceMenuRef = has('qaResourceMenuRef') ? (qaResourceMenuRef || null) : oldTask.qa_resource_menu_ref;
        const nextQaModuleId = has('qaModuleId') ? (qaModuleId || null) : oldTask.qa_module_id;
        assertQaDefectRequiredFields({
            title: has('title') ? title : oldTask.title,
            description: has('description') ? description : oldTask.description,
            status: has('status') ? status : oldTask.status,
            priority: has('priority') ? priority : oldTask.priority,
            severity: has('severity') ? severity : oldTask.severity,
            assignedTo: has('assignedTo') ? assignedTo : oldTask.assigned_to,
            productLineId: has('productLineId') ? productLineId : oldTask.product_line_id,
            qaModuleId: nextQaModuleId,
            qaResourceMenuRef: nextQaResourceMenuRef,
            productModule: has('productModule') ? productModule : oldTask.product_module
        });
    }
    const updateData = { updated_at: new Date() };
    if (has('title')) updateData.title = title;
    if (has('description')) updateData.description = description;
    if (has('expectation')) updateData.expectation = expectation || null;
    if (has('status')) updateData.status = normalizeStatus(status);
    if (has('priority')) updateData.priority = priority;
    if (has('assignedTo')) {
        if (assignedTo === null || assignedTo === undefined || assignedTo === '') {
            updateData.assigned_to = null;
        } else {
            const n = parseInt(String(assignedTo).trim(), 10);
            if (Number.isFinite(n)) {
                updateData.assigned_to = n;
            }
        }
    }
    if (shouldPersistAgentAssignee) {
        updateData.assigned_to = null;
    }
    if (has('followerIds')) updateData.follower_ids = safeFollowerIds;
    if (has('dueDate')) updateData.due_date = toDate(dueDate);
    if (has('category')) updateData.category = category;
    if (has('customerIds')) updateData.customer_ids = validCustomerIds.length > 0 ? validCustomerIds : [];
    if (has('attachments')) updateData.attachments = attachments || [];
    if (has('prdLink')) updateData.prd_link = prdLink;
    if (has('productModule')) updateData.product_module = productModule;
    if (has('productLineId')) updateData.product_line_id = productLineId || null;
    if (has('productRequirementId')) updateData.product_requirement_id = requestedRequirementId || null;
    if (has('productPage')) updateData.product_page = productPage || null;
    if (has('iterationId')) updateData.iteration_id = iterationId || null;
    if (has('envServerAddress')) updateData.env_server_address = envServerAddress || null;
    if (has('envBackendBranch')) updateData.env_backend_branch = envBackendBranch || null;
    if (has('envFrontendBranch')) updateData.env_frontend_branch = envFrontendBranch || null;
    if (has('envExtensionBaseBranch')) updateData.env_extension_base_branch = envExtensionBaseBranch || null;
    if (has('envExtensionBizBranch')) updateData.env_extension_biz_branch = envExtensionBizBranch || null;
    if (has('envBrowserVersionMac')) updateData.env_browser_version_mac = envBrowserVersionMac || null;
    if (has('envBrowserVersionWindows')) updateData.env_browser_version_windows = envBrowserVersionWindows || null;
    if (has('envExtensionBaseVersion')) updateData.env_extension_base_version = envExtensionBaseVersion || null;
    if (has('envExtensionBizVersion')) updateData.env_extension_biz_version = envExtensionBizVersion || null;
    if (has('envUserAccount')) updateData.env_user_account = envUserAccount || null;
    if (has('envUserPassword')) {
        const normalizedEnvUserPassword = normalizeSecretText(envUserPassword);
        updateData.env_user_password = normalizedEnvUserPassword
            ? await encrypt(normalizedEnvUserPassword, tenantId)
            : null;
    }
    if (has('blockedByTaskId')) updateData.blocked_by_task_id = blockedByTaskId && blockedByTaskId !== id ? blockedByTaskId : null;
    if (has('blockerReason')) updateData.blocker_reason = blockerReason || null;
    if (has('ticketIds')) updateData.ticket_ids = ticketIds && Array.isArray(ticketIds) ? ticketIds : [];
    if (has('ticketTitles')) updateData.ticket_titles = ticketTitles && Array.isArray(ticketTitles) ? ticketTitles : [];
    if (has('qaResourceMenuRef')) {
        updateData.qa_resource_menu_ref = qaResourceMenuRef || null;
        if (qaResourceMenuRef) updateData.qa_module_id = null;
    }
    if (has('qaModuleId') && !has('qaResourceMenuRef')) updateData.qa_module_id = qaModuleId || null;
    if (has('severity')) updateData.severity = severity || null;
    if (has('cursorBranch')) updateData.cursor_branch = cursorBranch && String(cursorBranch).trim() ? String(cursorBranch).trim().slice(0, 255) : null;
    if (has('aiWorkflowProgress')) {
        updateData.ai_workflow_progress = aiWorkflowProgress != null && String(aiWorkflowProgress).trim()
            ? String(aiWorkflowProgress).trim().slice(0, 512)
            : null;
    }
    if (has('parentId')) {
        if (parentId && parentId !== id) {
            await validateSameProjectParent(oldTask.project_id, parentId, tid);
            await validateNoCircularParent(id, parentId, tid);
            updateData.parent_id = parentId;
        } else {
            updateData.parent_id = null;
        }
    }

    const mergedPreview = { ...oldTask };
    for (const k of Object.keys(updateData)) {
        if (k === 'updated_at') continue;
        mergedPreview[k] = updateData[k];
    }
    const updaterIdPreview = Number.parseInt(String(userId), 10);
    let shouldDeferFollowup = false;
    if (!Number.isNaN(updaterIdPreview)) {
        const ctxPrev = await buildTaskUpdateLookupContext(oldTask, mergedPreview, tid);
        // Autosave sends the full task body; spurious diffs (dates, arrays, labels) used to make
        // "only description/expectation" checks fail and create one follow-up per keystroke batch.
        // Defer only when description/expectation actually changed and no *other* field would appear in activity.
        const mergedWithoutDescExp = {
            ...mergedPreview,
            description: oldTask.description,
            expectation: oldTask.expectation
        };
        const otherFieldActivity = buildTaskUpdateActivityContent(oldTask, mergedWithoutDescExp, ctxPrev);
        const descOrExpChanged =
            textPreview(oldTask.description) !== textPreview(mergedPreview.description)
            || textPreview(oldTask.expectation) !== textPreview(mergedPreview.expectation);
        shouldDeferFollowup = Boolean(
            autosaveRequested
            && descOrExpChanged
            && !otherFieldActivity
        );
    }
    let bufferFlushedAtStart = false;
    if (!shouldDeferFollowup) {
        bufferFlushedAtStart = await flushUserActivityBufferForTask(id, updaterIdPreview);
    }

    const task = await prisma.$transaction(async (tx) => {
        const updatedTask = await tx.rd_tasks.update({
            where: { id },
            data: updateData,
            include: taskInclude
        });

        if (shouldPersistAgentAssignee && tx.rd_task_agent_assignees?.upsert) {
            await tx.rd_task_agent_assignees.upsert({
                where: { task_id: id },
                update: {
                    agent_type: normalizedAgentAssignee.agentType,
                    agent_name: normalizedAgentAssignee.agentName,
                    updated_at: new Date()
                },
                create: {
                    tenant_id: tid,
                    task_id: id,
                    agent_type: normalizedAgentAssignee.agentType,
                    agent_name: normalizedAgentAssignee.agentName,
                    created_at: new Date(),
                    updated_at: new Date()
                }
            });
        } else if (
            (shouldClearAgentAssignee || (has('assignedTo') && updateData.assigned_to !== null && updateData.assigned_to !== undefined))
            && tx.rd_task_agent_assignees?.deleteMany
        ) {
            await tx.rd_task_agent_assignees.deleteMany({ where: { task_id: id, tenant_id: tid } });
        }

        if (!shouldAutoCreateRequirement) {
            if (shouldPersistAgentAssignee) {
                return {
                    ...updatedTask,
                    rd_task_agent_assignee: {
                        agent_type: normalizedAgentAssignee.agentType,
                        agent_name: normalizedAgentAssignee.agentName
                    }
                };
            }
            if (shouldClearAgentAssignee) {
                return {
                    ...updatedTask,
                    rd_task_agent_assignee: null
                };
            }
            return updatedTask;
        }

        const requirementCustomerIds = (customerIds && Array.isArray(customerIds))
            ? customerIds
                .filter((cid) => cid !== null && cid !== undefined && cid !== '')
                .map((cid) => String(cid).trim())
                .filter(Boolean)
            : parseJsonArray(oldTask?.customer_ids);
        const nextTicketIds = ticketIds && Array.isArray(ticketIds)
            ? ticketIds
            : parseJsonArray(oldTask?.ticket_ids);
        const titleText = String(title || oldTask?.title || '').trim() || `Auto-created from RD task ${id}`;
        const priorityText = String(priority || oldTask?.priority || 'Medium').trim() || 'Medium';
        const projectId = String(oldTask?.project_id || '').trim();

        const autoRequirement = await tx.product_requirements.create({
            data: {
                id: uuidv4(),
                title: titleText,
                description: String(description || oldTask?.description || '').trim(),
                priority: priorityText,
                status: 'Pending',
                source: autoRequirementSource,
                expected_delivery_date: dueDate ? new Date(dueDate) : (oldTask?.due_date || null),
                requirement_field: `Auto-created from RD task ${id}`,
                project_ids: projectId ? JSON.stringify([projectId]) : null,
                ticket_ids: nextTicketIds.length > 0 ? JSON.stringify(nextTicketIds) : null,
                customer_ids: requirementCustomerIds.length > 0 ? JSON.stringify(requirementCustomerIds) : null,
                product_line_ids: (productLineId || oldTask?.product_line_id)
                    ? JSON.stringify([String(productLineId || oldTask?.product_line_id)])
                    : null,
                iteration_ids: (iterationId || oldTask?.iteration_id)
                    ? JSON.stringify([String(iterationId || oldTask?.iteration_id)])
                    : null,
                created_by: actorUserId || null,
                updated_by: actorUserId || null
            }
        });

        return tx.rd_tasks.update({
            where: { id },
            data: {
                product_requirement_id: autoRequirement.id,
                updated_at: new Date()
            },
            include: taskInclude
        });
    });

    const updaterId = Number.parseInt(String(userId), 10);
    /** Used for follow-up rows and to gate participant notifications (skip no-op updates that only bump updated_at). */
    let activityContentForNotify = '';
    if (!Number.isNaN(updaterId) && oldTask) {
        const activityLookupContext = await buildTaskUpdateLookupContext(oldTask, task, tid);
        activityContentForNotify = buildTaskUpdateActivityContent(oldTask, task, activityLookupContext) || '';
    }
    let wroteDeferredActivityBuffer = false;
    if (shouldDeferFollowup && !Number.isNaN(updaterId) && oldTask) {
        try {
            await prisma.rd_task_activity_buffer.upsert({
                where: { task_id_user_id: { task_id: id, user_id: updaterId } },
                create: {
                    task_id: id,
                    user_id: updaterId,
                    baseline_json: snapshotTaskRowForBaselineJson(oldTask),
                    last_activity_at: new Date()
                },
                update: { last_activity_at: new Date() }
            });
            wroteDeferredActivityBuffer = true;
        } catch (err) {
            if (!isActivityBufferTableMissingError(err)) throw err;
            console.error('[rd_task_activity_buffer] upsert skipped (table missing — run migrations); using inline follow-up:', err.message);
        }
    }
    if (!wroteDeferredActivityBuffer && !Number.isNaN(updaterId) && oldTask) {
        const activityContent = activityContentForNotify;
        if (activityContent) {
            const onlyDescExp = isActivityContentOnlyDescriptionExpectation(activityContent);
            // Non-autosave PUT already ran flushUser at start; buffer flush emitted a follow-up for desc/exp aggregate.
            // Inline diff for the same request often duplicates that narrative — skip second row when only long-text fields.
            if (bufferFlushedAtStart && !autosaveRequested && onlyDescExp) {
                // Skip duplicate inline follow-up (buffer flush already created one).
            } else if (autosaveRequested && onlyDescExp) {
                // Pre-tx defer can false-negative. Post-tx: autosave + only desc/exp — upsert buffer instead of inline spam.
                try {
                    await prisma.rd_task_activity_buffer.upsert({
                        where: { task_id_user_id: { task_id: id, user_id: updaterId } },
                        create: {
                            task_id: id,
                            user_id: updaterId,
                            baseline_json: snapshotTaskRowForBaselineJson(oldTask),
                            last_activity_at: new Date()
                        },
                        update: { last_activity_at: new Date() }
                    });
                    wroteDeferredActivityBuffer = true;
                } catch (err) {
                    if (!isActivityBufferTableMissingError(err)) throw err;
                    console.error('[rd_task_activity_buffer] post-tx upsert failed; inline follow-up:', err.message);
                    await prisma.rd_task_followups.create({
                        data: {
                            task_id: id,
                            user_id: updaterId,
                            content: activityContent,
                            created_at: new Date(),
                            updated_at: new Date()
                        }
                    });
                }
            } else {
                await prisma.rd_task_followups.create({
                    data: {
                        task_id: id,
                        user_id: updaterId,
                        content: activityContent,
                        created_at: new Date(),
                        updated_at: new Date()
                    }
                });
            }
        }
    }

    // Fetch customer info for response (from persisted task so partial PATCHes still return full customer labels)
    const customerIdsForMap = new Set(
        parseJsonArray(task.customer_ids)
            .map((cid) => parseInt(String(cid), 10))
            .filter((n) => !Number.isNaN(n))
    );
    const customerMap = {};
    if (customerIdsForMap.size > 0) {
        const customers = await prisma.customers.findMany({
            where: { id: { in: [...customerIdsForMap] }, tenant_id: tenantId },
            select: { id: true, company_name: true, short_name: true }
        });
        customers.forEach((c) => {
            customerMap[c.id] = c;
        });
    }

    await logAction(userId, userName, 'UPDATE', 'RDTask', id, `Updated RD Task: "${title}". Changes: Title="${title}", Status="${status}"`, ipAddress, tid);

    // Update linked tickets' linked_task_ids
    const oldTicketIds = oldTask.ticket_ids ? (Array.isArray(oldTask.ticket_ids) ? oldTask.ticket_ids : JSON.parse(oldTask.ticket_ids)) : [];
    const newTicketIds = ticketIds && Array.isArray(ticketIds) ? ticketIds : [];

    // Find tickets to add and remove
    const ticketsToAdd = newTicketIds.filter(tid => !oldTicketIds.includes(tid));
    const ticketsToRemove = oldTicketIds.filter(tid => !newTicketIds.includes(tid));

    if (ticketsToAdd.length > 0) {
        await assertTicketsAllowNewRdTaskLinks(ticketsToAdd, id, tenantId);
    }

    await updateTicketLinkedTasks(ticketsToAdd, id, 'add', tenantId);
    await updateTicketLinkedTasks(ticketsToRemove, id, 'remove', tenantId);

    // Send notification if assignment changed to a new user (use persisted row, not raw body)
    if (task.assigned_to && oldTask && oldTask.assigned_to !== task.assigned_to) {
        try {
            const project = await prisma.rd_projects.findUnique({
                where: { id: oldTask.project_id, tenant_id: tenantId },
                select: { name: true }
            });
            const projectName = project?.name || 'Unknown Project';
            notifyTaskAssignment(task.assigned_to, { id, title: task.title || title, project_id: oldTask.project_id, customer_ids: task.customer_ids }, projectName, userName || 'System');
        } catch (error) {
            console.error('Failed to send task assignment notification:', error);
        }
    }

    if (!(shouldDeferFollowup && wroteDeferredActivityBuffer) && activityContentForNotify) {
        await notifyTaskUpdates(task, userName, { type: 'updated' });
    }

    // Feishu realtime alert (PRD 056-2): reassignment + priority/severity escalation
    {
        const actorId = Number(userId);
        const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
        const taskLabel = `#${task.task_no || '-'} ${task.title || title}`;
        const taskUrl = task.project_id ? `${appUrl}/rd-projects/${task.project_id}/tasks/${id}` : null;
        const taskCategory = task.category || category;

        if (task.assigned_to && oldTask && oldTask.assigned_to !== task.assigned_to && task.assigned_to !== actorId) {
            import('../feishu/feishu.personal-summary.service.js')
                .then(mod => mod.sendRealtimeAlert({
                    userId: task.assigned_to,
                    taskTitle: taskLabel,
                    taskType: taskCategory === 'Issue' ? '缺陷' : '研发任务',
                    priority: task.priority,
                    triggerReason: '任务已转派给你',
                    taskUrl,
                    tenantId: tid,
                }))
                .catch(() => {});
        }

        const taskSeverity = task.severity || severity;
        const isHighRiskNow = task.priority === 'Critical'
            || (taskCategory === 'Issue' && task.priority === 'High')
            || (taskCategory === 'Issue' && (taskSeverity === 'Fatal' || taskSeverity === 'Serious'));
        const wasHighRiskBefore = oldTask?.priority === 'Critical'
            || (oldTask?.category === 'Issue' && oldTask?.priority === 'High')
            || (oldTask?.category === 'Issue' && (oldTask?.severity === 'Fatal' || oldTask?.severity === 'Serious'));
        if (isHighRiskNow && !wasHighRiskBefore && task.assigned_to) {
            import('../feishu/feishu.personal-summary.service.js')
                .then(mod => mod.sendRealtimeAlert({
                    userId: task.assigned_to,
                    taskTitle: taskLabel,
                    taskType: taskCategory === 'Issue' ? '缺陷' : '研发任务',
                    priority: task.priority,
                    triggerReason: taskCategory === 'Issue'
                        ? `严重缺陷已升级（${taskSeverity || task.priority}），请立即处理`
                        : `任务优先级已升为 ${task.priority}，请立即处理`,
                    taskUrl,
                }))
                .catch(() => {});
        }
    }

    // Update project progress (status might have changed)
    await updateProjectProgress(oldTask.project_id, tenantId);

    // Fetch user map
    const taskUserIds = new Set([task.created_by]);
    normalizeFollowerIds(task.follower_ids).forEach((id) => taskUserIds.add(id));
    const userMap = await fetchUserMap(taskUserIds, tenantId);

    const productLineMap = await fetchProductLineMap(new Set(task.product_line_id ? [task.product_line_id] : []), tenantId);
    const iterationMap = await fetchIterationMap(new Set(task.iteration_id ? [task.iteration_id] : []), tenantId);
    return mapTask({
        ...task,
        productLine: productLineMap[task.product_line_id],
        iteration: iterationMap[task.iteration_id]
    }, customerMap, userMap);
};

/**
 * Batch update assignee for multiple tasks; send one summarized email (subject: 你有多个任务需要处理) and one system notification.
 * Only updates assigned_to and updated_at on rd_tasks; does not modify follow-ups, created_by, or any other fields.
 */
export const batchAssignTasks = async (userId, userName, ipAddress, projectId, taskIds, assignedTo, tenantId = null) => {
    const ids = Array.isArray(taskIds) ? taskIds.filter((id) => id) : [];
    if (ids.length === 0) return { updated: 0 };

    if (projectId && !(await rdProjectExistsForTenant(projectId, tenantId))) {
        throw new Error('Unauthorized');
    }

    const safeAssignedTo = (assignedTo && assignedTo !== 'unassigned' && String(assignedTo).trim() !== '') ? parseInt(assignedTo, 10) : null;
    const taskWhere = projectId ? { id: { in: ids }, project_id: projectId } : { id: { in: ids } };
    if (!Number.isInteger(safeAssignedTo)) {
        await prisma.rd_tasks.updateMany({
            where: taskWhere,
            data: { assigned_to: null, updated_at: new Date() }
        });
        return { updated: ids.length };
    }

    const updated = await prisma.rd_tasks.updateMany({
        where: taskWhere,
        data: { assigned_to: safeAssignedTo, updated_at: new Date() }
    });

    let projectName = 'R&D Workspace';
    if (projectId) {
        const project = await prisma.rd_projects.findUnique({ where: { id: projectId, tenant_id: tenantId }, select: { name: true } });
        projectName = project?.name || 'Unknown Project';
    }

    const tasks = await prisma.rd_tasks.findMany({
        where: { id: { in: ids }, project_id: projectId, tenant_id: tenantId },
        select: { id: true, title: true, customer_ids: true }
    });

    const batchCustomerIds = [...new Set(tasks.flatMap(t => Array.isArray(t.customer_ids) ? t.customer_ids : []))];

    try {
        await notifyBatchTaskAssignment(safeAssignedTo, tasks, projectName, projectId, userName || 'System', batchCustomerIds);
    } catch (err) {
        console.error('Failed to send batch task assignment notification:', err);
    }

    // Feishu realtime alert (PRD 056-2): batch assignment
    if (safeAssignedTo !== Number(userId)) {
        const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
        import('../feishu/feishu.personal-summary.service.js')
            .then(mod => mod.sendRealtimeAlert({
                userId: safeAssignedTo,
                taskTitle: `${tasks.length} 个任务`,
                taskType: '研发任务',
                priority: null,
                triggerReason: `${tasks.length} 个任务已批量指派给你`,
                taskUrl: projectId ? `${appUrl}/rd-projects/${projectId}` : null,
                tenantId,
            }))
            .catch(() => {});
    }

    return { updated: updated?.count ?? tasks.length };
};

export const updateTaskStatus = async (userId, userName, ipAddress, id, status, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const taskInfo = await prisma.rd_tasks.findUnique({
        where: { id, tenant_id: tid },
        select: { title: true, project_id: true, status: true, assigned_to: true, created_by: true, follower_ids: true }
    });
    const taskTitle = taskInfo?.title || 'Unknown Task';
    const projectId = taskInfo?.project_id || null;

    if (!(await taskBelongsToTenant(id, tenantId))) {
        throw new Error('Unauthorized');
    }

    const normalizedStatus = normalizeStatus(status);
    const completedAt = normalizedStatus === 'Closed' ? new Date() : null;

    const task = await prisma.rd_tasks.update({
        where: { id },
        data: {
            status: normalizedStatus,
            completed_at: completedAt,
            updated_at: new Date()
        },
        include: {
            users_rd_tasks_assigned_toTousers: { // assigned_to
                select: { name: true }
            },
            rd_task_agent_assignee: {
                select: { agent_type: true, agent_name: true }
            },
            blocked_by_task: {
                select: { id: true, title: true, status: true }
            },
            rd_task_followups: {
                orderBy: { created_at: 'desc' },
                take: 1,
                include: {
                    users: { select: { name: true } }
                }
            },
            _count: {
                select: { rd_task_followups: true }
            }
        }
    });

    const updaterId = Number.parseInt(String(userId), 10);
    if (!Number.isNaN(updaterId) && taskInfo && taskInfo.status !== normalizedStatus) {
        const content = `<p><strong>Task update activity</strong></p><ul><li>${escapeHtml(`Status: "${denormalizeStatus(taskInfo.status)}" -> "${status}"`)}</li></ul>`;
        await prisma.rd_task_followups.create({
            data: {
                task_id: id,
                user_id: updaterId,
                content,
                created_at: new Date(),
                updated_at: new Date()
            }
        });
    }

    await logAction(userId, userName, 'UPDATE_STATUS', 'RDTask', id, `Updated RD Task Status: "${taskTitle}" to "${status}"`, ipAddress, tid);
    await notifyTaskUpdates(task, userName, { type: 'status_changed', meta: { status: String(status || '') } });

    // mapTask expects customerIds to fetch names, but for status update we might skip full re-fetch of customers if not needed by frontend immediately,
    // OR we should fetch them to be consistent.
    // Let's fetch them.
    let validCustomerIds = [];
    if (task.customer_ids) {
        try {
            validCustomerIds = Array.isArray(task.customer_ids) ? task.customer_ids : JSON.parse(task.customer_ids);
        } catch { }
    }

    const customerMap = {};
    if (validCustomerIds.length > 0) {
        const customers = await prisma.customers.findMany({
            where: {
                id: { in: validCustomerIds.map(id => parseInt(id)).filter(id => !isNaN(id)) },
                tenant_id: tid
            },
            select: { id: true, company_name: true, short_name: true }
        });
        customers.forEach(c => customerMap[c.id] = c);
    }

    // Update project progress (status changed)
    if (projectId) {
        await updateProjectProgress(projectId, tenantId);
    }

    // Fetch user map
    const taskUserIds = new Set([task.created_by]);
    normalizeFollowerIds(task.follower_ids).forEach((id) => taskUserIds.add(id));
    const userMap = await fetchUserMap(taskUserIds, tenantId);

    const productLineMap = await fetchProductLineMap(new Set(task.product_line_id ? [task.product_line_id] : []), tenantId);
    return mapTask({ ...task, productLine: productLineMap[task.product_line_id] }, customerMap, userMap);
};

export const deleteTask = async (userId, userName, ipAddress, id, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const task = await prisma.rd_tasks.findUnique({
        where: { id, tenant_id: tid },
        select: { title: true, project_id: true }
    });
    const details = task ? `Deleted RD Task: "${task.title}"` : 'Deleted RD Task';

    if (!(await taskBelongsToTenant(id, tenantId))) {
        throw new Error('Unauthorized');
    }

    await prisma.rd_tasks.delete({
        where: { id }
    });

    await logAction(userId, userName, 'DELETE', 'RDTask', id, details, ipAddress, tid);

    // Update project progress (task count changed)
    if (task?.project_id) {
        await updateProjectProgress(task.project_id, tenantId);
    }

    return { success: true };
};

// --- Design Docs ---

export const getDesignDocs = async (taskId, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    if (!(await taskBelongsToTenant(taskId, tid))) {
        throw new Error('Unauthorized');
    }
    const docs = await prisma.rd_task_design_docs.findMany({
        where: { task_id: taskId },
        orderBy: { created_at: 'asc' },
    });
    return docs.map((d) => ({
        id: d.id,
        taskId: d.task_id,
        docType: d.doc_type,
        docUrl: d.doc_url,
        createdAt: d.created_at,
        updatedAt: d.updated_at,
    }));
};

export const upsertDesignDoc = async (taskId, docType, docUrl, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    if (!(await taskBelongsToTenant(taskId, tid))) {
        throw new Error('Unauthorized');
    }
    const existing = await prisma.rd_task_design_docs.findFirst({
        where: { task_id: taskId, doc_type: docType },
    });

    if (existing) {
        if (!docUrl) {
            await prisma.rd_task_design_docs.delete({ where: { id: existing.id } });
            return null;
        }
        const updated = await prisma.rd_task_design_docs.update({
            where: { id: existing.id },
            data: { doc_url: docUrl },
        });
        return { id: updated.id, taskId: updated.task_id, docType: updated.doc_type, docUrl: updated.doc_url };
    }

    if (!docUrl) return null;

    const created = await prisma.rd_task_design_docs.create({
        data: { task_id: taskId, doc_type: docType, doc_url: docUrl },
    });
    return { id: created.id, taskId: created.task_id, docType: created.doc_type, docUrl: created.doc_url };
};

// --- Follow-ups ---

export const getFollowUps = async (taskId, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    if (!(await taskBelongsToTenant(taskId, tid))) {
        throw new Error('Unauthorized');
    }
    const followUps = await prisma.rd_task_followups.findMany({
        where: { task_id: taskId },
        include: {
            users: {
                select: { name: true, avatar_url: true }
            }
        },
        orderBy: { created_at: 'desc' }
    });

    return followUps.map(f => ({
        id: f.id,
        taskId: f.task_id,
        userId: f.user_id,
        userName: f.users?.name,
        userAvatar: f.users?.avatar_url,
        content: f.content,
        createdAt: f.created_at
    }));
};

export const createFollowUp = async (userId, content, taskId, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    if (!(await taskBelongsToTenant(taskId, tid))) {
        throw new Error('Unauthorized');
    }
    const followUp = await prisma.rd_task_followups.create({
        data: {
            task_id: taskId,
            user_id: parseInt(userId),
            content,
            created_at: new Date(),
            updated_at: new Date()
        },
        include: {
            users: {
                select: { name: true, avatar_url: true }
            }
        }
    });

    // Update the parent task's updated_at timestamp to reflect the latest activity
    await prisma.rd_tasks.update({
        where: { id: taskId },
        data: { updated_at: new Date() }
    });

    const taskForNotification = await prisma.rd_tasks.findUnique({
        where: { id: taskId },
        select: {
            id: true,
            title: true,
            project_id: true,
            assigned_to: true,
            created_by: true,
            follower_ids: true
        }
    });
    if (taskForNotification) {
        await notifyTaskUpdates(taskForNotification, followUp.users?.name || 'System', { type: 'followup_added' });
    }

    return {
        id: followUp.id,
        taskId: followUp.task_id,
        userId: followUp.user_id,
        userName: followUp.users?.name,
        userAvatar: followUp.users?.avatar_url,
        content: followUp.content,
        createdAt: followUp.created_at
    };
};

/**
 * When a task is created with linked ticket IDs, add an initial follow-up so the RD workbench shows ticket context
 * without relying on a second client request (which may fail on auth/network).
 */
async function seedFollowUpForTicketLinkedTask(userId, taskId, ticketIds, ticketTitles, tenantId = null) {
    const uid = userId ? parseInt(String(userId), 10) : NaN;
    if (!Number.isFinite(uid) || !taskId) return;
    const ids = Array.isArray(ticketIds) ? ticketIds : [];
    if (!ids.length) return;
    const titles = Array.isArray(ticketTitles) ? ticketTitles : [];
    const parts = ['<p><strong>Linked from support ticket(s).</strong></p>'];
    ids.forEach((tid, i) => {
        const tit = titles[i] ? escapeHtml(String(titles[i])) : '';
        const idStr = escapeHtml(String(tid));
        parts.push(`<p>Ticket: <a href="/tickets/${encodeURIComponent(String(tid))}">#${idStr}</a>${tit ? ` — ${tit}` : ''}</p>`);
    });
    const content = parts.join('');
    try {
        await createFollowUp(String(uid), content, taskId, tenantId);
    } catch (e) {
        console.error('[createTask] seed ticket-link follow-up failed:', e);
    }
}

export const updateFollowUp = async (userId, userName, isFullAccess, ipAddress, id, content, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const followUpId = Number.parseInt(String(id), 10);
    if (Number.isNaN(followUpId)) {
        throw new Error('Invalid follow-up id');
    }

    const existing = await prisma.rd_task_followups.findUnique({
        where: { id: followUpId }
    });
    if (!existing) throw new Error('Follow-up not found');

    if (!(await taskBelongsToTenant(existing.task_id, tid))) {
        throw new Error('Unauthorized');
    }

    const uid = parseInt(userId);
    if (!isFullAccess && existing.user_id !== uid) {
        throw new Error('Unauthorized');
    }

    const followUp = await prisma.rd_task_followups.update({
        where: { id: followUpId },
        data: {
            content,
            updated_at: new Date()
        },
        include: {
            users: {
                select: { name: true, avatar_url: true }
            }
        }
    });

    await logAction(userId, userName, 'UPDATE', 'RDTaskFollowUp', String(followUpId), `Updated RD Task Follow-up content`, ipAddress, tid);
    const taskForNotification = await prisma.rd_tasks.findUnique({
        where: { id: followUp.task_id },
        select: {
            id: true,
            title: true,
            project_id: true,
            assigned_to: true,
            created_by: true,
            follower_ids: true
        }
    });
    if (taskForNotification) {
        await notifyTaskUpdates(taskForNotification, userName, { type: 'followup_updated' });
    }

    return {
        id: followUp.id,
        taskId: followUp.task_id,
        userId: followUp.user_id,
        userName: followUp.users?.name,
        userAvatar: followUp.users?.avatar_url,
        content: followUp.content,
        createdAt: followUp.created_at
    };
};

export const deleteFollowUp = async (userId, userName, isFullAccess, ipAddress, id, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const followUpId = Number.parseInt(String(id), 10);
    if (Number.isNaN(followUpId)) {
        throw new Error('Invalid follow-up id');
    }

    const existing = await prisma.rd_task_followups.findUnique({
        where: { id: followUpId }
    });
    if (!existing) throw new Error('Follow-up not found');

    if (!(await taskBelongsToTenant(existing.task_id, tid))) {
        throw new Error('Unauthorized');
    }


    if (!existing) throw new Error('Follow-up not found');

    const uid = parseInt(userId);
    if (!isFullAccess && existing.user_id !== uid) {
        throw new Error('Unauthorized');
    }

    await prisma.rd_task_followups.delete({
        where: { id: followUpId }
    });

    await logAction(userId, userName, 'DELETE', 'RDTaskFollowUp', String(followUpId), `Deleted RD Task Follow-up`, ipAddress, tid);
    const taskForNotification = await prisma.rd_tasks.findUnique({
        where: { id: existing.task_id },
        select: {
            id: true,
            title: true,
            project_id: true,
            assigned_to: true,
            created_by: true,
            follower_ids: true
        }
    });
    if (taskForNotification) {
        await notifyTaskUpdates(taskForNotification, userName, { type: 'followup_deleted' });
    }

    return { success: true };
};

const normalizeCodeReviewStatus = (status) => {
    const normalized = String(status || '').trim().toLowerCase();
    if (['pending', 'pass', 'rejected'].includes(normalized)) return normalized;
    return 'pending';
};

const normalizeSourceFiles = (value) => {
    if (Array.isArray(value)) {
        return Array.from(new Set(value.map((v) => String(v || '').trim()).filter(Boolean)));
    }
    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value);
            if (Array.isArray(parsed)) {
                return Array.from(new Set(parsed.map((v) => String(v || '').trim()).filter(Boolean)));
            }
        } catch {
            return Array.from(new Set(value.split('\n').map((v) => String(v || '').trim()).filter(Boolean)));
        }
    }
    return [];
};

const normalizeRequirementIds = (value) => {
    if (Array.isArray(value)) {
        return Array.from(new Set(value.map((v) => String(v || '').trim()).filter(Boolean)));
    }
    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value);
            if (Array.isArray(parsed)) {
                return Array.from(new Set(parsed.map((v) => String(v || '').trim()).filter(Boolean)));
            }
        } catch {
            return Array.from(new Set(value.split(',').map((v) => String(v || '').trim()).filter(Boolean)));
        }
    }
    return [];
};

const mapCodeReview = (row) => ({
    id: String(row.id),
    requirement: row.requirement || '',
    coderId: row.coder_id ? String(row.coder_id) : '',
    coderName: row.users_rd_code_reviews_coder_idTousers?.name || '',
    prompt: row.prompt || '',
    aiSummaryNotes: row.ai_summary_notes || '',
    sourceFiles: parseJsonArray(row.source_files),
    requirementIds: parseJsonArray(row.requirement_ids),
    reviewerId: row.reviewer_id ? String(row.reviewer_id) : '',
    reviewerName: row.users_rd_code_reviews_reviewer_idTousers?.name || '',
    status: normalizeCodeReviewStatus(row.status),
    evaluationResult: row.evaluation_result || '',
    conversationFolder: row.conversation_folder || '',
    createdBy: row.created_by ? String(row.created_by) : '',
    createdByName: row.users_rd_code_reviews_created_byTousers?.name || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

export const getCodeReviews = async ({ q = '', status = '' } = {}, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const where = {};
    const keyword = String(q || '').trim();
    if (keyword) {
        where.OR = [
            { requirement: { contains: keyword } },
            { prompt: { contains: keyword } },
            { ai_summary_notes: { contains: keyword } },
            { conversation_folder: { contains: keyword } }
        ];
    }
    const normalizedStatus = normalizeCodeReviewStatus(status);
    if (status && ['pending', 'pass', 'rejected'].includes(normalizedStatus)) {
        where.status = normalizedStatus;
    }

    const rows = await prisma.rd_code_reviews.findMany({
        where: {
            ...where,
            users_rd_code_reviews_created_byTousers: { tenant_id: tid }
        },
        include: {
            users_rd_code_reviews_coder_idTousers: { select: { name: true } },
            users_rd_code_reviews_reviewer_idTousers: { select: { name: true } },
            users_rd_code_reviews_created_byTousers: { select: { name: true } }
        },
        orderBy: { updated_at: 'desc' }
    });
    return rows.map(mapCodeReview);
};

export const getCodeReviewOptions = async (tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const [members, requirements] = await Promise.all([
        prisma.users.findMany({
            where: { tenant_id: tid },
            select: {
                id: true,
                name: true,
                avatar_url: true,
                title: true
            },
            orderBy: { name: 'asc' }
        }),
        prisma.product_requirements.findMany({
            select: {
                id: true,
                title: true,
                priority: true,
                status: true,
                source: true,
                product_manager_id: true,
                product_line_ids: true,
                customer_ids: true,
                expected_delivery_date: true
            },
            where: {
                status: { not: 'Cancelled' },
                tenant_id: tid
            },
            orderBy: { updated_at: 'desc' }
        })
    ]);
    const tenantMemberIds = new Set((Array.isArray(members) ? members : []).map((m) => Number(m.id)).filter((id) => Number.isFinite(id)));
    const scopedRequirements = (Array.isArray(requirements) ? requirements : []).filter((item) => {
        const pmId = item.product_manager_id != null ? Number(item.product_manager_id) : null;
        const createdBy = item.created_by != null ? Number(item.created_by) : null;
        if (pmId != null && tenantMemberIds.has(pmId)) return true;
        if (createdBy != null && tenantMemberIds.has(createdBy)) return true;
        return false;
    });

    const safeRequirements = scopedRequirements;
    const managerIds = Array.from(new Set(
        safeRequirements
            .map((item) => item.product_manager_id)
            .filter((id) => id !== null && id !== undefined)
            .map((id) => Number(id))
            .filter((id) => Number.isFinite(id))
    ));
    const productLineIds = Array.from(new Set(
        safeRequirements.flatMap((item) => parseJsonArray(item.product_line_ids))
    ));
    const customerIds = Array.from(new Set(
        safeRequirements.flatMap((item) => parseJsonArray(item.customer_ids))
            .map((id) => String(id))
            .filter(Boolean)
    ));

    const [managerRows, productLineRows, customerRows] = await Promise.all([
        managerIds.length > 0
            ? prisma.users.findMany({
                where: { id: { in: managerIds }, tenant_id: tid },
                select: { id: true, name: true }
            })
            : Promise.resolve([]),
        productLineIds.length > 0
            ? prisma.product_lines.findMany({
                where: { id: { in: productLineIds }, tenant_id: tid },
                select: { id: true, name: true }
            })
            : Promise.resolve([]),
        customerIds.length > 0
            ? prisma.customers.findMany({
                where: {
                    id: { in: customerIds.map((id) => Number(id)).filter((id) => Number.isFinite(id)) },
                    tenant_id: tid
                },
                select: { id: true, company_name: true, short_name: true }
            })
            : Promise.resolve([])
    ]);

    const managerNameMap = Object.fromEntries((Array.isArray(managerRows) ? managerRows : []).map((row) => [String(row.id), row.name || '']));
    const productLineNameMap = Object.fromEntries((Array.isArray(productLineRows) ? productLineRows : []).map((row) => [String(row.id), row.name || '']));
    const customerNameMap = Object.fromEntries((Array.isArray(customerRows) ? customerRows : []).map((row) => [String(row.id), row.short_name || row.company_name || '']));

    return {
        members: (Array.isArray(members) ? members : []).map((item) => ({
            id: String(item.id),
            name: item.name || '',
            avatarUrl: item.avatar_url || '',
            title: item.title || ''
        })),
        requirements: safeRequirements.map((item) => {
            const itemProductLineIds = parseJsonArray(item.product_line_ids);
            const itemCustomerIds = parseJsonArray(item.customer_ids);
            const managerKey = item.product_manager_id !== null && item.product_manager_id !== undefined
                ? String(item.product_manager_id)
                : '';
            return {
            id: String(item.id),
            title: item.title || '',
            priority: item.priority || 'Medium',
            status: denormalizeStatus(item.status || 'New'),
            source: item.source || 'Internal',
            productManagerId: managerKey || null,
            productManagerName: managerKey ? (managerNameMap[managerKey] || null) : null,
            productLineIds: itemProductLineIds,
            productLineNames: itemProductLineIds.map((id) => productLineNameMap[String(id)] || '').filter(Boolean),
            customerIds: itemCustomerIds,
            customerNames: itemCustomerIds.map((id) => customerNameMap[String(id)] || '').filter(Boolean),
            expectedDeliveryDate: item.expected_delivery_date ? new Date(item.expected_delivery_date).toISOString().split('T')[0] : undefined
        };
        })
    };
};

export const createCodeReview = async (userId, userName, ipAddress, payload = {}, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const requirement = String(payload.requirement || '').trim();
    if (!requirement) throw new Error('Requirement is required');
    const actorUserId = userId ? parseInt(userId, 10) : null;
    if (!actorUserId) throw new Error('Unauthorized');
    const actor = await prisma.users.findFirst({
        where: { id: actorUserId, tenant_id: tid },
        select: { id: true }
    });
    if (!actor) throw new Error('Unauthorized');

    const row = await prisma.rd_code_reviews.create({
        data: {
            requirement,
            coder_id: payload.coderId ? parseInt(payload.coderId, 10) : null,
            prompt: payload.prompt || '',
            ai_summary_notes: payload.aiSummaryNotes || '',
            source_files: normalizeSourceFiles(payload.sourceFiles),
            requirement_ids: normalizeRequirementIds(payload.requirementIds),
            reviewer_id: payload.reviewerId ? parseInt(payload.reviewerId, 10) : null,
            status: normalizeCodeReviewStatus(payload.status),
            evaluation_result: payload.evaluationResult || '',
            conversation_folder: payload.conversationFolder || '',
            created_by: actorUserId
        },
        include: {
            users_rd_code_reviews_coder_idTousers: { select: { name: true } },
            users_rd_code_reviews_reviewer_idTousers: { select: { name: true } },
            users_rd_code_reviews_created_byTousers: { select: { name: true } }
        }
    });

    await logAction(userId, userName, 'CREATE', 'RDCodeReview', String(row.id), `Created code review: ${requirement}`, ipAddress, tid);
    return mapCodeReview(row);
};

export const updateCodeReview = async (id, userId, userName, ipAddress, payload = {}, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const reviewId = Number.parseInt(String(id), 10);
    if (Number.isNaN(reviewId)) throw new Error('Invalid code review id');

    const existing = await prisma.rd_code_reviews.findFirst({
        where: { id: reviewId, users_rd_code_reviews_created_byTousers: { tenant_id: tid } }
    });
    if (!existing) throw new Error('Code review not found');

    const updateData = {
        requirement: payload.requirement !== undefined ? String(payload.requirement || '').trim() : existing.requirement,
        coder_id: payload.coderId !== undefined ? (payload.coderId ? parseInt(payload.coderId, 10) : null) : existing.coder_id,
        prompt: payload.prompt !== undefined ? (payload.prompt || '') : existing.prompt,
        ai_summary_notes: payload.aiSummaryNotes !== undefined ? (payload.aiSummaryNotes || '') : existing.ai_summary_notes,
        source_files: payload.sourceFiles !== undefined ? normalizeSourceFiles(payload.sourceFiles) : existing.source_files,
        requirement_ids: payload.requirementIds !== undefined ? normalizeRequirementIds(payload.requirementIds) : existing.requirement_ids,
        reviewer_id: payload.reviewerId !== undefined ? (payload.reviewerId ? parseInt(payload.reviewerId, 10) : null) : existing.reviewer_id,
        status: payload.status !== undefined ? normalizeCodeReviewStatus(payload.status) : existing.status,
        evaluation_result: payload.evaluationResult !== undefined ? (payload.evaluationResult || '') : existing.evaluation_result,
        conversation_folder: payload.conversationFolder !== undefined ? (payload.conversationFolder || '') : existing.conversation_folder,
        updated_at: new Date()
    };

    if (!updateData.requirement) throw new Error('Requirement is required');

    const row = await prisma.rd_code_reviews.update({
        where: { id: reviewId },
        data: updateData,
        include: {
            users_rd_code_reviews_coder_idTousers: { select: { name: true } },
            users_rd_code_reviews_reviewer_idTousers: { select: { name: true } },
            users_rd_code_reviews_created_byTousers: { select: { name: true } }
        }
    });

    await logAction(userId, userName, 'UPDATE', 'RDCodeReview', String(reviewId), `Updated code review`, ipAddress, tid);
    return mapCodeReview(row);
};

export const getProjectRequirements = async (userId, isFullAccess, projectId, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const hasAccess = await checkProjectAccess(projectId, userId, isFullAccess, tenantId);
    if (!hasAccess) throw new Error('Unauthorized');

    const project = await prisma.rd_projects.findUnique({
        where: { id: projectId },
        select: { product_line_id: true }
    });
    if (!project?.product_line_id) return [];

    const productLineId = project.product_line_id;
    const jsonVal = JSON.stringify(productLineId);
    const requirements = await prisma.$queryRawUnsafe(
        `SELECT DISTINCT pr.*, u.name AS product_manager_name
         FROM product_requirements pr
         LEFT JOIN users u ON pr.product_manager_id = u.id
         WHERE pr.tenant_id = ?
           AND (
             JSON_CONTAINS(
                 CASE
                   WHEN JSON_TYPE(pr.product_line_ids) = 'ARRAY' THEN pr.product_line_ids
                   WHEN JSON_TYPE(pr.product_line_ids) = 'STRING' THEN CAST(JSON_UNQUOTE(pr.product_line_ids) AS JSON)
                   ELSE JSON_ARRAY()
                 END, ?)
              OR pr.roadmap_id IN (
                SELECT id FROM product_roadmaps WHERE product_line_id = ? AND tenant_id = ?
              )
           )
         ORDER BY pr.updated_at DESC`,
        tid,
        jsonVal,
        productLineId,
        tid
    );

    return requirements.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description,
        priority: r.priority,
        status: r.status,
        source: r.source,
        expectedDeliveryDate: r.expected_delivery_date,
        productManagerId: r.product_manager_id,
        productManagerName: r.product_manager_name,
        requirementField: r.requirement_field,
        productLineIds: parseJsonArray(r.product_line_ids),
        customerIds: parseJsonArray(r.customer_ids),
        iterationIds: parseJsonArray(r.iteration_ids),
        featureIds: parseJsonArray(r.feature_ids),
        createdBy: r.created_by,
        updatedBy: r.updated_by,
        createdAt: r.created_at,
        updatedAt: r.updated_at
    }));
};

export const getChildTasks = async (userId, isFullAccess, taskId, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    const parentTask = await prisma.rd_tasks.findUnique({
        where: { id: taskId, tenant_id: tid },
        select: { id: true, project_id: true }
    });
    if (!parentTask) throw new Error('Task not found');

    const hasAccess = await checkTaskAccess(parentTask.id, parentTask.project_id, userId, isFullAccess, tenantId);
    if (!hasAccess) throw new Error('Unauthorized');

    const children = await prisma.rd_tasks.findMany({
        where: { parent_id: taskId, tenant_id: tid },
        include: {
            users_rd_tasks_assigned_toTousers: { select: { name: true } },
            rd_task_agent_assignee: { select: { agent_type: true, agent_name: true } },
            blocked_by_task: { select: { id: true, title: true, status: true } },
            parent_task: { select: { id: true, title: true } },
            _count: { select: { child_tasks: true, rd_task_followups: true } }
        },
        orderBy: { created_at: 'asc' }
    });
    return children.map((t) => mapTask(t));
};
