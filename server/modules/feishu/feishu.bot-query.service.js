/**
 * 飞书机器人查询命令服务
 * 支持私聊和群聊 @机器人 查询：销售项目、迭代、个人晨报
 * 参考工单查询模式，统一命令解析 → 数据查询 → 卡片构建 → 审计日志
 */

import { createFeishuLogger } from './feishu.logger.js';
import { getProjectProgress, getIterationProgress, getPersonalDailySummary } from './feishu.automation-query.service.js';
import { buildProjectProgressCard, buildIterationProgressCard, buildPersonalDigestCard, formatGroupedRiskMarkdown } from './feishu.card-templates.js';
import {
    inviteProgressMentionOpenIds,
    prepareProgressMentionContext,
    shouldInviteForProjectProgressCard,
} from './feishu.project-progress-send.helper.js';
import {
    getProjectProgressTemplateId,
    getPersonalDigestTemplateId,
} from './feishu.automation.config.service.js';
import {
    buildProjectAiWeeklyInteractiveReply,
    isProjectAiWeeklyCommandCoolingDown,
    markProjectAiWeeklyCommandPushed,
} from './feishu.project-weekly-ai.push.service.js';
import { ENTITY_TYPES, PUSH_KINDS, getPushState } from './feishu.push-state.service.js';
import { logAction } from '../audit/audit.service.js';
import prisma from '../../utils/prisma.js';
import { requireTenantId, resolveTenantIdFromUserId } from '../../utils/tenantScope.js';

const logger = createFeishuLogger('feishu-bot-query');

const _processedEventIds = new Map();
const _mentions = [];

const QUERY_COMMANDS = {
    PROJECT_PROGRESS: 'project_progress',
    PROJECT_LIST: 'project_list',
    ITERATION_PROGRESS: 'iteration_progress',
    ITERATION_LIST: 'iteration_list',
    MY_DIGEST: 'my_digest',
    HELP: 'bot_help',
    // 销售项目群扩展命令
    PROJECT_TODOS: 'project_todos',
    PROJECT_RISKS: 'project_risks',
    PROJECT_EVENTS: 'project_events',
    PROJECT_AI_WEEKLY: 'project_ai_weekly',
    // 迭代群扩展命令
    ITERATION_TASKS: 'iteration_tasks',
    ITERATION_MY_TASKS: 'iteration_my_tasks',
    ITERATION_UNFINISHED: 'iteration_unfinished',
    // 迭代群操作命令
    ITER_COMPLETE_TASK: 'iter_complete_task',
    ITER_START_TASK: 'iter_start_task',
    ITER_PAUSE_TASK: 'iter_pause_task',
    ITER_ASSIGN_TASK: 'iter_assign_task',
    ITER_TASK_DETAIL: 'iter_task_detail',
    ITER_DISBAND: 'iter_disband',
    // 迭代群扩展操作
    ITER_ADD_FOLLOWER: 'iter_add_follower',
    ITER_ADD_FOLLOWUP: 'iter_add_followup',
    ITER_FOLLOWUP_RECORDS: 'iter_followup_records',
    ITER_ALL_FOLLOWUPS: 'iter_all_followups',
    // 销售项目群操作命令
    PROJ_COMPLETE_TODO: 'proj_complete_todo',
    PROJ_DISBAND: 'proj_disband',
    PROJ_ASSIGN_TODO: 'proj_assign_todo',
    PROJ_DETAIL: 'proj_detail',
    PROJ_FOLLOWUP_RECORDS: 'proj_followup_records',
    PROJ_ALL_FOLLOWUPS: 'proj_all_followups',
    PROJ_ADD_FOLLOWUP: 'proj_add_followup',
    ADD_FOLLOWUP_AUTO: 'add_followup_auto',
};

/**
 * 规范化查询命令文本：去零宽字符、去部分客户端残留的「@展示名 」前缀，避免「生成周报」未命中而落入其它分支或异常。
 * @param {string} text
 * @returns {string}
 */
export function normalizeBotQueryCommandText(text) {
    let line = String(text || '')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .trim();
    // 纯文本里未走富文本 at 节点时，可能仍带 @机器人名
    for (let i = 0; i < 3; i += 1) {
        const next = line.replace(/^@\S+[\s\u3000]+/u, '').trim();
        if (next === line) break;
        line = next;
    }
    return line;
}

/**
 * 解析查询命令
 * @param {string} text 用户输入（已去除 @mention 前缀）
 * @returns {{ type: string|null, args?: any }}
 */
