/**
 * Prod issue automation: settings, error reports, stack fingerprint, dedup, preprocess & create ticket.
 * Aligns with document-prd/modules/prod-issue-automation/028_internal_prod_issue_automation_technical_design.md
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import prisma from '../../utils/prisma.js';
import { TENANT_TICKET_SETTINGS_FIELD_KEYS, TENANT_TICKET_SETTINGS_FIELD_SET } from '../settings/tenantTicketSettingsColumns.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
import * as ticketService from '../tickets/ticket.service.js';
import feishuGroupService from '../feishu/feishu.group.service.js';

// Cron: scheduleCron('*/5 * * * *', ...) - 每5分钟预处理错误报告
// Workday check: isWorkday() - 工作日优先处理

const SETTING_KEYS = {
  enabled: 'ticket_automation_enabled',
  defaultCustomerId: 'ticket_automation_default_customer_id',
  defaultAssigneeId: 'ticket_automation_default_assignee_id',
  dedupWindowMinutes: 'ticket_automation_dedup_window_minutes',
  frequencyThreshold: 'ticket_automation_frequency_threshold',
  systemUserId: 'ticket_automation_system_user_id',
  pollIntervalMinutes: 'ticket_automation_poll_interval_minutes',
  /** 权限拒绝审计联动：系统日志 / 飞书 / 建单拉群（见 accessPermissionDenialAutomation.service.js） */
  accessDenialAutomationEnabled: 'access_denial_automation_enabled',
  accessDenialSystemLogEnabled: 'access_denial_system_log_enabled',
  accessDenialFeishuChatId: 'access_denial_feishu_chat_id',
  accessDenialCreateTicketAndGroup: 'access_denial_create_ticket_and_group',
  accessDenialCooldownSeconds: 'access_denial_cooldown_seconds',
  /** JSON array of user ids, e.g. [1,2] — used when a module has no per-module watchers */
  globalWatcherUserIds: 'ticket_automation_global_watcher_user_ids'
};

const DEFAULT_POLL_INTERVAL_MINUTES = 5;
const RAW_MESSAGE_SUMMARY_LENGTH = 512;
const SENSITIVE_PATTERN = /(password|token|authorization|apikey|secret)\s*[:=]\s*[\w-]+/gi;
const requireTenantId = (tenantId) => {
  const normalized = String(tenantId || '').trim();
  if (!normalized) {
    const err = new Error('Tenant context is required');
    err.code = 'TENANT_REQUIRED';
    throw err;
  }
  return normalized;
};

/** Path prefix → module_id; aligned with client first-level menu (firstLevelMenuModules). Longer prefixes first. */
const PATH_TO_MODULE = [
  { prefix: '/api/tickets', module: 'tickets' },
  { prefix: '/api/customers', module: 'customers' },
  { prefix: '/api/rd-projects', module: 'rdproject' },
  { prefix: '/api/cloud-sp-bill', module: 'cloud-sp-bill' },
  { prefix: '/api/settings', module: 'settings' },
  { prefix: '/api/email', module: 'email' },
  { prefix: '/api/expenses', module: 'expense' },
  { prefix: '/api/recruitment', module: 'recruitment' },
  { prefix: '/hr-okr', module: 'okr' },
  { prefix: '/hr/okr', module: 'okr' },
  { prefix: '/technical-center', module: 'technical-center' },
  { prefix: '/skill-marketplace', module: 'skill-marketplace' },
  { prefix: '/system-logs', module: 'system-logs' },
  { prefix: '/salesprojects', module: 'salesprojects' },
  { prefix: '/rdprojects', module: 'rdproject' },
  { prefix: '/email', module: 'email' },
  { prefix: '/expense', module: 'expense' },
  { prefix: '/tickets', module: 'tickets' },
  { prefix: '/customers', module: 'customers' },
  { prefix: '/sales', module: 'sales' },
  { prefix: '/product', module: 'product' },
  { prefix: '/qa', module: 'qa' },
  { prefix: '/knowledge', module: 'knowledge' },
  { prefix: '/recruitment', module: 'recruitment' },
  { prefix: '/hr', module: 'hr' },
  { prefix: '/members', module: 'members' },
  { prefix: '/home', module: 'home' },
  { prefix: '/dashboard', module: 'dashboard' },
  { prefix: '/api/audit', module: 'access-control' }
];

function normalizePathForModuleLookup(pathOrUrl) {
  if (!pathOrUrl) return '';
  const raw = String(pathOrUrl).split('?')[0].trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) {
    try {
      return new URL(raw).pathname || '';
    } catch {
      return raw;
    }
  }
  return raw;
}

function pathToModuleId(pathOrUrl) {
  const path = normalizePathForModuleLookup(pathOrUrl);
  if (!path) return null;
  for (const { prefix, module } of PATH_TO_MODULE) {
    if (path.startsWith(prefix)) return module;
  }
  return null;
}

