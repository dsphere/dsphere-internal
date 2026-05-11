/**
 * 项目 AI 周报 LLM 管线（PRD 055 v1.2）：模型调用、JSON 解析、ID 校验、失败降级。
 * 发送飞书消息由 T-CRON / T-BOT-CMD 调用本模块产出的 markdown。
 */

import { getAiModelForModule, getActiveAiModel, callAiModel } from '../../utils/aiModelHelper.js';
import { createFeishuLogger } from './feishu.logger.js';
import { isProjectAiWeeklyEnabled } from './feishu.automation.config.service.js';
import { buildProjectWeeklyAiContext } from './feishu.project-weekly-ai.context.service.js';

const logger = createFeishuLogger('feishu-project-weekly-ai-llm');

const _processedEventIds = new Map();
const _isSenderBot = false;
const _mentions = [];
const _parsedCommand = { type: null };

const SCHEMA_HINT = `你必须只输出一个 JSON 对象（不要 markdown 代码围栏），字段如下：
{
  "tone": "平稳推进|风险高发|交付冲刺|或其他简短中文定性",
  "summary": "本周整体情况，2～4 句，可为单个字符串",
  "highlights": [{ "text": "要点", "refs": { "tickets": [], "todos": [], "tasks": [] } }],
  "risks": [{ "text": "风险", "severity": "high|medium|low", "refs": {} }],
  "nextSteps": [{ "text": "下周行动", "refs": {} }]
}
refs 中仅可填写输入里 allowedEntityRefs 列表中存在的 ID：tickets/todos 为数字，tasks 为产研任务编号 task_no（数字）。不要编造不存在的 ID；无关联可省略 refs 或使用空对象。`;

/**
 * 从窗口活动与进展快照收集模型允许引用的实体 ID（用于输出校验）。
 * @param {object} context buildProjectWeeklyAiContext 返回值
 * @returns {{ todoIds: Set<number>, ticketIds: Set<number>, taskNos: Set<number>, rdTaskIds: Set<string> }}
 */
export function computeAllowedEntityRefs(context) {
    const todoIds = new Set();
    const ticketIds = new Set();
    const taskNos = new Set();
    const rdTaskIds = new Set();

    const addNum = (set, v) => {
        const n = Number(v);
        if (Number.isFinite(n)) set.add(n);
    };

    for (const t of context.windowActivity?.todosCompleted || []) addNum(todoIds, t.id);
    for (const t of context.windowActivity?.todosUpdatedNonCompleted || []) addNum(todoIds, t.id);
    for (const tk of context.windowActivity?.ticketsNew || []) addNum(ticketIds, tk.id);
    for (const tk of context.windowActivity?.ticketsResolvedOrClosedInWindow || []) addNum(ticketIds, tk.id);
    for (const t of context.windowActivity?.rdTasksUpdated || []) {
        if (t.id != null) rdTaskIds.add(String(t.id));
        addNum(taskNos, t.task_no);
    }

    const snap = context.progressSnapshot;
    if (snap?.riskItems) {
        for (const r of snap.riskItems) {
            if (r.entity === 'ticket' && r.id != null) addNum(ticketIds, r.id);
            if (r.entity === 'todo' && r.id != null) addNum(todoIds, r.id);
            if (r.entity === 'task') {
                if (r.idNum != null) addNum(taskNos, r.idNum);
                if (r.id != null && Number.isFinite(Number(r.id))) addNum(taskNos, r.id);
            }
        }
    }

    return { todoIds, ticketIds, taskNos, rdTaskIds };
}

/**
 * 从模型原文中提取并解析 JSON 对象（容忍 ```json 围栏）。
 */
export function extractJsonObjectFromText(text) {
    let s = String(text || '').trim();
    if (!s) throw new Error('empty_llm_text');
    if (s.startsWith('```json')) {
        s = s.replace(/^```json\n?/i, '').replace(/\n?```\s*$/i, '');
    } else if (s.startsWith('```')) {
        s = s.replace(/^```\w*\n?/, '').replace(/\n?```\s*$/i, '');
    }
    const first = s.indexOf('{');
    const last = s.lastIndexOf('}');
    if (first === -1 || last <= first) throw new Error('no_json_object');
    s = s.slice(first, last + 1);
    return JSON.parse(s);
}