export function parseBotQueryCommand(text) {
    const line = normalizeBotQueryCommandText(text);
    if (!line) return { type: null };

    // 个人晨报 / 今日摘要
    if (/^(?:\/)?(?:晨报|今日摘要|我的待办|my\s*digest|today)$/i.test(line)) {
        return { type: QUERY_COMMANDS.MY_DIGEST };
    }

    // 项目进展 / 项目状态 + 可选项目名/ID
    const projectMatch = line.match(/^(?:\/)?(?:项目进展|项目状态|project\s*(?:progress|status))(?:\s+(.+))?$/i);
    if (projectMatch) {
        return { type: QUERY_COMMANDS.PROJECT_PROGRESS, args: { query: projectMatch[1]?.trim() || null } };
    }

    // 项目列表 / 我的项目 + 可选搜索词（带搜索词时视为项目进展查询）
    const projListMatch = line.match(/^(?:\/)?(?:项目列表|我的项目|project\s*list|my\s*projects?)(?:\s+(.+))?$/i);
    if (projListMatch) {
        if (projListMatch[1]?.trim()) {
            return { type: QUERY_COMMANDS.PROJECT_PROGRESS, args: { query: projListMatch[1].trim() } };
        }
        return { type: QUERY_COMMANDS.PROJECT_LIST };
    }

    // AI 周报（v1.2）：销售项目群内 @ 机器人
    if (/^(?:\/)?(?:生成周报|智能周报|AI\s*周报|\/weekly|weekly)\s*$/i.test(line)) {
        return { type: QUERY_COMMANDS.PROJECT_AI_WEEKLY };
    }

    // 迭代进展 / 迭代状态 + 可选迭代名/ID
    const iterationMatch = line.match(/^(?:\/)?(?:迭代进展|迭代状态|iteration\s*(?:progress|status))(?:\s+(.+))?$/i);
    if (iterationMatch) {
        return { type: QUERY_COMMANDS.ITERATION_PROGRESS, args: { query: iterationMatch[1]?.trim() || null } };
    }

    // 迭代列表 / 我的迭代 + 可选搜索词
    const iterListMatch = line.match(/^(?:\/)?(?:迭代列表|我的迭代|iteration\s*list|my\s*iterations?)(?:\s+(.+))?$/i);
    if (iterListMatch) {
        if (iterListMatch[1]?.trim()) {
            return { type: QUERY_COMMANDS.ITERATION_PROGRESS, args: { query: iterListMatch[1].trim() } };
        }
        return { type: QUERY_COMMANDS.ITERATION_LIST };
    }

    // ─── 销售项目群扩展命令 ───
    if (/^(?:\/)?(?:待办列表|待办|项目待办|todos?)$/i.test(line)) {
        return { type: QUERY_COMMANDS.PROJECT_TODOS };
    }
    if (/^(?:\/)?(?:风险提示|风险|risks?)$/i.test(line)) {
        return { type: QUERY_COMMANDS.PROJECT_RISKS };
    }
    if (/^(?:\/)?(?:关键事件|里程碑|事件|events?)$/i.test(line)) {
        return { type: QUERY_COMMANDS.PROJECT_EVENTS };
    }

    // ─── 迭代群扩展命令 ───
    if (/^(?:\/)?(?:任务列表|全部任务|所有任务|tasks?\s*list)$/i.test(line)) {
        return { type: QUERY_COMMANDS.ITERATION_TASKS };
    }
    if (/^(?:\/)?(?:我的任务|my\s*tasks?)$/i.test(line)) {
        return { type: QUERY_COMMANDS.ITERATION_MY_TASKS };
    }
    if (/^(?:\/)?(?:未完成任务|未完成|unfinished)$/i.test(line)) {
        return { type: QUERY_COMMANDS.ITERATION_UNFINISHED };
    }

    // ─── 迭代群操作命令 ───
    const completeMatch = line.match(/^(?:\/)?(?:完成任务|完成|已完成|resolve)\s+#?(\d+)$/i);
    if (completeMatch) {
        return { type: QUERY_COMMANDS.ITER_COMPLETE_TASK, args: { taskNo: parseInt(completeMatch[1]) } };
    }
    const startMatch = line.match(/^(?:\/)?(?:开始处理|开始|继续处理|继续|start)\s+#?(\d+)$/i);
    if (startMatch) {
        return { type: QUERY_COMMANDS.ITER_START_TASK, args: { taskNo: parseInt(startMatch[1]) } };
    }
    const pauseMatch = line.match(/^(?:\/)?(?:暂停|暂停任务|pause)\s+#?(\d+)$/i);
    if (pauseMatch) {
        return { type: QUERY_COMMANDS.ITER_PAUSE_TASK, args: { taskNo: parseInt(pauseMatch[1]) } };
    }
    const assignMatch = line.match(/^(?:\/)?(?:指派|分配|assign)\s+#?(\d+)$/i);
    if (assignMatch) {
        return { type: QUERY_COMMANDS.ITER_ASSIGN_TASK, args: { taskNo: parseInt(assignMatch[1]) } };
    }
    const detailMatch = line.match(/^(?:\/)?(?:任务详情|详情|detail)\s+#?(\d+)$/i);
    if (detailMatch) {
        return { type: QUERY_COMMANDS.ITER_TASK_DETAIL, args: { taskNo: parseInt(detailMatch[1]) } };
    }
    if (/^(?:\/)?(?:解散群|解散)$/i.test(line)) {
        return { type: QUERY_COMMANDS.ITER_DISBAND };
    }

    // ─── 迭代群扩展操作（需 #编号） ───
    const addFollowerMatch = line.match(/^(?:\/)?(?:添加关注人|加关注|watch)\s+#?(\d+)/i);
    if (addFollowerMatch) {
        return { type: QUERY_COMMANDS.ITER_ADD_FOLLOWER, args: { taskNo: parseInt(addFollowerMatch[1]) } };
    }
    const followupMatch = line.match(/^(?:\/)?(?:跟进|记录|备注|comment)\s+#(\d+)\s+(.+)$/i);
    if (followupMatch) {
        return { type: QUERY_COMMANDS.ITER_ADD_FOLLOWUP, args: { taskNo: parseInt(followupMatch[1]), content: followupMatch[2].trim() } };
    }
    const followupRecordsMatch = line.match(/^(?:\/)?(?:所有跟进记录|全部跟进记录)\s+#?(\d+)$/i);
    if (followupRecordsMatch) {
        return { type: QUERY_COMMANDS.ITER_ALL_FOLLOWUPS, args: { taskNo: parseInt(followupRecordsMatch[1]) } };
    }
    const followupRecentMatch = line.match(/^(?:\/)?(?:跟进记录)\s+#?(\d+)$/i);
    if (followupRecentMatch) {
        return { type: QUERY_COMMANDS.ITER_FOLLOWUP_RECORDS, args: { taskNo: parseInt(followupRecentMatch[1]) } };
    }

    // ─── 销售项目群操作命令 ───
    if (/^(?:\/)?(?:项目内容|项目全文|项目详情|project\s*detail)$/i.test(line)) {
        return { type: QUERY_COMMANDS.PROJ_DETAIL };
    }
    const todoAssignMatch = line.match(/^(?:\/)?(?:指派待办|指派)\s+(.+?)(?:\s|$)/i);
    if (todoAssignMatch && !assignMatch) {
        return { type: QUERY_COMMANDS.PROJ_ASSIGN_TODO, args: { title: todoAssignMatch[1].trim() } };
    }
    const todoCompleteMatch = line.match(/^(?:\/)?(?:完成待办|完成)\s+(.+)$/i);
    if (todoCompleteMatch && !completeMatch) {
        return { type: QUERY_COMMANDS.PROJ_COMPLETE_TODO, args: { title: todoCompleteMatch[1].trim() } };
    }
    // 跟进记录 / 所有跟进记录（无 #编号，上下文相关 → 销售项目群内查看项目待办跟进）
    if (/^(?:\/)?(?:所有跟进记录|全部跟进记录)$/i.test(line)) {
        return { type: QUERY_COMMANDS.PROJ_ALL_FOLLOWUPS };
    }
    if (/^(?:\/)?(?:跟进记录)$/i.test(line)) {
        return { type: QUERY_COMMANDS.PROJ_FOLLOWUP_RECORDS };
    }

    // ─── 通用跟进命令（无 #编号，根据群上下文路由） ───
    const genericFollowupMatch = line.match(/^(?:\/)?(?:跟进|备注|comment)\s+(.+)$/i);
    if (genericFollowupMatch) {
        const content = genericFollowupMatch[1].trim();
        if (content && !/^#\d+/.test(content) && content !== '记录') {
            return { type: QUERY_COMMANDS.ADD_FOLLOWUP_AUTO, args: { content } };
        }
    }

    return { type: null };
}

/**
 * 处理查询命令并返回结果
 * @param {string} chatId 会话 ID
 * @param {Object} message 飞书消息对象（含 sender）
 * @param {string} text 用户文本
 * @param {Object} [context] 群上下文 { groupType, projectId, iterationId }
 * @returns {Promise<{ handled: boolean, sendCard?: Object, response?: string, alreadySent?: boolean }>}
 */
export async function handleBotQueryCommand(chatId, message, text, context = {}) {
    const parsed = parseBotQueryCommand(text);
    if (!parsed.type) return { handled: false };

    const senderOpenId = message?.sender?.sender_id?.open_id;
    const contextTenantId = context?.tenantId
        ? requireTenantId(context.tenantId, 'handleBotQueryCommand')
        : null;
    const userId = await resolveUserId(senderOpenId, contextTenantId);

    logger.info('[BOT_QUERY] 命令匹配', { type: parsed.type, chatId, userId, args: parsed.args });

    try {
        let result;

        switch (parsed.type) {
            case QUERY_COMMANDS.MY_DIGEST:
                result = await handleMyDigest(userId, chatId);
                break;
            case QUERY_COMMANDS.PROJECT_PROGRESS:
                result = await handleProjectProgress(parsed.args?.query, userId, context, chatId);
                break;
            case QUERY_COMMANDS.PROJECT_LIST:
                result = await handleProjectList(userId);
                break;
            case QUERY_COMMANDS.ITERATION_PROGRESS:
                result = await handleIterationProgress(parsed.args?.query, userId, context);
                break;
            case QUERY_COMMANDS.ITERATION_LIST:
                result = await handleIterationList(userId);
                break;
            // 销售项目群扩展命令
            case QUERY_COMMANDS.PROJECT_TODOS:
                result = await handleProjectTodos(userId, context);
                break;
            case QUERY_COMMANDS.PROJECT_RISKS:
                result = await handleProjectRisks(userId, context, chatId);
                break;
            case QUERY_COMMANDS.PROJECT_EVENTS:
                result = await handleProjectEvents(userId, context);
                break;
            case QUERY_COMMANDS.PROJECT_AI_WEEKLY:
                result = await handleProjectAiWeekly(userId, context, chatId);
                break;
            // 迭代群扩展命令
            case QUERY_COMMANDS.ITERATION_TASKS:
                result = await handleIterationTasks(userId, context);
                break;
            case QUERY_COMMANDS.ITERATION_MY_TASKS:
                result = await handleIterationMyTasks(userId, context);
                break;
            case QUERY_COMMANDS.ITERATION_UNFINISHED:
                result = await handleIterationUnfinished(userId, context);
                break;
            // 迭代群操作命令
            case QUERY_COMMANDS.ITER_COMPLETE_TASK:
                result = await handleIterChangeStatus(userId, context, parsed.args?.taskNo, 'Closed');
                break;
            case QUERY_COMMANDS.ITER_START_TASK:
                result = await handleIterChangeStatus(userId, context, parsed.args?.taskNo, 'InProgress');
                break;
            case QUERY_COMMANDS.ITER_PAUSE_TASK:
                result = await handleIterChangeStatus(userId, context, parsed.args?.taskNo, 'Suspended');
                break;
            case QUERY_COMMANDS.ITER_ASSIGN_TASK:
                result = await handleIterAssignTask(userId, context, parsed.args?.taskNo, message);
                break;
            case QUERY_COMMANDS.ITER_TASK_DETAIL:
                result = await handleIterTaskDetail(userId, context, parsed.args?.taskNo);
                break;
            // 迭代群扩展操作
            case QUERY_COMMANDS.ITER_ADD_FOLLOWER:
                result = await handleIterAddFollower(userId, context, parsed.args?.taskNo, message);
                break;
            case QUERY_COMMANDS.ITER_ADD_FOLLOWUP:
                result = await handleIterAddFollowup(userId, context, parsed.args?.taskNo, parsed.args?.content);
                break;
            case QUERY_COMMANDS.ITER_FOLLOWUP_RECORDS:
                result = await handleIterFollowupRecords(userId, context, parsed.args?.taskNo, 5);
                break;
            case QUERY_COMMANDS.ITER_ALL_FOLLOWUPS:
                result = await handleIterFollowupRecords(userId, context, parsed.args?.taskNo, 0);
                break;
            case QUERY_COMMANDS.ITER_DISBAND:
            case QUERY_COMMANDS.PROJ_DISBAND:
                result = await handleGroupDisband(userId, context, chatId);
                break;
            // 销售项目群操作命令
            case QUERY_COMMANDS.PROJ_COMPLETE_TODO:
                result = await handleProjCompleteTodo(userId, context, parsed.args?.title);
                break;
            case QUERY_COMMANDS.PROJ_ASSIGN_TODO:
                result = await handleProjAssignTodo(userId, context, parsed.args?.title, message);
                break;
            case QUERY_COMMANDS.PROJ_DETAIL:
                result = await handleProjDetail(userId, context);
                break;
            case QUERY_COMMANDS.PROJ_FOLLOWUP_RECORDS:
                result = await handleProjFollowupRecords(userId, context, 5);
                break;
            case QUERY_COMMANDS.PROJ_ALL_FOLLOWUPS:
                result = await handleProjFollowupRecords(userId, context, 0);
                break;
            case QUERY_COMMANDS.PROJ_ADD_FOLLOWUP:
                result = await handleProjAddFollowup(userId, context, parsed.args?.todoTitle, parsed.args?.content);
                break;
            case QUERY_COMMANDS.ADD_FOLLOWUP_AUTO:
                result = await handleAddFollowupAuto(userId, context, parsed.args?.content);
                break;
            default:
                return { handled: false };
        }

        const outcome = result?.sendCard ? 'card_sent' : (result?.response ? 'text_reply' : 'no_data');
        const denied = typeof result?.response === 'string' && /无权|不是.*成员/.test(result.response);
        await writeBotQueryAudit(parsed.type, userId, senderOpenId, chatId, parsed.args, denied ? 'access_denied' : outcome);

        return result;
    } catch (err) {
        logger.error('[BOT_QUERY] 查询处理失败', { type: parsed.type, error: err?.message });
        await writeBotQueryAudit(parsed.type, userId, senderOpenId, chatId, parsed.args, 'error').catch(() => {});
        return { handled: true, response: '查询失败，请稍后重试。如问题持续请联系管理员。' };
    }
}

// ─── 具体查询处理 ───

async function handleMyDigest(userId, _chatId) {
    if (!userId) {
        return { handled: true, response: '⚠️ 无法识别你的身份，请确认你的飞书账号已关联系统用户。' };
    }

    const data = await getPersonalDailySummary(userId);
    if (!data) {
        return { handled: true, response: '暂无今日摘要数据。' };
    }

    const templateId = await getPersonalDigestTemplateId();
    const card = buildPersonalDigestCard(data, templateId);
    return { handled: true, sendCard: card };
}

async function handleProjectProgress(query, userId, context, chatId) {
    const tenantId = context?.tenantId
        ? requireTenantId(context.tenantId, 'handleProjectProgress')
        : requireTenantId(await resolveTenantIdFromUserId(userId), 'handleProjectProgress');

    let projectId = context?.projectId;

    if (!projectId && query) {
        const project = await prisma.projects.findFirst({
            where: {
                tenant_id: tenantId,
                OR: [
                    { name: { contains: query } },
                    { id: isNaN(Number(query)) ? undefined : Number(query) },
                ].filter(Boolean),
            },
            select: { id: true, members: true, tenant_id: true },
        });
        if (project) {
            if (!isProjectMember(project.members, userId)) {
                return { handled: true, response: `你不是项目「${query}」的成员，无权查看。` };
            }
            projectId = project.id;
        }
    }

    if (!projectId && !query) {
        return { handled: true, response: '请指定项目名称，例如：`项目进展 客户数据治理`\n或使用 `项目列表` 查看你参与的项目。' };
    }

    if (!projectId) {
        return { handled: true, response: `未找到名称包含「${query}」的项目。使用 \`项目列表\` 查看你参与的项目。` };
    }

    const project = await prisma.projects.findUnique({
        where: { id: projectId, tenant_id: tenantId },
        select: { created_at: true, tenant_id: true },
    });

    const data = await getProjectProgress(projectId, tenantId);
    if (!data) {
        return { handled: true, response: '无法获取项目进展数据。' };
    }

    const createdAt = project?.created_at ? new Date(project.created_at) : null;
    data.dayIndex = createdAt ? Math.max(1, Math.ceil((Date.now() - createdAt.getTime()) / 86400000)) : 1;
    const baseUrl = (process.env.APP_URL || 'https://your-domain.example.com').replace(/\/$/, '');
    data.projectUrl = `${baseUrl}/projects/${projectId}`;

    const templateId = await getProjectProgressTemplateId();
    const meta = await prepareProgressMentionContext(data);
    if (shouldInviteForProjectProgressCard(chatId, context, projectId)) {
        await inviteProgressMentionOpenIds(chatId, meta.feishuUserIds);
    }
    const card = buildProjectProgressCard({
        ...data,
        mentionOpenIdByUserId: meta.mentionOpenIdByUserId,
        mentionDisplayNameByUserId: meta.mentionDisplayNameByUserId,
    }, templateId);
    return { handled: true, sendCard: card };
}

async function handleProjectAiWeekly(userId, context, _chatId) {
    const { projectId, error } = await resolveProjectIdFromContext(userId, context);
    if (error) return { handled: true, response: error };

    if (!chatId) {
        return { handled: true, response: '请在销售项目群内使用「生成周报」，或先绑定项目飞书群。' };
    }

    if (await isProjectAiWeeklyCommandCoolingDown(projectId)) {
        const state = await getPushState(
            ENTITY_TYPES.PROJECT,
            String(projectId),
            PUSH_KINDS.PROJECT_AI_WEEKLY_CMD
        );
        const { getProjectAiWeeklyCooldownSec } = await import('./feishu.automation.config.service.js');
        const sec = await getProjectAiWeeklyCooldownSec();
        const elapsed = state?.last_pushed_at
            ? (Date.now() - new Date(state.last_pushed_at).getTime()) / 1000
            : 0;
        const left = Math.max(1, Math.ceil(sec - elapsed));
        return { handled: true, response: `生成过于频繁，请约 ${left} 秒后再试。` };
    }

    try {
        const built = await buildProjectAiWeeklyInteractiveReply(projectId, new Date());
        if (!built.ok) {
            return { handled: true, response: '暂无法生成周报，请稍后重试。' };
        }

        await markProjectAiWeeklyCommandPushed(projectId);
        logger.info('[BOT_QUERY] project_ai_weekly sent', { projectId, source: built.source });
        return { handled: true, sendCard: built.sendCard };
    } catch (err) {
        logger.error('[BOT_QUERY] project_ai_weekly 未捕获异常', {
            projectId,
            error: err?.message,
            stack: typeof err?.stack === 'string' ? err.stack.slice(0, 800) : undefined,
        });
        return { handled: true, response: '暂无法生成周报，请稍后重试。' };
    }
}

async function handleProjectList(userId) {
    const tenantId = requireTenantId(await resolveTenantIdFromUserId(userId), 'handleProjectList');

    const allProjects = await prisma.projects.findMany({
        where: { status: { notIn: ['Completed'] }, tenant_id: tenantId },
        select: { id: true, name: true, status: true, delivery_status: true, members: true },
        orderBy: { updated_at: 'desc' },
    });

    const projects = userId
        ? allProjects.filter(p => isProjectMember(p.members, userId))
        : allProjects;

    if (projects.length === 0) {
        return { handled: true, response: '你暂无参与的进行中销售项目。' };
    }

    const display = projects.slice(0, 15);

    const STATUS_COLOR = {
        '交付中': 'blue', '未开始': 'grey', '已完成': 'green', '已暂停': 'orange',
        '规划中': 'grey', '进行中': 'blue',
    };

    const rows = display.map(p => {
        const label = mapDeliveryStatusLabel(p.delivery_status) || mapProjectStatusLabel(p.status) || '-';
        const color = STATUS_COLOR[label] || 'grey';
        return `• **${p.name}**　<font color="${color}">${label}</font>`;
    });

    const elements = [
        { tag: 'markdown', content: rows.join('\n') },
    ];

    if (projects.length > 15) {
        elements.push({ tag: 'markdown', content: `\n...还有 ${projects.length - 15} 个项目` });
    }

    elements.push({
        tag: 'note',
        elements: [{ tag: 'plain_text', content: '💡 输入「项目进展 项目名」查看详情' }],
    });

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: {
                    title: { tag: 'plain_text', content: `📂 你参与的销售项目（${projects.length} 个）` },
                    template: 'blue',
                },
                elements,
            },
        },
    };
}

async function handleIterationProgress(query, userId, context) {
    let iterationId = context?.iterationId;
    let tenantId = context?.tenantId
        ? requireTenantId(context.tenantId, 'handleIterationProgress')
        : null;

    if (!iterationId && query) {
        const safeTenantId = tenantId || requireTenantId(await resolveTenantIdFromUserId(userId), 'handleIterationProgress');
        const iteration = await prisma.product_iterations.findFirst({
            where: { name: { contains: query }, tenant_id: safeTenantId },
            select: { id: true, member_ids: true, tenant_id: true },
            orderBy: { updated_at: 'desc' },
        });
        if (iteration) {
            if (!isIterationMember(iteration.member_ids, userId)) {
                return { handled: true, response: `你不是迭代「${query}」的成员，无权查看。` };
            }
            iterationId = iteration.id;
            tenantId = iteration.tenant_id;
        }
    }

    if (!iterationId && !query) {
        return { handled: true, response: '请指定迭代名称，例如：`迭代进展 v2.3`\n或使用 `迭代列表` 查看你参与的迭代。' };
    }

    if (!iterationId) {
        return { handled: true, response: `未找到名称包含「${query}」的迭代。使用 \`迭代列表\` 查看你参与的迭代。` };
    }

    if (!tenantId && iterationId) {
        const iter = await prisma.product_iterations.findUnique({
            where: { id: iterationId },
            select: { tenant_id: true },
        });
        tenantId = iter?.tenant_id;
    }

    const data = await getIterationProgress(iterationId, tenantId);
    if (!data) {
        return { handled: true, response: '无法获取迭代进展数据。' };
    }

    const inProgressAt = data.inProgressAt ? new Date(data.inProgressAt) : null;
    data.dayIndex = inProgressAt ? Math.max(1, Math.ceil((Date.now() - inProgressAt.getTime()) / 86400000)) : 1;
    const baseUrl = (process.env.APP_URL || 'https://your-domain.example.com').replace(/\/$/, '');
    data.iterationUrl = `${baseUrl}/productroadmap/iterations/${iterationId}`;

    const card = buildIterationProgressCard(data);
    return { handled: true, sendCard: card };
}

async function handleIterationList(userId) {
    const tenantId = requireTenantId(await resolveTenantIdFromUserId(userId), 'handleIterationList');

    const allIterations = await prisma.product_iterations.findMany({
        where: { status: { in: ['InProgress', 'Planned'] }, tenant_id: tenantId },
        select: { id: true, name: true, status: true, start_date: true, end_date: true, member_ids: true, created_by: true },
        orderBy: { end_date: 'asc' },
    });

    let iterations;
    if (userId) {
        const userTaskIterationIds = await prisma.rd_tasks.findMany({
            where: { assigned_to: userId, iteration_id: { not: null }, tenant_id: tenantId },
            select: { iteration_id: true },
            distinct: ['iteration_id'],
        });
        const taskIterIds = new Set(userTaskIterationIds.map(t => t.iteration_id));
        iterations = allIterations.filter(iter =>
            isIterationMember(iter.member_ids, userId)
            || taskIterIds.has(iter.id)
            || (iter.created_by && parseInt(iter.created_by) === userId)
        );
    } else {
        iterations = allIterations;
    }

    if (iterations.length === 0) {
        return { handled: true, response: '你暂无参与的进行中或计划中迭代。' };
    }

    const display = iterations.slice(0, 15);

    const rows = display.map(iter => {
        const endStr = iter.end_date
            ? new Date(iter.end_date).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Shanghai' })
            : '-';
        const isInProgress = iter.status === 'InProgress';
        const statusIcon = isInProgress ? '🟢' : '⏳';
        const statusText = isInProgress ? '进行中' : (mapIterationStatusLabel(iter.status) || '计划中');
        const color = isInProgress ? 'green' : 'grey';
        return `• **${iter.name}**　<font color="${color}">${statusIcon} ${statusText}</font>　截止 ${endStr}`;
    });

    const elements = [
        { tag: 'markdown', content: rows.join('\n') },
    ];

    if (iterations.length > 15) {
        elements.push({ tag: 'markdown', content: `\n...还有 ${iterations.length - 15} 个迭代` });
    }

    elements.push({
        tag: 'note',
        elements: [{ tag: 'plain_text', content: '💡 输入「迭代进展 迭代名」查看详情' }],
    });

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: {
                    title: { tag: 'plain_text', content: `📦 你参与的迭代（${iterations.length} 个）` },
                    template: 'indigo',
                },
                elements,
            },
        },
    };
}

// ─── 销售项目群扩展命令 ───

const TASK_STATUS_LABELS = {
    Pending: '待处理', InProgress: '处理中', ReadyForTest: '待测试',
    Testing: '测试中', TestFailed: '测试失败', Closed: '已完成',
    Rejected: '已拒绝', Suspended: '已暂停',
    // Legacy labels
    New: '新建', Developing: '开发中', Developed: '已开发',
    'Ready for Testing': '待测试', Tested: '已测试',
    'Test Failed': '测试失败', Online: '已上线', Deployed: '已部署',
    'On Hold': '暂停',
};

function mapTaskStatus(s) { return TASK_STATUS_LABELS[s] || s || '-'; }

async function resolveProjectIdFromContext(userId, context) {
    const projectId = context?.projectId;
    if (!projectId) return { error: '此命令需在销售项目群内使用，或使用 `项目进展 <项目名>` 指定项目。' };

    let tenantId = context?.tenantId
        ? requireTenantId(context.tenantId, 'resolveProjectIdFromContext')
        : null;

    if (userId) {
        if (!tenantId) {
            tenantId = requireTenantId(await resolveTenantIdFromUserId(userId), 'resolveProjectIdFromContext');
        }
        const project = await prisma.projects.findUnique({
            where: { id: projectId, tenant_id: tenantId },
            select: { members: true, tenant_id: true },
        });
        if (!project) return { error: '未找到项目信息。' };
        tenantId = project.tenant_id;
        if (!isProjectMember(project.members, userId)) {
            return { error: '你不是此项目的成员，无权查看。' };
        }
    }

    return { projectId, tenantId };
}

async function handleProjectTodos(userId, context) {
    const { projectId, tenantId, error } = await resolveProjectIdFromContext(userId, context);
    if (error) return { handled: true, response: error };
    if (!userId) return { handled: true, response: '⚠️ 无法识别你的身份，请确认飞书账号已关联系统用户。' };

    const todos = await prisma.todos.findMany({
        where: { project_id: projectId, assigned_to: userId, tenant_id: tenantId },
        select: { id: true, title: true, status: true, due_date: true },
        orderBy: [{ status: 'asc' }, { due_date: 'asc' }],
    });
    if (todos.length === 0) return { handled: true, response: '你在此项目暂无分配的待办。' };

    const now = new Date();
    const pending = todos.filter(t => t.status !== 'Completed');
    const done = todos.filter(t => t.status === 'Completed');

    const rows = pending.slice(0, 15).map(t => {
        const overdue = t.due_date && new Date(t.due_date) < now ? ' 🔴超期' : '';
        const dueStr = t.due_date ? `　截止 ${new Date(t.due_date).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Shanghai' })}` : '';
        return `• ${t.title}${dueStr}${overdue}`;
    });

    const elements = [
        { tag: 'markdown', content: rows.join('\n') },
    ];
    if (pending.length > 15) elements.push({ tag: 'markdown', content: `...还有 ${pending.length - 15} 项` });
    elements.push({
        tag: 'note',
        elements: [{ tag: 'plain_text', content: `✅ 已完成 ${done.length} 项 · ⏳ 未完成 ${pending.length} 项` }],
    });

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: `📋 我的项目待办（${todos.length} 项）` }, template: 'blue' },
                elements,
            },
        },
    };
}

