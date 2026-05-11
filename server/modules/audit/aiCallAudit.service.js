/**
 * AI call audit: log and query Skill invocation and chat-turn records (see document-prd/modules/external-calls/feishu-llm-numbered/034_llm_feishu_skills_technical_design.md §6.4).
 * Skill invocations do not store request/response body; chat-turn records store user_input and ai_output.
 */
import prisma from '../../utils/prisma.js';
import knex from '../../utils/db.js';
import { resolveTenantIdFromUserId, tenantWhere } from '../../utils/tenantScope.js';

/** Truncate long text for storage if needed (e.g. 64k limit per column). */
const MAX_TEXT_LEN = 65535;
const MAX_JSON_LEN = 65535;

function truncateText(s) {
  if (s == null || typeof s !== 'string') return null;
  if (s.length <= MAX_TEXT_LEN) return s;
  return s.slice(0, MAX_TEXT_LEN);
}

function safeJsonStringify(obj) {
  if (obj === undefined || obj === null) return null;
  try {
    const s = typeof obj === 'string' ? obj : JSON.stringify(obj);
    if (s.length <= MAX_JSON_LEN) return s;
    return s.slice(0, MAX_JSON_LEN);
  } catch {
    return null;
  }
}

/**
 * @param {Object} p
 * @param {string} [p.requestId]
 * @param {string} p.skillName
 * @param {string} [p.userId]
 * @param {string} [p.userName]
 * @param {string} [p.source] e.g. feishu, api
 * @param {string} [p.sessionOrTraceId]
 * @param {number} [p.durationMs]
 * @param {string} [p.resultStatus] ok, INVALID_ARGUMENT, FORBIDDEN, NOT_FOUND, INTERNAL_ERROR
 * @param {string} [p.userInput] optional; when set, stored as user_input (chat-turn)
 * @param {string} [p.aiOutput] optional; when set, stored as ai_output (chat-turn)
 * @param {Object} [p.requestParams] optional; args passed to internal system (skill), stored as JSON
 * @param {string} [p.responseSummary] optional; brief response or error info from internal system
 */
export async function logInvocation({
  requestId,
  skillName,
  userId,
  userName,
  source,
  sessionOrTraceId,
  durationMs,
  resultStatus,
  userInput,
  aiOutput,
  requestParams,
  responseSummary,
}) {
  try {
    const userIdStr = userId == null ? null : String(userId);
    const userNameStr = userName == null ? null : String(userName);
    const tid = userIdStr ? await resolveTenantIdFromUserId(userIdStr) : null;
    await prisma.ai_call_audit.create({
      data: {
        request_id: requestId ?? null,
        skill_name: String(skillName ?? ''),
        user_id: userIdStr,
        user_name: userNameStr,
        source: source ?? null,
        session_or_trace_id: sessionOrTraceId ?? null,
        duration_ms: durationMs ?? null,
        result_status: resultStatus ?? null,
        user_input: truncateText(userInput ?? null),
        ai_output: truncateText(aiOutput ?? null),
        request_params: safeJsonStringify(requestParams),
        response_summary: truncateText(responseSummary ?? null),
        ...(tid ? { tenant_id: tid } : {}),
      },
    });
  } catch (err) {
    console.error('[aiCallAudit] Failed to log invocation:', err?.message || err);
  }
}

/**
 * Log a single chat turn (user message + AI reply) for audit. Uses skill_name 'chat'.
 * @param {Object} p
 * @param {string} [p.requestId]
 * @param {string} [p.userId]
 * @param {string} [p.userName]
 * @param {string} [p.source] e.g. feishu, api
 * @param {string} [p.sessionOrTraceId]
 * @param {number} [p.durationMs]
 * @param {string} [p.resultStatus] ok or error code
 * @param {string} [p.userInput] user message content
 * @param {string} [p.aiOutput] assistant reply content
 */
export async function logChatTurn({
  requestId,
  userId,
  userName,
  source,
  sessionOrTraceId,
  durationMs,
  resultStatus,
  userInput,
  aiOutput,
}) {
  return logInvocation({
    requestId,
    skillName: 'chat',
    userId,
    userName,
    source,
    sessionOrTraceId,
    durationMs,
    resultStatus: resultStatus ?? 'ok',
    userInput,
    aiOutput,
  });
}

/**
 * Build frontend URL to open AI call audit list filtered by requestId.
 * @param {string} requestId
 * @returns {string}
 */
export function getAuditUrlForRequestId(requestId) {
  if (!requestId || typeof requestId !== 'string') return '';
  const base = (process.env.APP_URL || 'https://your-domain.example.com').replace(/\/$/, '');
  const params = new URLSearchParams({ tab: 'ai-calls', requestId: requestId.trim() });
  return `${base}/audit?${params.toString()}`;
}

/**
 * @param {Object} opts
 * @param {number} [opts.page=1]
 * @param {number} [opts.pageSize=20]
 * @param {string} [opts.requestId]
 * @param {string} [opts.userId]
 * @param {string} [opts.skillName]
 * @param {string} [opts.source]
 * @param {string} [opts.resultStatus]
 * @param {string} [opts.from] ISO date
 * @param {string} [opts.to] ISO date
 * @param {string|null} [tenantId]
 * @returns {{ data: Array, pagination: { page, pageSize, total, totalPages } }}
 */
export async function getAiCallAuditLogs(opts = {}, tenantId = null) {
  const page = Math.max(1, parseInt(opts.page, 10) || 1);
  const pageSize = Math.min(200, Math.max(1, parseInt(opts.pageSize, 10) || 20));
  const { whereClause, params: twParams } = tenantWhere(tenantId);

  const buildBase = () => {
    let q = knex('ai_call_audit').whereRaw(whereClause, twParams);
    if (opts.requestId) q = q.andWhere('request_id', String(opts.requestId).trim());
    if (opts.userId) q = q.andWhere('user_id', String(opts.userId).trim());
    if (opts.skillName) q = q.andWhere('skill_name', String(opts.skillName).trim());
    if (opts.source) q = q.andWhere('source', String(opts.source).trim());
    if (opts.resultStatus) q = q.andWhere('result_status', String(opts.resultStatus).trim());
    if (opts.from) q = q.andWhere('created_at', '>=', new Date(opts.from));
    if (opts.to) q = q.andWhere('created_at', '<=', new Date(opts.to));
    return q;
  };

  const [list, countRow] = await Promise.all([
    buildBase()
      .orderBy('created_at', 'desc')
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    buildBase().count('* as cnt').first(),
  ]);

  const total = Number(countRow?.cnt ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return {
    data: list.map((row) => ({
      id: String(row.id),
      requestId: row.request_id,
      skillName: row.skill_name,
      userId: row.user_id,
      userName: row.user_name,
      source: row.source,
      sessionOrTraceId: row.session_or_trace_id,
      durationMs: row.duration_ms,
      resultStatus: row.result_status,
      userInput: row.user_input ?? null,
      aiOutput: row.ai_output ?? null,
      requestParams: row.request_params ?? null,
      responseSummary: row.response_summary ?? null,
      createdAt: row.created_at,
    })),
    pagination: { page, pageSize, total, totalPages },
  };
}