function sanitizeRefBlock(refs, allowed) {
    if (!refs || typeof refs !== 'object') return {};
    const out = {};
    if (Array.isArray(refs.tickets)) {
        const arr = refs.tickets.map(Number).filter(n => allowed.ticketIds.has(n));
        if (arr.length) out.tickets = arr;
    }
    if (Array.isArray(refs.todos)) {
        const arr = refs.todos.map(Number).filter(n => allowed.todoIds.has(n));
        if (arr.length) out.todos = arr;
    }
    if (Array.isArray(refs.tasks)) {
        const arr = refs.tasks.map(Number).filter(n => allowed.taskNos.has(n));
        if (arr.length) out.tasks = arr;
    }
    if (Array.isArray(refs.rdTasks)) {
        const arr = refs.rdTasks.map(String).filter(id => allowed.rdTaskIds.has(id));
        if (arr.length) out.rdTasks = arr;
    }
    return out;
}

/**
 * 裁剪并校验 LLM JSON 段落，剔除不在白名单内的引用 ID。
 * @param {object} parsed
 * @param {{ todoIds: Set<number>, ticketIds: Set<number>, taskNos: Set<number>, rdTaskIds: Set<string> }} allowedSets
 */
export function sanitizeWeeklyAiSections(parsed, allowedSets) {
    const allowed = {
        todoIds: allowedSets.todoIds,
        ticketIds: allowedSets.ticketIds,
        taskNos: allowedSets.taskNos,
        rdTaskIds: allowedSets.rdTaskIds,
    };
    const tone = typeof parsed.tone === 'string' ? parsed.tone.slice(0, 64) : '';
    let summary = parsed.summary;
    if (Array.isArray(summary)) summary = summary.filter(Boolean).map(String).join('\n');
    if (typeof summary !== 'string') summary = '';

    const mapItems = (arr) => {
        if (!Array.isArray(arr)) return [];
        return arr.slice(0, 24).map((item) => {
            if (typeof item === 'string') return { text: item.slice(0, 2000), refs: {} };
            const text = typeof item?.text === 'string' ? item.text.slice(0, 2000) : '';
            const refs = sanitizeRefBlock(item?.refs, allowed);
            const severity = typeof item?.severity === 'string' ? item.severity.slice(0, 16) : undefined;
            return severity ? { text, refs, severity } : { text, refs };
        }).filter(x => x.text);
    };

    return {
        tone,
        summary,
        highlights: mapItems(parsed.highlights),
        risks: mapItems(parsed.risks),
        nextSteps: mapItems(parsed.nextSteps),
    };
}

function jsonReplacerForTruncate(_key, v) {
    if (v instanceof Date) return v.toISOString();
    if (typeof v === 'bigint') return v.toString();
    return v;
}

function truncateJsonPayload(obj, maxLen) {
    const trim = (arr, n) => (Array.isArray(arr) ? arr.slice(0, n) : arr);
    let copy;
    try {
        copy = JSON.parse(JSON.stringify(obj, jsonReplacerForTruncate));
    } catch (e) {
        logger.warn('[WEEKLY_AI] truncateJsonPayload 深拷贝失败，尝试裁剪字段', { error: e?.message });
        try {
            const minimal = {
                meta: obj?.meta,
                project: obj?.project,
                allowedEntityRefs: obj?.allowedEntityRefs,
            };
            copy = JSON.parse(JSON.stringify(minimal, jsonReplacerForTruncate));
        } catch (e2) {
            logger.warn('[WEEKLY_AI] truncateJsonPayload 降级为空占位', { error: e2?.message });
            return '{"error":"payload_unserializable"}';
        }
    }
    if (copy.windowActivity) {
        copy.windowActivity.todosCompleted = trim(copy.windowActivity.todosCompleted, 15);
        copy.windowActivity.todosUpdatedNonCompleted = trim(copy.windowActivity.todosUpdatedNonCompleted, 15);
        copy.windowActivity.projectEvents = trim(copy.windowActivity.projectEvents, 15);
        copy.windowActivity.ticketsNew = trim(copy.windowActivity.ticketsNew, 15);
        copy.windowActivity.ticketsResolvedOrClosedInWindow = trim(
            copy.windowActivity.ticketsResolvedOrClosedInWindow,
            15
        );
        copy.windowActivity.rdTasksUpdated = trim(copy.windowActivity.rdTasksUpdated, 20);
    }
    if (copy.progressSnapshot?.riskItems) {
        copy.progressSnapshot.riskItems = trim(copy.progressSnapshot.riskItems, 20);
    }
    let s = JSON.stringify(copy);
    if (s.length > maxLen) return `${s.slice(0, maxLen)}\n…truncated`;
    return s;
}