async function handleProjectRisks(userId, context, chatId) {
    const { projectId, tenantId, error } = await resolveProjectIdFromContext(userId, context);
    if (error) return { handled: true, response: error };

    const data = await getProjectProgress(projectId, tenantId);
    if (!data) return { handled: true, response: '无法获取项目数据。' };

    const risks = data.riskItems || [];
    if (risks.length === 0) {
        return { handled: true, sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: '✅ 无风险项' }, template: 'green' },
                elements: [{ tag: 'markdown', content: '当前项目无超期待办或高优任务风险。' }],
            },
        }};
    }

    const mentionSlice = { riskItems: risks, projectOwnerId: data.projectOwnerId };
    const meta = await prepareProgressMentionContext(mentionSlice);
    if (shouldInviteForProjectProgressCard(chatId, context, projectId)) {
        await inviteProgressMentionOpenIds(chatId, meta.feishuUserIds);
    }
    const rowData = {
        mentionOpenIdByUserId: meta.mentionOpenIdByUserId,
        mentionDisplayNameByUserId: meta.mentionDisplayNameByUserId,
    };
    const groupedMarkdown = formatGroupedRiskMarkdown(risks.slice(0, 24), rowData);

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: `⚠️ 风险提示（${risks.length} 项）` }, template: 'red' },
                elements: [
                    { tag: 'markdown', content: groupedMarkdown },
                    ...(risks.length > 24 ? [{ tag: 'markdown', content: `...还有 ${risks.length - 24} 项` }] : []),
                ],
            },
        },
    };
}