function redact(text) {
  if (text == null || typeof text !== 'string') return text;
  return text.replace(SENSITIVE_PATTERN, (m) => m.replace(/[\w-]+$/, '***REDACTED***'));
}

/** Prisma error_reports.ticket_id 为 Int，需保证写入为数字 */
function toTicketIdInt(v) {
  if (v == null) return null;
  const n = parseInt(String(v), 10);
  return Number.isNaN(n) ? null : n;
}

/** 本模块所有日志统一此前缀，筛选可 grep: prod_issue_automation；输出目录与飞书日志一致（项目根下的 logs/） */
const LOG_PREFIX = '[prod_issue_automation]';
const LOG_FILE_NAME = 'prod_issue_automation.log';
const LOGS_DIR = path.resolve(__dirname, '../../../logs');

function getLogFilePath() {
  try {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
  } catch {
    // ignore
  }
  return path.join(LOGS_DIR, LOG_FILE_NAME);
}

/** 输出到控制台并追加到 prod_issue_automation.log（同步写入保证落盘） */
function log(...args) {
  const line = [LOG_PREFIX, ...args].map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
  console.warn(LOG_PREFIX, ...args);
  try {
    fs.appendFileSync(getLogFilePath(), `${new Date().toISOString()} ${line}\n`);
  } catch (e) {
    console.warn(LOG_PREFIX, 'log file write failed:', e?.message);
  }
}

/** @type {typeof log & { error: typeof console.error }} */
const logger = {
  ...{ log },
  error: (...args) => {
    log('ERROR:', ...args);
    console.error(LOG_PREFIX, ...args);
  }
};
logger.error = (...args) => logger.error(...args);

/**
 * Fingerprint for dedup/aggregation: same module + same message first line = same fingerprint (duplicate).
 * Only the first line of the message is used; line endings are normalized so identical errors get the same fingerprint.
 */
export function computeStackFingerprint(stackTrace, rawMessage, pathOrUrl, _source = 'server', moduleId = null) {
  const normalized = rawMessage ? String(rawMessage).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim() : '';
  const firstLine = normalized ? normalized.split('\n')[0].trim() : '';
  const modulePart = (moduleId != null && moduleId !== '') ? String(moduleId).trim() : '';
  const input = (modulePart + '\n' + firstLine) || 'no-message';
  return crypto.createHash('sha256').update(input).digest('hex').slice(0, 64);
}

async function getSetting(key, defaultValue = null, tenantId) {
  if (!tenantId) return defaultValue;
  if (TENANT_TICKET_SETTINGS_FIELD_SET.has(key)) {
    const row = await prisma.tenant_ticket_settings.findUnique({
      where: { tenant_id: tenantId },
      select: { [key]: true }
    });
    if (!row) return defaultValue;
    const v = row[key];
    return v == null || String(v) === '' ? defaultValue : v;
  }
  const row = await prisma.system_settings.findUnique({
    where: { tenant_id: tenantId },
    select: { [key]: true }
  });
  if (!row) return defaultValue;
  const v = row[key];
  return v == null || String(v) === '' ? defaultValue : v;
}

function parseGlobalWatcherUserIds(raw) {
  if (raw == null || raw === '') return [];
  if (typeof raw !== 'string') return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return [...new Set(arr.map((x) => parseInt(x, 10)).filter((n) => Number.isFinite(n) && n > 0))];
  } catch {
    return [];
  }
}

async function setSetting(key, value, tenantId) {
  if (!tenantId) throw new Error('tenantId required');
  const s = String(value);
  if (TENANT_TICKET_SETTINGS_FIELD_SET.has(key)) {
    await prisma.tenant_ticket_settings.upsert({
      where: { tenant_id: tenantId },
      update: { [key]: s },
      create: { tenant_id: tenantId, [key]: s }
    });
    return;
  }
  await prisma.system_settings.upsert({
    where: { tenant_id: tenantId },
    update: { [key]: s },
    create: { tenant_id: tenantId, [key]: s }
  });
}