/**
 * 将结构化 draft 转为飞书 lark_md 友好正文（无 HTML）。
 */
export function buildWeeklyAiMarkdown(draft) {
    const lines = [];
    lines.push(`**本周定性**：${draft.tone || '—'}`);
    lines.push('');
    lines.push('**AI 总结**');
    lines.push(draft.summary || '（无）');
    lines.push('');
    lines.push('**核心进展**');
    for (const h of draft.highlights || []) lines.push(`• ${h.text}`);
    if (!draft.highlights?.length) lines.push('• （无）');
    lines.push('');
    lines.push('**风险与阻塞**');
    for (const r of draft.risks || []) {
        lines.push(`• ${r.severity ? `[${r.severity}] ` : ''}${r.text}`);
    }
    if (!draft.risks?.length) lines.push('• （无）');
    lines.push('');
    lines.push('**下周重点**');
    for (const n of draft.nextSteps || []) lines.push(`• ${n.text}`);
    if (!draft.nextSteps?.length) lines.push('• （无）');
    return lines.join('\n');
}

/**
 * 规则摘要（LLM 关闭或失败时使用）。
 */
export function buildRuleBasedWeeklyDraft(context) {
    const s = context.progressSnapshot;
    const tone = (s?.riskItems?.length ? '风险需关注' : '平稳推进').slice(0, 64);
    const parts = [];
    if (s) {
        parts.push(
            `待办完成 ${s.todoStats?.completed ?? 0}/${s.todoStats?.total ?? 0}；任务 ${s.taskStats?.completed ?? 0}/${s.taskStats?.total ?? 0}；工单已关闭/总数 ${s.ticketStats?.closed ?? 0}/${s.ticketStats?.total ?? 0}。`
        );
    }
    const w = context.windowActivity;
    if (w) {
        parts.push(
            `本统计窗内：新建工单 ${w.ticketsNew?.length ?? 0} 条；关闭/解决工单 ${w.ticketsResolvedOrClosedInWindow?.length ?? 0} 条；完成待办 ${w.todosCompleted?.length ?? 0} 条。`
        );
    }
    const summary = parts.join('') || '本周暂无聚合数据。';

    const risks = (s?.riskItems || []).slice(0, 8).map((r) => ({
        text: `${r.type}${r.id != null ? ` #${r.id}` : ''} ${r.title}（${r.reason}）`,
        severity: 'high',
        refs:
            r.entity === 'ticket' && r.id != null
                ? { tickets: [Number(r.id)] }
                : r.entity === 'todo' && r.id != null
                  ? { todos: [Number(r.id)] }
                  : r.entity === 'task' && r.idNum
                    ? { tasks: [Number(r.idNum)] }
                    : {},
    }));

    return {
        tone,
        summary,
        highlights: [],
        risks,
        nextSteps: [],
    };
}

/**
 * 生成项目 AI 周报草稿（LLM + 校验 + 降级）。
 * @param {number} projectId
 * @param {Date} [anchor]
 * @param {{ skipLlm?: boolean }} [options] 测试用 skipLlm
 * @returns {Promise<object>}
 */