async function handleProjectEvents(userId, context) {
    const { projectId, tenantId, error } = await resolveProjectIdFromContext(userId, context);
    if (error) return { handled: true, response: error };

    const data = await getProjectProgress(projectId, tenantId);
    if (!data) return { handled: true, response: '无法获取项目数据。' };

    const events = data.keyEvents || [];
    if (events.length === 0) return { handled: true, response: '暂无里程碑事件记录。' };

    const rows = events.slice(0, 15).map(e =>
        `• **${e.date}**　${e.title}${e.userName ? `　<font color="grey">${e.userName}</font>` : ''}`
    );

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: `📅 关键事件（${events.length} 项）` }, template: 'purple' },
                elements: [
                    { tag: 'markdown', content: rows.join('\n') },
                    ...(events.length > 15 ? [{ tag: 'markdown', content: `...还有 ${events.length - 15} 项` }] : []),
                ],
            },
        },
    };
}

// ─── 迭代群扩展命令 ───

async function resolveIterationIdFromContext(userId, context) {
    const iterationId = context?.iterationId;
    if (!iterationId) return { error: '此命令需在迭代群内使用，或使用 `迭代进展 <迭代名>` 指定迭代。' };

    let tenantId = context?.tenantId
        ? requireTenantId(context.tenantId, 'resolveIterationIdFromContext')
        : null;

    if (userId) {
        if (!tenantId) {
            tenantId = requireTenantId(await resolveTenantIdFromUserId(userId), 'resolveIterationIdFromContext');
        }
        const iteration = await prisma.product_iterations.findUnique({
            where: { id: iterationId, tenant_id: tenantId },
            select: { member_ids: true, created_by: true, tenant_id: true },
        });
        if (!iteration) return { error: '未找到迭代信息。' };
        tenantId = iteration.tenant_id;
        const isOwner = iteration.created_by && parseInt(iteration.created_by) === userId;
        if (!isOwner && !isIterationMember(iteration.member_ids, userId)) {
            const hasTask = await prisma.rd_tasks.findFirst({
                where: { iteration_id: iterationId, assigned_to: userId, tenant_id: tenantId },
                select: { id: true },
            });
            if (!hasTask) return { error: '你不是此迭代的成员，无权查看。' };
        }
    }

    return { iterationId, tenantId };
}