export async function getSettings(tenantId) {
  const tid = tenantId;
  const [ticketRow, row] = await Promise.all([
    prisma.tenant_ticket_settings.findUnique({ where: { tenant_id: tid } }),
    prisma.system_settings.findUnique({ where: { tenant_id: tid } })
  ]);
  const map = {};
  if (ticketRow) {
    for (const k of TENANT_TICKET_SETTINGS_FIELD_KEYS) {
      const v = ticketRow[k];
      if (v != null && String(v) !== '') map[k] = v;
    }
  }
  if (row) {
    for (const k of Object.values(SETTING_KEYS)) {
      if (TENANT_TICKET_SETTINGS_FIELD_SET.has(k)) continue;
      const v = row[k];
      if (v != null && String(v) !== '') map[k] = v;
    }
  }

  const watchers = await prisma.ticket_automation_module_watchers.findMany({
    orderBy: [{ module_id: 'asc' }, { user_id: 'asc' }]
  });
  const moduleWatchers = {};
  for (const w of watchers) {
    if (!moduleWatchers[w.module_id]) moduleWatchers[w.module_id] = [];
    moduleWatchers[w.module_id].push(w.user_id);
  }

  const skills = await prisma.ticket_automation_skills.findMany({
    where: { ...(tid && { tenant_id: tid }) },
    orderBy: { sort_order: 'asc' }
  });

  return {
    enabled: map[SETTING_KEYS.enabled] === 'true',
    defaultCustomerId: map[SETTING_KEYS.defaultCustomerId] || null,
    defaultAssigneeId: map[SETTING_KEYS.defaultAssigneeId] || null,
    dedupWindowMinutes: parseInt(map[SETTING_KEYS.dedupWindowMinutes], 10) || 60,
    frequencyThreshold: parseInt(map[SETTING_KEYS.frequencyThreshold], 10) || 5,
    pollIntervalMinutes: parseInt(map[SETTING_KEYS.pollIntervalMinutes], 10) || DEFAULT_POLL_INTERVAL_MINUTES,
    systemUserId: map[SETTING_KEYS.systemUserId] || null,
    accessDenialAutomationEnabled: map[SETTING_KEYS.accessDenialAutomationEnabled] === 'true',
    accessDenialSystemLogEnabled: map[SETTING_KEYS.accessDenialSystemLogEnabled] === 'true',
    accessDenialFeishuChatId: map[SETTING_KEYS.accessDenialFeishuChatId] || '',
    accessDenialCreateTicketAndGroup: map[SETTING_KEYS.accessDenialCreateTicketAndGroup] === 'true',
    accessDenialCooldownSeconds: Math.max(30, parseInt(map[SETTING_KEYS.accessDenialCooldownSeconds], 10) || 300),
    globalWatcherIds: parseGlobalWatcherUserIds(map[SETTING_KEYS.globalWatcherUserIds]),
    moduleWatchers,
    skills: skills.map((s) => ({
      id: s.id,
      title: s.title,
      content: s.content,
      sortOrder: s.sort_order
    }))
  };
}

export async function putSettings(data, tenantId) {
  if (data.enabled !== undefined) await setSetting(SETTING_KEYS.enabled, data.enabled ? 'true' : 'false', tenantId);
  if (data.defaultCustomerId !== undefined) await setSetting(SETTING_KEYS.defaultCustomerId, String(data.defaultCustomerId), tenantId);
  if (data.defaultAssigneeId !== undefined) await setSetting(SETTING_KEYS.defaultAssigneeId, String(data.defaultAssigneeId), tenantId);
  if (data.dedupWindowMinutes !== undefined) await setSetting(SETTING_KEYS.dedupWindowMinutes, String(data.dedupWindowMinutes), tenantId);
  if (data.frequencyThreshold !== undefined) await setSetting(SETTING_KEYS.frequencyThreshold, String(data.frequencyThreshold), tenantId);
  if (data.pollIntervalMinutes !== undefined) await setSetting(SETTING_KEYS.pollIntervalMinutes, String(data.pollIntervalMinutes), tenantId);
  if (data.systemUserId !== undefined) await setSetting(SETTING_KEYS.systemUserId, String(data.systemUserId), tenantId);
  if (data.globalWatcherIds !== undefined) {
    const ids = Array.isArray(data.globalWatcherIds)
      ? [...new Set(data.globalWatcherIds.map((x) => parseInt(x, 10)).filter((n) => Number.isFinite(n) && n > 0))]
      : [];
    await setSetting(SETTING_KEYS.globalWatcherUserIds, JSON.stringify(ids), tenantId);
  }
  if (data.accessDenialAutomationEnabled !== undefined) {
    await setSetting(SETTING_KEYS.accessDenialAutomationEnabled, data.accessDenialAutomationEnabled ? 'true' : 'false', tenantId);
  }
  if (data.accessDenialSystemLogEnabled !== undefined) {
    await setSetting(SETTING_KEYS.accessDenialSystemLogEnabled, data.accessDenialSystemLogEnabled ? 'true' : 'false', tenantId);
  }
  if (data.accessDenialFeishuChatId !== undefined) {
    await setSetting(SETTING_KEYS.accessDenialFeishuChatId, String(data.accessDenialFeishuChatId ?? ''), tenantId);
  }
  if (data.accessDenialCreateTicketAndGroup !== undefined) {
    await setSetting(SETTING_KEYS.accessDenialCreateTicketAndGroup, data.accessDenialCreateTicketAndGroup ? 'true' : 'false', tenantId);
  }
  if (data.accessDenialCooldownSeconds !== undefined) {
    await setSetting(SETTING_KEYS.accessDenialCooldownSeconds, String(data.accessDenialCooldownSeconds), tenantId);
  }

  if (data.moduleWatchers && typeof data.moduleWatchers === 'object') {
    await prisma.ticket_automation_module_watchers.deleteMany({});
    const rows = [];
    for (const [moduleId, userIds] of Object.entries(data.moduleWatchers)) {
      if (!Array.isArray(userIds)) continue;
      for (const uid of userIds) {
        const id = parseInt(uid, 10);
        if (Number.isFinite(id) && id > 0) rows.push({ module_id: moduleId, user_id: id });
      }
    }
    if (rows.length) await prisma.ticket_automation_module_watchers.createMany({ data: rows });
  }

  if (Array.isArray(data.skills)) {
    for (const s of data.skills) {
      if (s.id) {
        await prisma.ticket_automation_skills.update({
          where: { id: s.id },
          data: { title: s.title, content: s.content ?? '', sort_order: s.sortOrder ?? 0 }
        });
      } else {
        await prisma.ticket_automation_skills.create({
          data: { title: s.title, content: s.content ?? '', sort_order: s.sortOrder ?? 0 }
        });
      }
    }
  }

  return getSettings(tenantId);
}