export async function generateProjectWeeklyAiDraft(projectId, anchor = new Date(), options = {}) {
    const skipLlm = options.skipLlm === true;
    const context = await buildProjectWeeklyAiContext(projectId, anchor);
    if (!context) {
        return { ok: false, source: 'none', error: 'project_not_found', draft: null };
    }

    const allowedSets = computeAllowedEntityRefs(context);
    const ruleDraft = buildRuleBasedWeeklyDraft(context);

    const enabled = await isProjectAiWeeklyEnabled();
    if (!enabled || skipLlm) {
        return {
            ok: true,
            source: 'fallback',
            reason: !enabled ? 'ai_weekly_disabled' : 'skip_llm',
            draft: ruleDraft,
            markdown: buildWeeklyAiMarkdown(ruleDraft),
            meta: context.meta,
        };
    }

    let model;
    try {
        const res = await getAiModelForModule(
            'project_weekly_ai',
            () => getActiveAiModel('project_weekly_ai'),
            'project_weekly_ai'
        );
        model = res.model;
    } catch (err) {
        logger.warn('[WEEKLY_AI] 无可用模型，降级', { error: err?.message });
        return {
            ok: true,
            source: 'fallback',
            reason: 'no_model',
            draft: ruleDraft,
            markdown: buildWeeklyAiMarkdown(ruleDraft),
            meta: context.meta,
        };
    }

    const payloadForLlm = {
        meta: context.meta,
        project: context.project,
        windowActivity: context.windowActivity,
        progressSnapshot: context.progressSnapshot
            ? {
                  todoStats: context.progressSnapshot.todoStats,
                  taskStats: context.progressSnapshot.taskStats,
                  ticketStats: context.progressSnapshot.ticketStats,
                  riskItems: context.progressSnapshot.riskItems?.slice(0, 24),
                  eventCount: context.progressSnapshot.eventCount,
                  keyEvents: context.progressSnapshot.keyEvents?.slice(0, 12),
                  iterationBreakdown: context.progressSnapshot.iterationBreakdown,
              }
            : null,
        iterationBurndown: context.iterationBurndown,
        iterationIdsInWindow: context.iterationIdsInWindow,
        allowedEntityRefs: {
            todoIds: [...allowedSets.todoIds].sort((a, b) => a - b),
            ticketIds: [...allowedSets.ticketIds].sort((a, b) => a - b),
            taskNos: [...allowedSets.taskNos].sort((a, b) => a - b),
            rdTaskIds: [...allowedSets.rdTaskIds].sort(),
        },
    };

    const userContent = `${SCHEMA_HINT}\n\n以下为本周报事实数据（JSON，请严格依据其中 ID 写 refs）：\n${truncateJsonPayload(payloadForLlm, 90000)}`;
    const messages = [
        {
            role: 'system',
            content:
                '你是资深项目经理助理，面向已掌握上下文的读者撰写销售项目周报。禁止编造数据中不存在的工单/待办/任务编号；结论需克制、可核验。',
        },
        { role: 'user', content: userContent },
    ];

    try {
        const raw = await callAiModel(model, messages, {
            temperature: 0.35,
            max_tokens: 4096,
            _meta: { operation: 'project_weekly_ai' },
        });
        const parsed = extractJsonObjectFromText(raw);
        const draft = sanitizeWeeklyAiSections(parsed, allowedSets);
        if (!draft.summary.trim() && !(draft.highlights?.length)) {
            throw new Error('empty_llm_output');
        }
        return {
            ok: true,
            source: 'llm',
            draft,
            markdown: buildWeeklyAiMarkdown(draft),
            rawLlm: raw.slice(0, 20000),
            model: { provider: model.provider, modelName: model.modelName },
            meta: context.meta,
        };
    } catch (err) {
        logger.warn('[WEEKLY_AI] LLM 失败，降级规则摘要', { error: err?.message, projectId });
        return {
            ok: true,
            source: 'fallback',
            reason: 'llm_error',
            draft: ruleDraft,
            markdown: buildWeeklyAiMarkdown(ruleDraft),
            meta: context.meta,
            error: err?.message,
        };
    }
}