async function handleIterationTasks(userId, context) {
    const { iterationId, tenantId, error } = await resolveIterationIdFromContext(userId, context);
    if (error) return { handled: true, response: error };
    if (!userId) return { handled: true, response: '⚠️ 无法识别你的身份，请确认飞书账号已关联系统用户。' };

    const tasks = await prisma.rd_tasks.findMany({
        where: { iteration_id: iterationId, parent_id: null, assigned_to: userId, tenant_id: tenantId },
        select: { id: true, title: true, status: true, priority: true, task_no: true, due_date: true },
        orderBy: [{ status: 'asc' }, { priority: 'desc' }],
    });
    if (tasks.length === 0) return { handled: true, response: '你在本迭代暂无分配的任务。' };

    const COMPLETED = ['Closed', 'Online', 'Deployed', 'Tested'];
    const now = new Date();
    const doneCount = tasks.filter(t => COMPLETED.includes(t.status)).length;

    const rows = tasks.slice(0, 20).map(t => {
        const no = t.task_no != null ? `#${t.task_no}` : `#${t.id}`;
        const done = COMPLETED.includes(t.status);
        const overdue = !done && t.due_date && new Date(t.due_date) < now ? ' 🔴超期' : '';
        const statusText = mapTaskStatus(t.status);
        return `• ${no} ${t.title}　<font color="${done ? 'green' : 'grey'}">${statusText}</font>${overdue}`;
    });

    const elements = [{ tag: 'markdown', content: rows.join('\n') }];
    if (tasks.length > 20) elements.push({ tag: 'markdown', content: `...还有 ${tasks.length - 20} 项` });
    elements.push({
        tag: 'note',
        elements: [{ tag: 'plain_text', content: `你的任务 ${tasks.length} 项 · ✅ ${doneCount} · ⏳ ${tasks.length - doneCount}` }],
    });

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: `📋 我的迭代任务（${tasks.length} 项）` }, template: 'indigo' },
                elements,
            },
        },
    };
}

async function handleIterationMyTasks(userId, context) {
    const { iterationId, error } = await resolveIterationIdFromContext(userId, context);
    if (error) return { handled: true, response: error };
    if (!userId) return { handled: true, response: '⚠️ 无法识别你的身份，请确认飞书账号已关联系统用户。' };

    const tasks = await prisma.rd_tasks.findMany({
        where: { iteration_id: iterationId, parent_id: null, assigned_to: userId },
        select: { id: true, title: true, status: true, priority: true, task_no: true, due_date: true },
        orderBy: [{ status: 'asc' }, { priority: 'desc' }],
    });
    if (tasks.length === 0) return { handled: true, response: '你在本迭代暂无分配的任务。' };

    const COMPLETED = ['Closed', 'Online', 'Deployed', 'Tested'];
    const now = new Date();

    const rows = tasks.slice(0, 20).map(t => {
        const no = t.task_no != null ? `#${t.task_no}` : `#${t.id}`;
        const done = COMPLETED.includes(t.status);
        const overdue = !done && t.due_date && new Date(t.due_date) < now ? ' 🔴' : '';
        const statusText = mapTaskStatus(t.status);
        return `• ${no} ${t.title}　<font color="${done ? 'green' : 'grey'}">${statusText}</font>${overdue}`;
    });

    const doneCount = tasks.filter(t => COMPLETED.includes(t.status)).length;
    const elements = [{ tag: 'markdown', content: rows.join('\n') }];
    if (tasks.length > 20) elements.push({ tag: 'markdown', content: `...还有 ${tasks.length - 20} 项` });
    elements.push({
        tag: 'note',
        elements: [{ tag: 'plain_text', content: `你的任务 ${tasks.length} 项 · ✅ ${doneCount} · ⏳ ${tasks.length - doneCount}` }],
    });

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: `👤 我的迭代任务（${tasks.length} 项）` }, template: 'blue' },
                elements,
            },
        },
    };
}

async function handleIterationUnfinished(userId, context) {
    const { iterationId, tenantId, error } = await resolveIterationIdFromContext(userId, context);
    if (error) return { handled: true, response: error };
    if (!userId) return { handled: true, response: '⚠️ 无法识别你的身份，请确认飞书账号已关联系统用户。' };

    const COMPLETED = ['Closed', 'Online', 'Deployed', 'Tested'];
    const tasks = await prisma.rd_tasks.findMany({
        where: { iteration_id: iterationId, parent_id: null, assigned_to: userId, tenant_id: tenantId, status: { notIn: COMPLETED } },
        select: { id: true, title: true, status: true, priority: true, task_no: true, due_date: true },
        orderBy: [{ priority: 'desc' }, { due_date: 'asc' }],
    });
    if (tasks.length === 0) {
        return { handled: true, sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: '🎉 你的任务全部完成' }, template: 'green' },
                elements: [{ tag: 'markdown', content: '你在本迭代的任务均已完成！' }],
            },
        }};
    }

    const now = new Date();
    const PRIORITY_ORDER = { Critical: 0, High: 1, Medium: 2, Low: 3 };
    const sorted = [...tasks].sort((a, b) => (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9));

    const rows = sorted.slice(0, 20).map(t => {
        const no = t.task_no != null ? `#${t.task_no}` : `#${t.id}`;
        const overdue = t.due_date && new Date(t.due_date) < now ? ' 🔴超期' : '';
        const priColor = (t.priority === 'Critical' || t.priority === 'High') ? 'red' : 'grey';
        const statusText = mapTaskStatus(t.status);
        return `• ${no} ${t.title}　<font color="${priColor}">${t.priority || '-'}</font>　<font color="grey">${statusText}</font>${overdue}`;
    });

    const elements = [{ tag: 'markdown', content: rows.join('\n') }];
    if (tasks.length > 20) elements.push({ tag: 'markdown', content: `...还有 ${tasks.length - 20} 项` });

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: `⏳ 我的未完成任务（${tasks.length} 项）` }, template: 'orange' },
                elements,
            },
        },
    };
}

// ─── 迭代操作命令 ───

async function findTaskByNo(iterationId, taskNo, userId, tenantId) {
    const safeTenantId = requireTenantId(tenantId, 'findTaskByNo');
    const task = await prisma.rd_tasks.findFirst({
        where: { iteration_id: iterationId, task_no: taskNo, parent_id: null, tenant_id: safeTenantId },
        select: { id: true, title: true, status: true, priority: true, assigned_to: true, task_no: true, due_date: true, category: true, description: true, created_by: true, follower_ids: true },
    });
    if (!task) return { error: `未找到任务 #${taskNo}。` };
    if (task.assigned_to !== userId && task.created_by !== userId) {
        return { error: `任务 #${taskNo} 不是你的任务，无权操作。` };
    }
    return { task };
}

async function handleIterChangeStatus(userId, context, taskNo, targetStatus) {
    const { iterationId, tenantId, error: ctxErr } = await resolveIterationIdFromContext(userId, context);
    if (ctxErr) return { handled: true, response: ctxErr };
    if (!userId) return { handled: true, response: '⚠️ 无法识别你的身份。' };

    const { task, error: taskErr } = await findTaskByNo(iterationId, taskNo, userId, tenantId);
    if (taskErr) return { handled: true, response: taskErr };

    const STATUS_LABELS = { Closed: '已完成', InProgress: '处理中', Suspended: '已暂停', Online: '已上线', Developing: '开发中', 'On Hold': '暂停' };
    const label = STATUS_LABELS[targetStatus] || targetStatus;

    if (task.status === targetStatus) {
        return { handled: true, response: `任务 #${taskNo} 已处于「${label}」状态，无需变更。` };
    }

    const { updateTaskStatus } = await import('../rd_projects/rdProject.service.js');
    await updateTaskStatus(String(userId), 'FeishuBot', null, task.id, targetStatus);

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: '✅ 任务状态已更新' }, template: 'green' },
                elements: [
                    { tag: 'markdown', content: `**#${taskNo}** ${task.title}\n状态：${mapTaskStatus(task.status)} → <font color="green">${label}</font>` },
                ],
            },
        },
    };
}

async function handleIterAssignTask(userId, context, taskNo, message) {
    const { iterationId, tenantId, error: ctxErr } = await resolveIterationIdFromContext(userId, context);
    if (ctxErr) return { handled: true, response: ctxErr };
    if (!userId) return { handled: true, response: '⚠️ 无法识别你的身份。' };

    const { task, error: taskErr } = await findTaskByNo(iterationId, taskNo, userId, tenantId);
    if (taskErr) return { handled: true, response: taskErr };

    const feishuGroupServiceMod = (await import('./feishu.group.service.js')).default;
    const mentionList = await feishuGroupServiceMod.getMentionedOpenIdsExcludingBot(message);
    if (!mentionList || mentionList.length === 0) {
        return { handled: true, response: `请 @某人 来指派任务，例如：\`指派 #${taskNo} @某人\`` };
    }

    const first = mentionList[0];
    const targetOpenId = first.openId || first.userId;
    const targetUserId = await resolveUserId(targetOpenId);
    if (!targetUserId) {
        return { handled: true, response: `无法识别被指派人「${first.mentionName || '?'}」，请确认其飞书账号已关联系统用户。` };
    }

    const targetUser = await prisma.users.findUnique({ where: { id: targetUserId, tenant_id: tenantId }, select: { name: true } });

    await prisma.rd_tasks.update({
        where: { id: task.id, tenant_id: tenantId },
        data: { assigned_to: targetUserId, updated_at: new Date() },
    });

    await logAction(String(userId), 'FeishuBot', 'ASSIGN', 'RDTask', task.id, `Bot assigned #${taskNo} to user ${targetUserId}`, null, tenantId);

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: '✅ 任务已指派' }, template: 'green' },
                elements: [
                    { tag: 'markdown', content: `**#${taskNo}** ${task.title}\n负责人已变更为 **${targetUser?.name || first.mentionName || `用户${targetUserId}`}**` },
                ],
            },
        },
    };
}