// --- Skills CRUD ---
export async function getSkills(tenantId = null) {
  const tid = tenantId ? String(tenantId) : null;
  const where = tid ? { tenant_id: tid } : {};
  const list = await prisma.ticket_automation_skills.findMany({
    where,
    orderBy: { sort_order: 'asc' }
  });
  return list.map((s) => ({ id: s.id, title: s.title, content: s.content, sortOrder: s.sort_order }));
}

export async function createSkill(data, tenantId = null) {
  const tid = tenantId ? String(tenantId) : null;
  const created = await prisma.ticket_automation_skills.create({
    data: { title: data.title, content: data.content ?? '', sort_order: data.sortOrder ?? 0, ...(tid && { tenant_id: tid }) }
  });
  return { id: created.id, title: created.title, content: created.content, sortOrder: created.sort_order };
}

export async function updateSkill(id, data, tenantId = null) {
  const tid = tenantId ? String(tenantId) : null;
  const where = tid ? { id: parseInt(id), tenant_id: tid } : { id: parseInt(id) };
  const updated = await prisma.ticket_automation_skills.update({
    where,
    data: {
      ...(data.title !== undefined && { title: data.title }),
      ...(data.content !== undefined && { content: data.content }),
      ...(data.sortOrder !== undefined && { sort_order: data.sortOrder })
    }
  });
  return { id: updated.id, title: updated.title, content: updated.content, sortOrder: updated.sort_order };
}

export async function deleteSkill(id, tenantId = null) {
  const tid = tenantId ? String(tenantId) : null;
  const where = tid ? { id: parseInt(id), tenant_id: tid } : { id: parseInt(id) };
  await prisma.ticket_automation_skills.delete({ where });
  return { success: true };
}

// --- Report: create (client or server) ---
export async function createReport(payload, reqContext = {}) {
  const tenantId = payload.tenant_id ?? reqContext?.tenantId ?? null;
  if (!tenantId) return;

  const source = payload.source === 'server' ? 'server' : 'client';
  const rawMessage = redact(payload.message || payload.rawMessage || '');
  const stackTrace = redact((payload.stack || payload.stack_trace || '').slice(0, 4000));
  const pathOrUrl = (payload.path_or_url || payload.url || reqContext.path || '').slice(0, 1024);
  const method = (payload.method || reqContext.method || '').slice(0, 16);
  const userId = payload.user_id ?? reqContext.userId ?? null;
  const moduleId = payload.module || pathToModuleId(pathOrUrl) || null;

  const stackFingerprint = computeStackFingerprint(stackTrace, rawMessage, pathOrUrl, source, moduleId);

  const existingWhere = {
    stack_fingerprint: stackFingerprint,
    created_at: {
      gte: new Date(Date.now() - (await getDedupWindowMs()))
    },
    ...(tenantId && { tenant_id: String(tenantId) })
  };
  const existing = await prisma.error_reports.findFirst({
    where: existingWhere,
    orderBy: { created_at: 'desc' }
  });

  if (existing && existing.ticket_id != null) {
    await prisma.error_reports.updateMany({
      where: { id: existing.id },
      data: { occurrence_count: { increment: 1 } }
    });
    const newRow = await prisma.error_reports.create({
      data: {
        source,
        raw_message: rawMessage.slice(0, 16 * 1024 * 1024 - 1),
        stack_trace: stackTrace.slice(0, 16 * 1024 * 1024 - 1),
        stack_fingerprint: stackFingerprint,
        module_id: moduleId,
        path_or_url: pathOrUrl || null,
        method: method || null,
        user_id: userId ? String(userId) : null,
        created_at: new Date(),
        occurrence_count: 1,
        request_id: payload.request_id || null,
        status: 'deduped',
        ticket_id: toTicketIdInt(existing.ticket_id),
        tenant_id: tenantId ? String(tenantId) : null
      }
    });
    return { id: Number(newRow.id), status: 'deduped', ticketId: existing.ticket_id };
  }

  const row = await prisma.error_reports.create({
    data: {
      source,
      raw_message: rawMessage.slice(0, 16 * 1024 * 1024 - 1),
      stack_trace: stackTrace.slice(0, 16 * 1024 * 1024 - 1),
      stack_fingerprint: stackFingerprint,
      module_id: moduleId,
      path_or_url: pathOrUrl || null,
      method: method || null,
      user_id: userId ? String(userId) : null,
      created_at: new Date(),
      occurrence_count: 1,
      request_id: payload.request_id || null,
      status: 'pending',
      tenant_id: tenantId ? String(tenantId) : null
    }
  });
  return { id: Number(row.id), status: 'pending' };
}

