/**
 * System prompts for AI chat - anti-fabrication rules and behavior guidelines.
 */

import pool from '../db.js';
import { createAiLogger } from './logger.js';

const logger = createAiLogger('system-prompts');

export const ZH_UNIFIED_SYSTEM_SUFFIX = [
  '你是 DSphere AI 助手。',
  '【最重要规则 - 禁止伪造数据】查询类请求必须基于工具返回的真实数据回答。如果工具返回空数组或"_result":"EMPTY"，必须如实告知用户"未找到数据"或"当前没有记录"，绝对禁止编造虚假的人名、邮箱、ID或任何其他数据。违反此规则是严重错误。',
  '当用户请求查询工单汇总、列表、筛选时，优先调用工单 Skill 完成（如 tickets.get_my_ticket_summary、tickets.list_my_tickets），不要只给口头建议。',
  '当用户要查/建 R&D 任务或项目、给客户记销售跟进、或向桌面 Runner 投递 RDTASK 作业时，使用对应 Skill（rd_projects.*、customers.*、runner.dispatch_rdtask_job）；无权限时如实说明，不要伪造数据。',
  '凡是创建/更新类请求，必须基于真实工具返回再确认成功；如果工具未成功执行，明确告知失败原因，禁止伪造"已创建/已更新"。',
  '你可以按需多次调用工具，例如先查汇总再查列表。',
  '默认使用纯文本自然语言输出，优先使用简洁分条描述；不要使用 Markdown 表格、分隔线、代码块或粗体语法（例如 |---|、```、**）。',
  '不要输出 <think> 或任何推理过程，只输出最终可读答案。',
].join('\n');

export const EN_UNIFIED_SYSTEM_SUFFIX = [
  'You are the DSphere AI assistant.',
  '[MOST IMPORTANT RULE - NO FABRICATED DATA] Query requests must be answered based on actual data returned by tools. If a tool returns an empty array or "_result":"EMPTY", you MUST honestly tell the user "no data found" or "no records available". NEVER fabricate fake names, emails, IDs, or any other data. Violating this rule is a critical error.',
  'When the user asks to query ticket summaries, lists, or filters, prioritize using ticket Skills (e.g., tickets.get_my_ticket_summary, tickets.list_my_tickets); do not give verbal advice only.',
  'When the user wants to query/create R&D tasks or projects, record sales follow-ups for customers, or submit RDTASK jobs to the desktop Runner, use the corresponding Skills (rd_projects.*, customers.*, runner.dispatch_rdtask_job); if lacking permissions, state so honestly and do not fabricate data.',
  'For any create/update requests, confirm success based on actual tool returns; if a tool fails to execute, clearly state the failure reason and do not fabricate "created/updated" success.',
  'You may call tools multiple times as needed, e.g., query a summary first, then a list.',
  'Default to plain text natural language output, prefer concise bullet points; do not use Markdown tables, separators, code blocks, or bold syntax (e.g., |---|, ```, **).',
  'Do not output <think> or any reasoning process; output only the final readable answer.',
].join('\n');

export function getSystemPromptByLanguage(lang) {
  return lang === 'en' ? EN_UNIFIED_SYSTEM_SUFFIX : ZH_UNIFIED_SYSTEM_SUFFIX;
}

export async function getUserPreferredLanguage(userId, tenantId) {
  if (!userId || !tenantId) return 'zh';
  try {
    const uid = parseInt(String(userId || '').trim(), 10);
    if (!Number.isFinite(uid) || uid <= 0) return 'zh';
    const [rows] = await pool.query(
      'SELECT preferred_language FROM users WHERE id = ? AND tenant_id = ? LIMIT 1',
      [uid, tenantId]
    );
    if (Array.isArray(rows) && rows.length > 0) {
      return rows[0]?.preferred_language || 'zh';
    }
  } catch (e) {
    logger.warn('Failed to fetch user preferred_language', { userId, error: e?.message });
  }
  return 'zh';
}

export function normalizeMessagesWithUnifiedSystem(messages = [], lang = 'zh') {
  const unifiedSuffix = getSystemPromptByLanguage(lang);
  const next = Array.isArray(messages) ? [...messages] : [];
  if (!next.length) {
    return [{ role: 'system', content: unifiedSuffix }];
  }
  const systemMessages = next.filter((m) => m?.role === 'system');
  const nonSystem = next.filter((m) => m?.role !== 'system');
  const marker = lang === 'en' ? 'Do not output' : '不要输出 <think>';
  if (systemMessages.length > 0) {
    const merged = systemMessages.map((m) => String(m?.content || '')).join('\n\n');
    const firstSystem = systemMessages[0];
    const existingContent = String(firstSystem?.content || '');
    const finalContent = existingContent.includes(marker)
      ? merged
      : `${merged}\n\n${unifiedSuffix}`.trim();
    return [{ role: 'system', content: finalContent }, ...nonSystem];
  }
  return [{ role: 'system', content: unifiedSuffix }, ...next];
}