async function handleIterTaskDetail(userId, context, taskNo) {
    const { iterationId, tenantId, error: ctxErr } = await resolveIterationIdFromContext(userId, context);
    if (ctxErr) return { handled: true, response: ctxErr };
    if (!userId) return { handled: true, response: '⚠️ 无法识别你的身份。' };

    const task = await prisma.rd_tasks.findFirst({
        where: { iteration_id: iterationId, task_no: taskNo, parent_id: null, tenant_id: tenantId },
        select: {
            id: true, title: true, status: true, priority: true, assigned_to: true, task_no: true,
            due_date: true, category: true, description: true, created_by: true, created_at: true,
        },
    });
    if (!task) return { handled: true, response: `未找到任务 #${taskNo}。` };
    if (task.assigned_to !== userId && task.created_by !== userId) {
        return { handled: true, response: `任务 #${taskNo} 与你无关，无权查看详情。` };
    }

    const [assignee, creator] = await Promise.all([
        task.assigned_to ? prisma.users.findUnique({ where: { id: task.assigned_to, tenant_id: tenantId }, select: { name: true } }) : null,
        task.created_by ? prisma.users.findUnique({ where: { id: task.created_by, tenant_id: tenantId }, select: { name: true } }) : null,
    ]);

    const followups = await prisma.rd_task_followups.findMany({
        where: { task_id: task.id, tenant_id: tenantId },
        orderBy: { created_at: 'desc' },
        take: 5,
        include: { users: { select: { name: true } } },
    });

    const desc = task.description ? task.description.replace(/<[^>]*>/g, '').slice(0, 200) : '无';
    const dueStr = task.due_date ? new Date(task.due_date).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Shanghai' }) : '未设置';
    const baseUrl = (process.env.APP_URL || 'https://your-domain.example.com').replace(/\/$/, '');

    const elements = [
        {
            tag: 'div',
            fields: [
                { is_short: true, text: { tag: 'lark_md', content: `**状态**\n${mapTaskStatus(task.status)}` } },
                { is_short: true, text: { tag: 'lark_md', content: `**优先级**\n${task.priority || '-'}` } },
            ],
        },
        {
            tag: 'div',
            fields: [
                { is_short: true, text: { tag: 'lark_md', content: `**负责人**\n${assignee?.name || '未指派'}` } },
                { is_short: true, text: { tag: 'lark_md', content: `**截止日期**\n${dueStr}` } },
            ],
        },
        {
            tag: 'div',
            fields: [
                { is_short: true, text: { tag: 'lark_md', content: `**分类**\n${task.category || '-'}` } },
                { is_short: true, text: { tag: 'lark_md', content: `**创建人**\n${creator?.name || '-'}` } },
            ],
        },
        { tag: 'markdown', content: `**描述**\n${desc}` },
    ];

    if (followups.length > 0) {
        const fLines = followups.map(f => {
            const who = f.users?.name || '?';
            const when = new Date(f.created_at).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Shanghai' });
            const content = (f.content || '').replace(/<[^>]*>/g, '').slice(0, 80);
            return `• ${when} ${who}: ${content}`;
        });
        elements.push({ tag: 'hr' });
        elements.push({ tag: 'markdown', content: `**最近跟进**\n${fLines.join('\n')}` });
    }

    elements.push({
        tag: 'action',
        actions: [{
            tag: 'button',
            text: { tag: 'plain_text', content: '在系统中查看' },
            type: 'primary',
            url: `${baseUrl}/rdworkbench?task=${task.id}`,
        }],
    });

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: `📝 #${taskNo} ${task.title}` }, template: 'blue' },
                elements,
            },
        },
    };
}

// ─── 迭代群扩展：添加关注人 ───

async function handleIterAddFollower(userId, context, taskNo, message) {
    const { iterationId, tenantId, error: ctxErr } = await resolveIterationIdFromContext(userId, context);
    if (ctxErr) return { handled: true, response: ctxErr };
    if (!userId) return { handled: true, response: '⚠️ 无法识别你的身份。' };

    const { task, error: taskErr } = await findTaskByNo(iterationId, taskNo, userId, tenantId);
    if (taskErr) return { handled: true, response: taskErr };

    const feishuGroupServiceMod = (await import('./feishu.group.service.js')).default;
    const mentionList = await feishuGroupServiceMod.getMentionedOpenIdsExcludingBot(message);
    if (!mentionList || mentionList.length === 0) {
        return { handled: true, response: `请 @要关注的人，例如：\`添加关注人 #${taskNo} @某人\`` };
    }

    const newFollowerIds = [];
    const names = [];
    for (const m of mentionList) {
        const fUserId = await resolveUserId(m.openId || m.userId);
        if (fUserId) { newFollowerIds.push(fUserId); names.push(m.mentionName || `用户${fUserId}`); }
    }
    if (newFollowerIds.length === 0) {
        return { handled: true, response: '无法识别被 @ 的用户，请确认其飞书账号已关联系统。' };
    }

    let existingIds = [];
    try { existingIds = Array.isArray(task.follower_ids) ? task.follower_ids : (typeof task.follower_ids === 'string' ? JSON.parse(task.follower_ids) : []); } catch { existingIds = []; }
    const merged = [...new Set([...existingIds.map(Number), ...newFollowerIds])];

    await prisma.rd_tasks.update({
        where: { id: task.id, tenant_id: tenantId },
        data: { follower_ids: JSON.stringify(merged), updated_at: new Date() },
    });

    await logAction(String(userId), 'FeishuBot', 'ADD_FOLLOWER', 'RDTask', task.id, `Bot added followers to #${taskNo}: ${names.join(',')}`, null, tenantId);

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: '✅ 关注人已添加' }, template: 'green' },
                elements: [
                    { tag: 'markdown', content: `**#${taskNo}** ${task.title}\n新增关注人：**${names.join('、')}**` },
                ],
            },
        },
    };
}

// ─── 迭代群扩展：跟进记录 ───

async function handleIterAddFollowup(userId, context, taskNo, content) {
    const { iterationId, tenantId, error: ctxErr } = await resolveIterationIdFromContext(userId, context);
    if (ctxErr) return { handled: true, response: ctxErr };
    if (!userId) return { handled: true, response: '⚠️ 无法识别你的身份。' };

    const task = await prisma.rd_tasks.findFirst({
        where: { iteration_id: iterationId, task_no: taskNo, parent_id: null },
        select: { id: true, title: true, task_no: true },
    });
    if (!task) return { handled: true, response: `未找到任务 #${taskNo}。` };
    if (!content || !content.trim()) return { handled: true, response: '跟进内容不能为空。' };

    const htmlContent = `<p>${content.trim().replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`;

    await prisma.rd_task_followups.create({
        data: {
            task_id: task.id,
            user_id: userId,
            content: htmlContent,
            created_at: new Date(),
            updated_at: new Date(),
        },
    });

    await logAction(String(userId), 'FeishuBot', 'ADD_FOLLOWUP', 'RDTask', task.id, `Bot followup on #${taskNo}: ${content.trim().slice(0, 100)}`, null, tenantId);

    const user = await prisma.users.findUnique({ where: { id: userId, tenant_id: tenantId }, select: { name: true } });

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: '✅ 跟进记录已添加' }, template: 'green' },
                elements: [
                    { tag: 'markdown', content: `**#${taskNo}** ${task.title}\n**${user?.name || '?'}**：${content.trim()}` },
                ],
            },
        },
    };
}

async function handleIterFollowupRecords(userId, context, taskNo, limit) {
    const { iterationId, tenantId, error: ctxErr } = await resolveIterationIdFromContext(userId, context);
    if (ctxErr) return { handled: true, response: ctxErr };

    const task = await prisma.rd_tasks.findFirst({
        where: { iteration_id: iterationId, task_no: taskNo, parent_id: null, tenant_id: tenantId },
        select: { id: true, title: true, task_no: true },
    });
    if (!task) return { handled: true, response: `未找到任务 #${taskNo}。` };

    const records = await prisma.rd_task_followups.findMany({
        where: { task_id: task.id, tenant_id: tenantId },
        orderBy: { created_at: 'desc' },
        ...(limit > 0 ? { take: limit } : {}),
        include: { users: { select: { name: true } } },
    });

    if (records.length === 0) {
        return { handled: true, response: `任务 #${taskNo} 暂无跟进记录。` };
    }

    const lines = records.map(r => {
        const who = r.users?.name || '?';
        const when = new Date(r.created_at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Shanghai' });
        const text = (r.content || '').replace(/<[^>]*>/g, '').slice(0, 120);
        return `**${when}** ${who}\n${text}`;
    });

    const title = limit > 0 ? `📝 #${taskNo} 最近 ${records.length} 条跟进` : `📝 #${taskNo} 全部跟进记录（${records.length} 条）`;

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: title }, template: 'blue' },
                elements: [
                    { tag: 'markdown', content: `**${task.title}**\n\n${lines.join('\n\n---\n\n')}` },
                ],
            },
        },
    };
}

// ─── 销售项目群扩展：项目详情 ───