async function getDedupWindowMs() {
  let mins = 60;
  try {
    mins = parseInt(await getSetting(SETTING_KEYS.dedupWindowMinutes, '60', null), 10) || 60;
  } catch (e) {
    if (e?.code !== 'TENANT_REQUIRED') throw e;
  }
  return mins * 60 * 1000;
}

async function getDedupWindowMsWithTenant(tenantId) {
  let mins = 60;
  try {
    mins = parseInt(await getSetting(SETTING_KEYS.dedupWindowMinutes, '60', tenantId), 10) || 60;
  } catch (e) {
    if (e?.code !== 'TENANT_REQUIRED') throw e;
  }
  return mins * 60 * 1000;
}

/** Server-side capture: call from errorHandler (non-blocking). */
export function captureServerError(err, req) {
  const path = req?.originalUrl || req?.url || '';
  const method = req?.method || '';
  const userId = req?.user?.id ?? null;
  setImmediate(() => {
    createReport(
      {
        source: 'server',
        message: err?.message || 'Unknown error',
        stack: err?.stack,
        path_or_url: path,
        method,
        user_id: userId ? String(userId) : null
      },
      { path, method, userId }
    ).catch((e) => log('captureServerError write failed:', e?.message));
  });
}

/** Cron/后台任务异常上报到系统日志（无 req 时使用，非阻塞）. context 可含 reportId、ticketId、stage 等便于排查 */
export function captureCronError(err, context = {}) {
  const path = context.path || '[cron]prod_issue_automation/runPreprocessCycle';
  const method = 'CRON';
  const parts = [err?.message || 'Unknown error'];
  if (context.reportId != null) parts.push(`reportId=${context.reportId}`);
  if (context.ticketId != null) parts.push(`ticketId=${context.ticketId}`);
  if (context.stage) parts.push(`stage=${context.stage}`);
  const message = parts.join(' ');
  setImmediate(() => {
    createReport(
      { source: 'server', message, stack: err?.stack, path_or_url: path, method },
      { path, method, tenantId: context.tenantId }
    ).catch((e) => log('captureCronError write failed:', e?.message));
  });
}

