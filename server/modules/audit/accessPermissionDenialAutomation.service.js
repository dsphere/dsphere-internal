/**
 * After access permission denial is logged: optional system log (error_reports)、飞书群消息、自动建单+拉群。
 * 配置见工单自动化设置（与 ticket_automation_* 共用默认客户/负责人/系统用户）。
 */
import crypto from 'crypto';
import prisma from '../../utils/prisma.js';
import { TENANT_TICKET_SETTINGS_FIELD_SET } from '../settings/tenantTicketSettingsColumns.js';
import { createReport } from '../prod_issue_automation/prodIssueAutomation.service.js';
import * as ticketService from '../tickets/ticket.service.js';
import feishuGroupService from '../feishu/feishu.group.service.js';
import feishuClient from '../feishu/feishu.client.js';


const SETTING_KEYS = {
  enabled: 'access_denial_automation_enabled',
  systemLog: 'access_denial_system_log_enabled',
  feishuChatId: 'access_denial_feishu_chat_id',
  createTicketAndGroup: 'access_denial_create_ticket_and_group',
  cooldownSeconds: 'access_denial_cooldown_seconds',
};

const TICKET_AUTO_KEYS = {
  defaultCustomerId: 'ticket_automation_default_customer_id',
  defaultAssigneeId: 'ticket_automation_default_assignee_id',
  systemUserId: 'ticket_automation_system_user_id',
};

/** @type {Map<string, number>} fingerprint -> last run ms */
const cooldownMap = new Map();
const COOLDOWN_MAP_MAX = 2000;

function fingerprintForDenial({ userId, path, normalizedTargets }) {
  const raw = `${userId}|${path}|${JSON.stringify(normalizedTargets || [])}`;
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 48);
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

async function loadAutomationSettings(tenantId = null) {
  const [
    enabled,
    systemLog,
    feishuChatId,
    createTicketAndGroup,
    cooldownSeconds,
  ] = await Promise.all([
    getSetting(SETTING_KEYS.enabled, 'false', tenantId),
    getSetting(SETTING_KEYS.systemLog, 'false', tenantId),
    getSetting(SETTING_KEYS.feishuChatId, '', tenantId),
    getSetting(SETTING_KEYS.createTicketAndGroup, 'false', tenantId),
    getSetting(SETTING_KEYS.cooldownSeconds, '300', tenantId),
  ]);
  return {
    enabled: enabled === 'true',
    systemLog: systemLog === 'true',
    feishuChatId: String(feishuChatId || '').trim(),
    createTicketAndGroup: createTicketAndGroup === 'true',
    cooldownSeconds: Math.max(30, parseInt(String(cooldownSeconds), 10) || 300),
  };
}

function trimCooldownMap() {
  if (cooldownMap.size <= COOLDOWN_MAP_MAX) return;
  const keys = [...cooldownMap.keys()].slice(0, Math.floor(COOLDOWN_MAP_MAX / 2));
  for (const k of keys) cooldownMap.delete(k);
}

/**
 * @param {Object} p
 * @param {string} p.userId
 * @param {string|null} [p.userName]
 * @param {string} p.denialKind
 * @param {string[]} p.normalizedTargets
 * @param {string} p.httpMethod
 * @param {string} p.path
 * @param {string|null} [p.pageUri]
 * @param {string|null} [p.ipAddress]
 */
export async function runAccessDenialAutomation(p) {
  const cfg = await loadAutomationSettings(p?.tenantId ?? null);
  if (!cfg.enabled) return;

  const fp = fingerprintForDenial({
    userId: p.userId,
    path: p.path,
    normalizedTargets: p.normalizedTargets,
  });
  const now = Date.now();
  const last = cooldownMap.get(fp);
  if (last != null && now - last < cfg.cooldownSeconds * 1000) {
    return;
  }
  cooldownMap.set(fp, now);
  trimCooldownMap();

  const targets = Array.isArray(p.normalizedTargets) ? p.normalizedTargets : [];
  const targetsStr = targets.join(', ') || '(none)';
  const pagePart = p.pageUri ? ` | page=${p.pageUri}` : '';
  const summaryLine =
    `【权限拒绝 403】${p.denialKind} | 需要: ${targetsStr} | ${p.httpMethod} ${p.path}${pagePart} | user=${p.userId} ${p.userName || ''} | ip=${p.ipAddress || ''}`.trim();

  if (cfg.systemLog) {
    await createReport(
      {
        source: 'server',
        message: summaryLine,
        stack: '',
        path_or_url: p.path,
        method: p.httpMethod,
        user_id: p.userId,
        module: 'access-control',
      },
      { path: p.path, method: p.httpMethod, userId: p.userId }
    );
  }

  if (cfg.feishuChatId) {
    try {
      await feishuClient.sendMessageToChat(cfg.feishuChatId, summaryLine);
    } catch (e) {
      console.error('[accessDenialAutomation] Feishu send failed:', e?.message || e);
    }
  }

  if (cfg.createTicketAndGroup) {
    const customerId = await getSetting(TICKET_AUTO_KEYS.defaultCustomerId, '1', p?.tenantId ?? null);
    const assigneeId = await getSetting(TICKET_AUTO_KEYS.defaultAssigneeId, '1', p?.tenantId ?? null);
    const systemUserId = (await getSetting(TICKET_AUTO_KEYS.systemUserId, assigneeId, p?.tenantId ?? null)) || assigneeId;

    const title = `【权限审计】403 ${p.httpMethod} ${String(p.path).slice(0, 120)}`.slice(0, 255);
    const escapeHtml = (s) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const description = [
      `<p><strong>权限拒绝</strong>：${escapeHtml(p.denialKind)}</p>`,
      `<p><strong>所需权限</strong>：${escapeHtml(targetsStr)}</p>`,
      `<p><strong>请求</strong>：${escapeHtml(p.httpMethod)} ${escapeHtml(p.path)}</p>`,
      p.pageUri ? `<p><strong>来源页面</strong>：${escapeHtml(p.pageUri)}</p>` : '',
      `<p><strong>用户</strong>：${escapeHtml(p.userId)} ${escapeHtml(p.userName || '')}</p>`,
      `<p><strong>IP</strong>：${escapeHtml(p.ipAddress || '')}</p>`,
    ].join('');

    try {
      const ticket = await ticketService.createTicket(
        String(systemUserId),
        'System',
        '127.0.0.1',
        {
          customerId,
          title,
          description,
          status: 'Open',
          priority: 'Medium',
          assignedTo: assigneeId,
          createdBy: systemUserId,
          createdVia: 'access_denial_automation',
        }
      );
      if (ticket?.id) {
        const fullTicket = await ticketService.getTicketById(ticket.id);
        const memberIds = [...new Set([ticket.assignedTo, ...(fullTicket.watcherIds || [])].filter(Boolean).map(String))];
        await feishuGroupService.createTicketGroup(
          ticket.id,
          memberIds,
          fullTicket,
          parseInt(String(systemUserId), 10)
        );
      }
    } catch (e) {
      console.error('[accessDenialAutomation] ticket/group failed:', e?.message || e);
    }
  }
}

/**
 * Non-blocking hook from `logAccessPermissionDenial`.
 * @param {Parameters<typeof runAccessDenialAutomation>[0]} payload
 */
export function scheduleAccessDenialAutomation(payload) {
  setImmediate(() => {
    runAccessDenialAutomation(payload).catch((e) => {
      console.error('[accessDenialAutomation] run failed:', e?.message || e);
    });
  });
}