async function handleProjDetail(userId, context) {
    if (!context?.projectId) return { handled: false };
    const { projectId, tenantId, error: ctxErr } = await resolveProjectIdFromContext(userId, context);
    if (ctxErr) return { handled: true, response: ctxErr };

    const project = await prisma.projects.findUnique({
        where: { id: projectId, tenant_id: tenantId },
        select: {
            id: true, name: true, status: true, delivery_status: true, description: true,
            members: true, created_at: true, start_date: true, end_date: true,
        },
    });
    if (!project) return { handled: true, response: '未找到项目信息。' };

    let memberNames = '未设置';
    try {
        const memberIds = Array.isArray(project.members) ? project.members : JSON.parse(project.members || '[]');
        if (memberIds.length > 0) {
            const users = await prisma.users.findMany({
                where: { id: { in: memberIds.map(Number).filter(n => !isNaN(n)) }, tenant_id: tenantId },
                select: { name: true },
            });
            memberNames = users.map(u => u.name).join('、') || '未设置';
        }
    } catch { /* ignore */ }

    const statusLabel = mapDeliveryStatusLabel(project.delivery_status) || mapProjectStatusLabel(project.status) || '-';
    const startStr = project.start_date ? new Date(project.start_date).toLocaleDateString('zh-CN') : '未设置';
    const endStr = project.end_date ? new Date(project.end_date).toLocaleDateString('zh-CN') : '未设置';
    const desc = project.description ? project.description.replace(/<[^>]*>/g, '').slice(0, 300) : '无';
    const baseUrl = (process.env.APP_URL || 'https://your-domain.example.com').replace(/\/$/, '');

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: `📋 ${project.name}` }, template: 'blue' },
                elements: [
                    {
                        tag: 'div',
                        fields: [
                            { is_short: true, text: { tag: 'lark_md', content: `**状态**\n${statusLabel}` } },
                            { is_short: true, text: { tag: 'lark_md', content: `**成员**\n${memberNames}` } },
                        ],
                    },
                    {
                        tag: 'div',
                        fields: [
                            { is_short: true, text: { tag: 'lark_md', content: `**开始日期**\n${startStr}` } },
                            { is_short: true, text: { tag: 'lark_md', content: `**预计结束**\n${endStr}` } },
                        ],
                    },
                    { tag: 'markdown', content: `**项目描述**\n${desc}` },
                    {
                        tag: 'action',
                        actions: [{
                            tag: 'button',
                            text: { tag: 'plain_text', content: '在系统中查看' },
                            type: 'primary',
                            url: `${baseUrl}/projects/${project.id}`,
                        }],
                    },
                ],
            },
        },
    };
}

// ─── 销售项目群扩展：指派待办 ───

async function handleProjAssignTodo(userId, context, title, message) {
    const { projectId, tenantId, error: ctxErr } = await resolveProjectIdFromContext(userId, context);
    if (ctxErr) return { handled: true, response: ctxErr };
    if (!userId) return { handled: true, response: '⚠️ 无法识别你的身份。' };

    const todo = await prisma.todos.findFirst({
        where: { project_id: projectId, tenant_id: tenantId, status: { not: 'Completed' }, title: { contains: title } },
        select: { id: true, title: true, assigned_to: true },
    });
    if (!todo) return { handled: true, response: `未找到待办「${title}」，请确认标题正确且待办未完成。` };

    const feishuGroupServiceMod = (await import('./feishu.group.service.js')).default;
    const mentionList = await feishuGroupServiceMod.getMentionedOpenIdsExcludingBot(message);
    if (!mentionList || mentionList.length === 0) {
        return { handled: true, response: `请 @要指派的人，例如：\`指派待办 ${title} @某人\`` };
    }
    const targetUserId = await resolveUserId(mentionList[0].openId || mentionList[0].userId);
    if (!targetUserId) return { handled: true, response: `无法识别被指派人「${mentionList[0].mentionName || '?'}」。` };

    const targetUser = await prisma.users.findUnique({ where: { id: targetUserId, tenant_id: tenantId }, select: { name: true } });

    await prisma.todos.update({
        where: { id: todo.id, tenant_id: tenantId },
        data: { assigned_to: targetUserId, updated_at: new Date() },
    });

    await logAction(String(userId), 'FeishuBot', 'ASSIGN_TODO', 'Todo', String(todo.id), `Bot assigned todo to user ${targetUserId}`, null, tenantId);

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: '✅ 待办已指派' }, template: 'green' },
                elements: [
                    { tag: 'markdown', content: `**${todo.title}**\n负责人已变更为 **${targetUser?.name || mentionList[0].mentionName || `用户${targetUserId}`}**` },
                ],
            },
        },
    };
}

// ─── 销售项目群扩展：跟进记录 ───

async function handleProjFollowupRecords(userId, context, limit) {
    if (!context?.projectId) return { handled: false };
    const { projectId, tenantId, error: ctxErr } = await resolveProjectIdFromContext(userId, context);
    if (ctxErr) return { handled: true, response: ctxErr };

    const todos = await prisma.todos.findMany({
        where: { project_id: projectId, tenant_id: tenantId },
        select: { id: true, title: true },
    });
    if (todos.length === 0) return { handled: true, response: '当前项目暂无待办。' };

    const todoIds = todos.map(t => t.id);
    const todoMap = new Map(todos.map(t => [t.id, t.title]));

    const records = await prisma.todo_followups.findMany({
        where: { todo_id: { in: todoIds }, tenant_id: tenantId },
        orderBy: { created_at: 'desc' },
        ...(limit > 0 ? { take: limit } : {}),
        include: { users: { select: { name: true } } },
    });

    if (records.length === 0) return { handled: true, response: '当前项目暂无跟进记录。' };

    const lines = records.map(r => {
        const who = r.users?.name || '?';
        const when = new Date(r.created_at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Shanghai' });
        const todoTitle = todoMap.get(r.todo_id) || '';
        const text = (r.content || '').replace(/<[^>]*>/g, '').slice(0, 120);
        return `**${when}** ${who}（${todoTitle}）\n${text}`;
    });

    const title = limit > 0 ? `📝 项目最近 ${records.length} 条跟进` : `📝 项目全部跟进记录（${records.length} 条）`;

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: title }, template: 'blue' },
                elements: [
                    { tag: 'markdown', content: lines.join('\n\n---\n\n') },
                ],
            },
        },
    };
}

// ─── 通用跟进（无 #编号，根据群上下文路由） ───

async function handleAddFollowupAuto(userId, context, content) {
    if (!content?.trim()) return { handled: true, response: '跟进内容不能为空。' };

    if (context?.iterationId) {
        const { iterationId, tenantId, error: ctxErr } = await resolveIterationIdFromContext(userId, context);
        if (ctxErr) return { handled: true, response: ctxErr };

        const tasks = await prisma.rd_tasks.findMany({
            where: {
                iteration_id: iterationId,
                assigned_to: userId,
                tenant_id: tenantId,
                parent_id: null,
                status: { in: ['Developing', 'Testing', 'Code Review', 'To Do', 'New'] },
            },
            select: { id: true, title: true, task_no: true },
            orderBy: { updated_at: 'desc' },
            take: 5,
        });

        if (tasks.length === 0) {
            return { handled: true, response: '你在当前迭代中没有进行中的任务。\n可使用 **跟进 #编号 内容** 指定任务。' };
        }
        if (tasks.length === 1) {
            return handleIterAddFollowup(userId, context, tasks[0].task_no, content);
        }
        const taskList = tasks.map(t => `• #${t.task_no} ${t.title}`).join('\n');
        return {
            handled: true,
            response: `你有 ${tasks.length} 个进行中的任务，请指定编号：\n${taskList}\n\n使用：**跟进 #编号 内容**`,
        };
    }

    if (context?.projectId) {
        return handleProjAddFollowup(userId, context, null, content);
    }

    return { handled: false };
}

// ─── 销售项目群：添加跟进记录 ───

async function handleProjAddFollowup(userId, context, todoTitle, content) {
    if (!context?.projectId) return { handled: false };
    const { projectId, tenantId, error: ctxErr } = await resolveProjectIdFromContext(userId, context);
    if (ctxErr) return { handled: true, response: ctxErr };
    if (!userId) return { handled: true, response: '⚠️ 无法识别你的身份。' };
    if (!content?.trim()) return { handled: true, response: '跟进内容不能为空。' };

    let todo;
    if (todoTitle) {
        todo = await prisma.todos.findFirst({
            where: { project_id: projectId, tenant_id: tenantId, title: { contains: todoTitle } },
            select: { id: true, title: true },
        });
        if (!todo) return { handled: true, response: `未找到匹配的待办「${todoTitle}」。` };
    } else {
        const todos = await prisma.todos.findMany({
            where: { project_id: projectId, tenant_id: tenantId, status: 'Pending' },
            select: { id: true, title: true },
            orderBy: { updated_at: 'desc' },
            take: 5,
        });
        if (todos.length === 0) {
            return { handled: true, response: '当前项目暂无进行中的待办。' };
        }
        if (todos.length === 1) {
            todo = todos[0];
        } else {
            const todoList = todos.map(t => `• ${t.title}`).join('\n');
            return {
                handled: true,
                response: `当前项目有 ${todos.length} 个待办，请指定：\n${todoList}\n\n使用：**跟进 待办标题 内容**`,
            };
        }
    }

    const htmlContent = `<p>${content.trim().replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`;

    await prisma.todo_followups.create({
        data: {
            todo_id: todo.id,
            user_id: userId,
            tenant_id: tenantId,
            content: htmlContent,
            created_at: new Date(),
            updated_at: new Date(),
        },
    });

    await logAction(String(userId), 'FeishuBot', 'ADD_FOLLOWUP', 'Todo', todo.id, `Bot followup: ${content.trim().slice(0, 100)}`, null, tenantId);

    const user = await prisma.users.findUnique({ where: { id: userId, tenant_id: tenantId }, select: { name: true } });

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: '✅ 跟进记录已添加' }, template: 'green' },
                elements: [
                    { tag: 'markdown', content: `**${todo.title}**\n**${user?.name || '?'}**：${content.trim()}` },
                ],
            },
        },
    };
}

// ─── 解散群（通用） ───