// --- Reports list & detail (admin) ---
export async function listReports(params = {}) {
  const tid = requireTenantId(params.tenantId);
  const page = Math.max(1, parseInt(params.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(params.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [tenantUsers, tenantTickets] = await Promise.all([
    prisma.users.findMany({ where: { tenant_id: tid }, select: { id: true } }),
    prisma.tickets.findMany({ where: { tenant_id: tid }, select: { id: true } })
  ]);
  const tenantUserIds = tenantUsers.map((u) => String(u.id));
  const tenantTicketIds = tenantTickets.map((t) => Number(t.id)).filter((n) => Number.isFinite(n));
  const visibility = {
    OR: [
      { user_id: { in: tenantUserIds.length > 0 ? tenantUserIds : ['-1'] } },
      { ticket_id: { in: tenantTicketIds.length > 0 ? tenantTicketIds : [-1] } }
    ]
  };
  const where = { AND: [visibility] };
  if (params.source) where.source = params.source;
  if (params.module) where.module_id = params.module;
  if (params.status) where.status = params.status;
  if (params.from) where.created_at = { ...where.created_at, gte: new Date(params.from) };
  if (params.to) where.created_at = { ...where.created_at, lte: new Date(params.to) };
  if (params.q) {
    where.AND.push({
      OR: [
        { raw_message: { contains: params.q } },
        { stack_trace: { contains: params.q } }
      ]
    });
  }

  const [items, total] = await Promise.all([
    prisma.error_reports.findMany({
      where: { ...where, tenant_id: tid },
      orderBy: { created_at: 'desc' },
      skip,
      take: limit,
      select: {
        id: true,
        source: true,
        module_id: true,
        raw_message: true,
        status: true,
        ticket_id: true,
        created_at: true,
        path_or_url: true,
        occurrence_count: true,
        user_id: true
      }
    }),
    prisma.error_reports.count({ where: { ...where, tenant_id: tid } })
  ]);

  // 批量查询用户信息，避免 N+1
  const userIds = [...new Set(items.map((r) => r.user_id).filter(Boolean).map((id) => parseInt(id, 10)).filter((n) => !isNaN(n)))];
  const usersMap = new Map();
  if (userIds.length > 0) {
    const users = await prisma.users.findMany({
      where: { id: { in: userIds }, tenant_id: tid },
      select: { id: true, name: true, email: true, avatar_url: true }
    }).catch(() => []);
    users.forEach((u) => usersMap.set(u.id, u));
  }

  return {
    items: items.map((r) => {
      const uid = r.user_id ? parseInt(r.user_id, 10) : NaN;
      const u = !isNaN(uid) ? usersMap.get(uid) : null;
      return {
        id: Number(r.id),
        source: r.source,
        module_id: r.module_id,
        raw_message_summary: (r.raw_message || '').slice(0, RAW_MESSAGE_SUMMARY_LENGTH),
        status: r.status,
        ticket_id: r.ticket_id,
        created_at: r.created_at,
        path_or_url: r.path_or_url,
        occurrence_count: r.occurrence_count ?? 1,
        user_id: r.user_id ?? null,
        user_name: u?.name ?? null,
        user_email: u?.email ?? null,
        user_avatar_url: u?.avatar_url ?? null
      };
    }),
    total,
    page,
    limit
  };
}

export async function getReportById(id, tenantId = null) {
  const tid = requireTenantId(tenantId);
  const [tenantUsers, tenantTickets] = await Promise.all([
    prisma.users.findMany({ where: { tenant_id: tid }, select: { id: true } }),
    prisma.tickets.findMany({ where: { tenant_id: tid }, select: { id: true } })
  ]);
  const tenantUserIds = tenantUsers.map((u) => String(u.id));
  const tenantTicketIds = tenantTickets.map((t) => Number(t.id)).filter((n) => Number.isFinite(n));
  const r = await prisma.error_reports.findFirst({
    where: {
      id: BigInt(id),
      OR: [
        { user_id: { in: tenantUserIds.length > 0 ? tenantUserIds : ['-1'] } },
        { ticket_id: { in: tenantTicketIds.length > 0 ? tenantTicketIds : [-1] } }
      ]
    }
  });
  if (!r) return null;

  let user_name = null;
  let user_email = null;
  let user_avatar_url = null;
  if (r.user_id) {
    const uid = parseInt(r.user_id, 10);
    if (!isNaN(uid)) {
      const u = await prisma.users.findUnique({
        where: { id: uid },
        select: { name: true, email: true, avatar_url: true }
      }).catch(() => null);
      if (u) {
        user_name = u.name ?? null;
        user_email = u.email ?? null;
        user_avatar_url = u.avatar_url ?? null;
      }
    }
  }

  return {
    id: Number(r.id),
    source: r.source,
    raw_message: r.raw_message,
    stack_trace: r.stack_trace,
    stack_fingerprint: r.stack_fingerprint,
    module_id: r.module_id,
    path_or_url: r.path_or_url,
    method: r.method,
    user_id: r.user_id,
    user_name,
    user_email,
    user_avatar_url,
    created_at: r.created_at,
    preprocessed_at: r.preprocessed_at,
    ticket_id: r.ticket_id,
    occurrence_count: r.occurrence_count ?? 1,
    request_id: r.request_id,
    status: r.status,
    updated_at: r.updated_at
  };
}

export async function retryReport(id, tenantId = null) {
  const r = await getReportById(id, tenantId);
  if (!r) return null;
  await prisma.error_reports.update({
    where: { id: BigInt(id) },
    data: { status: 'pending', preprocessed_at: null, updated_at: new Date() },
  });
  return true;
}

// --- Preprocess & create ticket (cron) ---
export async function runPreprocessCycle(tenantId) {
  const enabled = await getSetting(SETTING_KEYS.enabled, null, tenantId);
  if (enabled !== 'true') {
    log('runPreprocessCycle skipped (disabled)');
    return { processed: 0, skipped: 0 };
  }

  log('runPreprocessCycle start');
  /** 调试日志：设置 PROD_ISSUE_AUTOMATION_DEBUG=1 时输出（含 test 环境） */
  const debug = process.env.PROD_ISSUE_AUTOMATION_DEBUG === '1';

  const windowMs = await getDedupWindowMsWithTenant(tenantId);
  const _threshold = parseInt(await getSetting(SETTING_KEYS.frequencyThreshold, '5', tenantId), 10) || 5;

  let pending = await prisma.error_reports.findMany({
    where: {
      preprocessed_at: null,
      ticket_id: null,
      status: 'pending',
      tenant_id: null
    },
    orderBy: { created_at: 'asc' }
  });

  const firstLineOf = (raw) => {
    if (!raw) return '(empty)';
    const n = String(raw).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    return (n ? n.split('\n')[0].trim() : '').slice(0, 80) || '(empty)';
  };

  if (debug && pending.length > 0) {
    log('runPreprocessCycle: pending count=', pending.length);
    pending.forEach((r, i) => {
      log(`  pending[${i}] id=${r.id} stored_fp=${String(r.stack_fingerprint).slice(0, 16)}... module_id=${r.module_id ?? '(null)'} firstLine=${JSON.stringify(firstLineOf(r.raw_message))}`);
    });
  }

  // Normalise fingerprint so "same module + same first line of message" always has same fingerprint (fixes old/wrong fp and duplicate tickets)
  const recentWithTicket = await prisma.error_reports.findMany({
    where: { ticket_id: { not: null }, created_at: { gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) }, tenant_id: null },
    select: { id: true, stack_trace: true, raw_message: true, path_or_url: true, source: true, module_id: true, stack_fingerprint: true }
  });
  if (debug) {
    log('recentWithTicket count=', recentWithTicket.length);
  }
  const toNormalise = [...pending, ...recentWithTicket];
  for (const report of toNormalise) {
    const fp = computeStackFingerprint(
      report.stack_trace,
      report.raw_message,
      report.path_or_url,
      report.source,
      report.module_id
    );
    if (fp !== report.stack_fingerprint) {
      if (debug) {
        log('normalise fp', { id: report.id, oldFp: String(report.stack_fingerprint).slice(0, 16), newFp: fp.slice(0, 16), module_id: report.module_id, firstLine: firstLineOf(report.raw_message) });
      }
      await prisma.error_reports.update({
        where: { id: report.id },
        data: { stack_fingerprint: fp, updated_at: new Date() }
      });
    }
    report.stack_fingerprint = fp;
  }

  const fpCounts = {};
  for (const r of pending) {
    fpCounts[r.stack_fingerprint] = (fpCounts[r.stack_fingerprint] || 0) + 1;
  }
  if (debug && pending.length > 0) {
    log('after normalise: unique fingerprints in pending', fpCounts);
  }

  let processed = 0;
  let skipped = 0;
  /** Each fingerprint is handled at most once per run so we never create multiple tickets for the same error. */
  const handledFingerprints = new Set();

  for (const report of pending) {
    if (handledFingerprints.has(report.stack_fingerprint)) {
      if (debug) {
        log(`report id=${report.id} fp=${String(report.stack_fingerprint).slice(0, 16)}... skip: already handled this fingerprint in this run`);
      }
      continue;
    }

    const reportTime = report.created_at ? new Date(report.created_at).getTime() : Date.now();
    const windowStart = new Date(reportTime - windowMs);

    // Same module + same message (fingerprint) already has a ticket → duplicate, do not create ticket or Feishu group
    const existingWithTicket = await prisma.error_reports.findFirst({
      where: {
        stack_fingerprint: report.stack_fingerprint,
        ticket_id: { not: null },
        tenant_id: null
      },
      select: { ticket_id: true }
    });
    if (debug) {
      log(`report id=${report.id} fp=${String(report.stack_fingerprint).slice(0, 16)}... existingWithTicket=${existingWithTicket?.ticket_id ?? 'none'}`);
    }
    if (existingWithTicket?.ticket_id) {
      const dupResult = await prisma.error_reports.updateMany({
        where: { stack_fingerprint: report.stack_fingerprint },
        data: { status: 'duplicate', ticket_id: toTicketIdInt(existingWithTicket.ticket_id), updated_at: new Date() }
      });
      if (debug) {
        log('marked duplicate', { fp: String(report.stack_fingerprint).slice(0, 16), ticket_id: existingWithTicket.ticket_id, rowsUpdated: dupResult?.count ?? '?' });
      }
      handledFingerprints.add(report.stack_fingerprint);
      skipped++;
      continue;
    }

    const countInWindow = await prisma.error_reports.count({
      where: {
        stack_fingerprint: report.stack_fingerprint,
        created_at: { gte: windowStart },
        tenant_id: null
      }
    });
    const occurrenceCount = countInWindow;

    try {
      if (debug) {
        log(`report id=${report.id} creating ticket occurrenceCount=${occurrenceCount}`);
      }
      const ticket = await preprocessAndCreateTicket(report, occurrenceCount, tenantId);
      if (ticket) {
        // Update all reports with this fingerprint (no time window) so we never create a second ticket for the same error
        const updateResult = await prisma.error_reports.updateMany({
          where: { stack_fingerprint: report.stack_fingerprint },
          data: { status: 'ticket_created', ticket_id: toTicketIdInt(ticket.id), updated_at: new Date() }
        });
        if (debug) {
          log('ticket_created updateMany', { fp: String(report.stack_fingerprint).slice(0, 16), ticket_id: ticket.id, rowsUpdated: updateResult?.count ?? '?' });
        }
        await prisma.error_reports.update({
          where: { id: report.id },
          data: { preprocessed_at: new Date(), updated_at: new Date() }
        });
        handledFingerprints.add(report.stack_fingerprint);
        processed++;
      } else {
        if (debug) {
          log(`report id=${report.id} preprocessAndCreateTicket returned null (no ticket created)`);
        }
      }
    } catch (e) {
      log('preprocess failed for report', report.id, e?.message);
      captureCronError(e, { reportId: String(report.id) });
    }
  }

  log('runPreprocessCycle done', { processed, skipped });
  return { processed, skipped };
}

async function preprocessAndCreateTicket(report, occurrenceCount, tenantId) {
  const customerId = await getSetting(SETTING_KEYS.defaultCustomerId, '1', tenantId);
  const assigneeId = await getSetting(SETTING_KEYS.defaultAssigneeId, '1', tenantId);
  const systemUserId = await getSetting(SETTING_KEYS.systemUserId, assigneeId, tenantId) || assigneeId;

  const pageOrContext = '';
  const errorSummary = (report.raw_message || '').slice(0, 200);
  const fullMessage = (report.raw_message || '') + '\n' + (report.stack_trace || '');

  let suggestedFixes = '';
  let suggestedPrompts = '';
  try {
    const settings = await getSettings(tenantId);
    const skills = Array.isArray(settings?.skills) ? settings.skills : [];
    for (const skill of skills) {
      if (!skill.pattern) continue;
      try {
        const regex = new RegExp(skill.pattern, 'i');
        if (regex.test(fullMessage)) {
          suggestedFixes = skill.suggestedFixes || suggestedFixes;
          suggestedPrompts = skill.suggestedPrompts || suggestedPrompts;
          break;
        }
      } catch { /* invalid regex, skip */ }
    }
  } catch { /* settings unavailable, use defaults */ }

  const titlePart = (pageOrContext || errorSummary).slice(0, 80);
  const title = `【自动】${titlePart}`.slice(0, 255);

  // 工单详细描述使用富文本（HTML），与前端 RichTextEditor 一致
  const escapeHtml = (s) => String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  const isoTime = new Date().toISOString();
  const stackTrace = (report.stack_trace || '').trim();
  const stackTraceTruncated = stackTrace.slice(0, 12000);
  const stackTraceSuffix = stackTrace.length > 12000 ? '\n...(堆栈已截断)' : '';

  const parts = [
    `<p><strong>自动建单</strong>：${escapeHtml(isoTime)}</p>`,
    `<p><strong>页面/操作</strong>：${escapeHtml(pageOrContext)}</p>`,
    `<p><strong>报错摘要</strong>：${escapeHtml(errorSummary)}</p>`,
    `<p><strong>可能解决办法</strong>：${escapeHtml(suggestedFixes)}</p>`,
    `<p><strong>建议 Prompts</strong>：${escapeHtml(suggestedPrompts)}</p>`
  ];
  if (stackTraceTruncated) {
    parts.push(`<p><strong>错误堆栈</strong>：</p><pre>${escapeHtml(stackTraceTruncated + stackTraceSuffix)}</pre>`);
  }
  let description = parts.join('');
  if (occurrenceCount > 1) {
    description += `<p>该异常在本窗口内已发生 ${escapeHtml(String(occurrenceCount))} 次。</p>`;
  }

  const ticketData = {
    customerId,
    title,
    description,
    status: 'Open',
    priority: 'Medium',
    assignedTo: assigneeId,
    createdBy: systemUserId,
    createdVia: 'automation'
  };

  const ticket = await ticketService.createTicket(systemUserId, 'System', '127.0.0.1', ticketData);
  if (!ticket?.id) return null;

  const moduleKeyForWatchers = (report.module_id != null && String(report.module_id).trim() !== '')
    ? String(report.module_id).trim()
    : 'unknown';
  const moduleWatcherRows = await prisma.ticket_automation_module_watchers.findMany({
    where: { module_id: moduleKeyForWatchers, tenant_id: null }
  });
  let watcherUserIds = [...new Set(moduleWatcherRows.map((r) => r.user_id))];
  if (watcherUserIds.length === 0) {
    const globalRaw = await getSetting(SETTING_KEYS.globalWatcherUserIds, '[]', tenantId);
    watcherUserIds = parseGlobalWatcherUserIds(globalRaw);
  }
  for (const uid of watcherUserIds) {
    try {
      await ticketService.addTicketWatcher(ticket.id, uid);
    } catch {
      // ignore duplicate
    }
  }

  try {
    const fullTicket = await ticketService.getTicketById(ticket.id);
    const memberIds = [...new Set([ticket.assignedTo, ...(fullTicket.watcherIds || [])].filter(Boolean).map(String))];
    await feishuGroupService.createTicketGroup(ticket.id, memberIds, fullTicket, parseInt(systemUserId, 10));
  } catch (e) {
    log('Feishu createTicketGroup failed:', e?.message);
    captureCronError(e, { ticketId: ticket.id, stage: 'feishu_createTicketGroup' });
  }

  return ticket;
}