async function handleGroupDisband(userId, context, chatId) {
    if (!userId) return { handled: true, response: '⚠️ 无法识别你的身份。' };

    const tenantId = context?.tenantId
        ? requireTenantId(context.tenantId, 'handleGroupDisband')
        : requireTenantId(await resolveTenantIdFromUserId(userId), 'handleGroupDisband');

    const { default: feishuClient } = await import('./feishu.client.js');

    // 解析操作人姓名（用于审计日志）
    const operatorUser = userId ? await prisma.users.findUnique({ where: { id: userId, tenant_id: tenantId }, select: { name: true } }).catch(() => null) : null;
    const operatorName = operatorUser?.name || '飞书用户';

    if (context?.iterationId) {
        // owner_id 不在 Prisma schema 中，通过 raw query 获取
        const ownerRows = await prisma.$queryRaw`SELECT owner_id, created_by FROM product_iterations WHERE id = ${context.iterationId} LIMIT 1`;
        const row = ownerRows?.[0];
        const iterOwnerId = row?.owner_id != null ? Number(row.owner_id) : null;
        const iterCreatedBy = row?.created_by != null ? Number(row.created_by) : null;
        const isOwner = (iterOwnerId != null && iterOwnerId === userId) || (iterOwnerId == null && iterCreatedBy != null && iterCreatedBy === userId);
        if (!isOwner) {
            return { handled: true, response: '⚠️ 仅迭代负责人可解散群。' };
        }
        const iterBinding = await prisma.iteration_feishu_groups.findFirst({ where: { iteration_id: context.iterationId, tenant_id: tenantId }, select: { group_name: true } }).catch(() => null);
        const groupLabel = iterBinding?.group_name ? `「${iterBinding.group_name}」` : `(chat_id: ${String(chatId).slice(0, 12)}…)`;
        try {
            await feishuClient.disbandChat(chatId);
        } catch (e) {
            logger.warn('[BOT_QUERY] 解散迭代群飞书 API 失败', { chatId, error: e?.message });
        }
        await prisma.iteration_feishu_groups.deleteMany({ where: { iteration_id: context.iterationId, tenant_id: tenantId } }).catch(() => {});
        await logAction(String(userId), operatorName, 'DISBAND', 'IterationGroup', context.iterationId, `${operatorName} 解散了迭代群 ${groupLabel}`, null, tenantId);
        return { handled: true, response: '迭代群已解散。' };
    }

    if (context?.projectId) {
        const project = await prisma.projects.findUnique({
            where: { id: context.projectId, tenant_id: tenantId },
            select: { members: true },
        });
        const memberArr = (() => {
            try {
                const raw = project?.members;
                const arr = Array.isArray(raw) ? raw : (typeof raw === 'string' ? JSON.parse(raw) : []);
                return Array.isArray(arr) ? arr : [];
            } catch { return []; }
        })();
        const isOwner = memberArr.length > 0 && parseInt(memberArr[0]) === userId;
        if (!isOwner) {
            return { handled: true, response: '⚠️ 仅项目负责人可解散群。' };
        }
        const projBinding = await prisma.project_feishu_groups.findFirst({ where: { project_id: context.projectId, tenant_id: tenantId }, select: { group_name: true } }).catch(() => null);
        const groupLabel = projBinding?.group_name ? `「${projBinding.group_name}」` : `(chat_id: ${String(chatId).slice(0, 12)}…)`;
        try {
            await feishuClient.disbandChat(chatId);
        } catch (e) {
            logger.warn('[BOT_QUERY] 解散项目群飞书 API 失败', { chatId, error: e?.message });
        }
        await prisma.project_feishu_groups.deleteMany({ where: { project_id: context.projectId, tenant_id: tenantId } }).catch(() => {});
        await logAction(String(userId), operatorName, 'DISBAND', 'ProjectGroup', String(context.projectId), `${operatorName} 解散了项目群 ${groupLabel}`, null, tenantId);
        return { handled: true, response: '项目群已解散。' };
    }

    return { handled: false };
}

// ─── 销售项目操作命令 ───

async function handleProjCompleteTodo(userId, context, title) {
    const { projectId, tenantId, error: ctxErr } = await resolveProjectIdFromContext(userId, context);
    if (ctxErr) return { handled: true, response: ctxErr };
    if (!userId) return { handled: true, response: '⚠️ 无法识别你的身份。' };

    const todo = await prisma.todos.findFirst({
        where: {
            project_id: projectId,
            tenant_id: tenantId,
            assigned_to: userId,
            status: { not: 'Completed' },
            title: { contains: title },
        },
        select: { id: true, title: true, status: true },
    });
    if (!todo) {
        return { handled: true, response: `未找到你的待办「${title}」，请确认标题正确且待办未完成。` };
    }

    await prisma.todos.update({
        where: { id: todo.id, tenant_id: tenantId },
        data: { status: 'Completed', updated_at: new Date() },
    });

    await logAction(String(userId), 'FeishuBot', 'COMPLETE_TODO', 'Todo', String(todo.id), `Bot completed todo: ${todo.title}`, null, tenantId);

    return {
        handled: true,
        sendCard: {
            type: 'interactive',
            content: {
                config: { wide_screen_mode: true },
                header: { title: { tag: 'plain_text', content: '✅ 待办已完成' }, template: 'green' },
                elements: [
                    { tag: 'markdown', content: `**${todo.title}** 已标记为完成。` },
                ],
            },
        },
    };
}

// ─── 枚举中文映射 ───

const DELIVERY_STATUS_LABELS = {
    Not_Started: '未开始',
    Delivering: '交付中',
    Completed: '已完成',
    On_Hold: '已暂停',
};

const PROJECT_STATUS_LABELS = {
    Planning: '规划中',
    In_Progress: '进行中',
    Completed: '已完成',
    On_Hold: '已暂停',
};

const ITERATION_STATUS_LABELS = {
    Planned: '计划中',
    InProgress: '进行中',
    Completed: '已完成',
    Cancelled: '已取消',
};

function mapDeliveryStatusLabel(status) {
    return DELIVERY_STATUS_LABELS[status] || null;
}

function mapProjectStatusLabel(status) {
    return PROJECT_STATUS_LABELS[status] || null;
}

function mapIterationStatusLabel(status) {
    return ITERATION_STATUS_LABELS[status] || null;
}

// ─── 权限检查 ───

function isProjectMember(members, userId) {
    if (!userId) return false;
    try {
        const arr = Array.isArray(members) ? members : (typeof members === 'string' ? JSON.parse(members) : []);
        return Array.isArray(arr) && arr.some(m => parseInt(m) === userId);
    } catch {
        return false;
    }
}

function isIterationMember(memberIds, userId) {
    if (!userId) return false;
    try {
        const arr = Array.isArray(memberIds) ? memberIds : (typeof memberIds === 'string' ? JSON.parse(memberIds) : []);
        return Array.isArray(arr) && arr.some(m => parseInt(m) === userId);
    } catch {
        return false;
    }
}

// ─── 辅助函数 ───

async function resolveUserId(openId, tenantId = null) {
    if (!openId) return null;

    try {
        const safeTenantId = tenantId ? requireTenantId(tenantId, 'resolveUserId') : null;
        const memberWhere = safeTenantId
            ? { feishu_user_id: openId, tenant_id: safeTenantId }
            : { feishu_user_id: openId };
        const member = await prisma.feishu_group_members.findFirst({
            where: memberWhere,
            select: { user_id: true },
        });
        if (member?.user_id) return member.user_id;

        const { default: feishuClient } = await import('./feishu.client.js');
        const feishuUser = await feishuClient.getUserByOpenId(openId);
        if (feishuUser?.email) {
            const userWhere = safeTenantId
                ? { email: feishuUser.email.trim(), tenant_id: safeTenantId }
                : { email: feishuUser.email.trim() };
            const user = await prisma.users.findFirst({
                where: userWhere,
                select: { id: true },
            });
            if (user) return user.id;
        }
        if (feishuUser?.name) {
            const userWhere = safeTenantId
                ? { name: feishuUser.name.trim(), tenant_id: safeTenantId }
                : { name: feishuUser.name.trim() };
            const user = await prisma.users.findFirst({
                where: userWhere,
                select: { id: true },
            });
            if (user) return user.id;
        }
    } catch (err) {
        logger.warn('[BOT_QUERY] resolveUserId failed', { openId, error: err?.message });
    }
    return null;
}

async function writeBotQueryAudit(commandType, userId, senderOpenId, chatId, args, outcome) {
    try {
        await logAction(
            String(userId || 0),
            'FeishuBot',
            'FEISHU_BOT_QUERY',
            'FeishuBotQuery',
            commandType,
            JSON.stringify({
                chatId: String(chatId || '').slice(0, 24),
                senderOpenId: String(senderOpenId || '').slice(0, 32),
                args: args || null,
                outcome: outcome || 'unknown',
            }),
            null,
        );
    } catch (err) {
        logger.warn('[BOT_QUERY] audit log failed', { error: err?.message });
    }
}

/**
 * 生成机器人查询帮助文本
 */
export function getBotQueryHelpText() {
    return `🔍 **查询命令**

📋 个人:
• 晨报 / 今日摘要 — 查看今日待办

📂 销售项目:
• 项目列表 / 我的项目 — 列出你参与的项目
• 项目进展 <项目名> — 查看指定项目进展
• 生成周报 / /weekly — AI 周报（需在项目群，有冷却）
• 待办列表 — 项目待办（需在项目群）
• 风险提示 — 超期/高危项（需在项目群）
• 关键事件 — 里程碑事件（需在项目群）

📦 迭代:
• 迭代列表 / 我的迭代 — 列出你参与的迭代
• 迭代进展 <迭代名> — 查看指定迭代进展
• 任务列表 — 全部任务（需在迭代群）
• 我的任务 — 你的任务（需在迭代群）
• 未完成任务 — 未完成汇总（需在迭代群）`;
}

export default {
    QUERY_COMMANDS,
    normalizeBotQueryCommandText,
    parseBotQueryCommand,
    handleBotQueryCommand,
    getBotQueryHelpText,
};
