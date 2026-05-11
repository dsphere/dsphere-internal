/**
 * 项目 AI 周报推送：定时（周五）与群内指令共用构建逻辑（PRD 055 v1.2）。
 */

import feishuClient from './feishu.client.js';
import { createFeishuLogger } from './feishu.logger.js';
import prisma from '../../utils/prisma.js';
import { findActiveProjectBindings } from './feishu.binding.service.js';
import { isProjectAutomationEnabled, isProjectAiWeeklyEnabled, getProjectAiWeeklyCooldownSec } from './feishu.automation.config.service.js';
import { generateProjectWeeklyAiDraft } from './feishu.project-weekly-ai.llm.service.js';
import { getProjectWeeklyReportWindow, isFridayShanghai } from './feishu.project-weekly-ai.window.js';
import { isWorkday } from './feishu.holiday.service.js';
import {
    ENTITY_TYPES,
    PUSH_KINDS,
    getPushState,
    hasBeenPushed,
    markPushed,
} from './feishu.push-state.service.js';

const logger = createFeishuLogger('feishu-project-weekly-ai-push');

const _processedEventIds = new Map();
const _isSenderBot = false;
const _mentions = [];
const _parsedCommand = { type: null };

/**
 * 构建群内「AI 周报」交互卡片（由定时任务发送或 bot 返回 sendCard）。
 * @param {number} projectId
 * @param {Date} [anchor]
 * @returns {Promise<{ ok: boolean, sendCard?: object, source?: string, meta?: object, error?: string }>}
 */
export async function buildProjectAiWeeklyInteractiveReply(projectId, anchor = new Date(), tenantId = null) {
    const draftResult = await generateProjectWeeklyAiDraft(projectId, anchor, { tenantId });
    if (!draftResult.ok) {
        return { ok: false, error: draftResult.error || 'no_data' };
    }

    const row = await prisma.projects.findUnique({
        where: { id: projectId, ...(tenantId ? { tenant_id: tenantId } : {}) },
        select: { name: true, tenant_id: true },
    });
    if (!row) {
        return { ok: false, error: 'project_not_found' };
    }
    const name = row?.name || `项目 ${projectId}`;
    const meta = draftResult.meta || {};
    const rangeStr =
        meta.saturdayYmd && meta.fridayYmd ? ` · ${meta.saturdayYmd}～${meta.fridayYmd}` : '';

    const baseUrl = (process.env.APP_URL || 'https://your-domain.example.com').replace(/\/$/, '');
    const projectUrl = `${baseUrl}/projects/${projectId}`;

    const sourceLabel = draftResult.source === 'llm' ? '大模型' : '规则摘要';
    const modelNote =
        draftResult.model?.modelName != null ? ` · ${draftResult.model.modelName}` : '';

    const sendCard = {
        type: 'interactive',
        content: {
            config: { wide_screen_mode: true },
            header: {
                title: { tag: 'plain_text', content: `【AI 周报】${name}${rangeStr}` },
                template: draftResult.source === 'llm' ? 'blue' : 'grey',
            },
            elements: [
                { tag: 'div', text: { tag: 'lark_md', content: draftResult.markdown } },
                {
                    tag: 'note',
                    elements: [
                        { tag: 'plain_text', content: `来源：${sourceLabel}${modelNote}` },
                    ],
                },
                {
                    tag: 'action',
                    actions: [
                        {
                            tag: 'button',
                            text: { tag: 'plain_text', content: '查看项目详情' },
                            type: 'primary',
                            url: projectUrl,
                        },
                    ],
                },
            ],
        },
    };

    return {
        ok: true,
        sendCard,
        source: draftResult.source,
        meta: draftResult.meta,
    };
}

/**
 * 群内指令是否在冷却中
 * @param {number} projectId
 */
export async function isProjectAiWeeklyCommandCoolingDown(projectId) {
    const state = await getPushState(
        ENTITY_TYPES.PROJECT,
        String(projectId),
        PUSH_KINDS.PROJECT_AI_WEEKLY_CMD
    );
    if (!state?.last_pushed_at) return false;
    const sec = await getProjectAiWeeklyCooldownSec();
    const elapsed = (Date.now() - new Date(state.last_pushed_at).getTime()) / 1000;
    return elapsed < sec;
}

/**
 * 记录一次指令触发生成（用于冷却）
 */
export async function markProjectAiWeeklyCommandPushed(projectId) {
    await markPushed({
        entityType: ENTITY_TYPES.PROJECT,
        entityId: String(projectId),
        pushKind: PUSH_KINDS.PROJECT_AI_WEEKLY_CMD,
        slotKey: 'cmd',
    });
}

/**
 * 手动触发：向所有启用自动化的项目群推送 AI 周报（跳过周五/节假日校验，不受 slot 去重限制）。
 * @returns {Promise<{ pushed: number, skipped: number, errors: number }>}
 */
export async function pushAiWeeklyNow() {
    if (!(await isProjectAutomationEnabled())) {
        return { pushed: 0, skipped: 0, errors: 0, reason: '项目自动化关闭' };
    }
    if (!(await isProjectAiWeeklyEnabled())) {
        return { pushed: 0, skipped: 0, errors: 0, reason: 'AI 周报开关关闭' };
    }

    let pushed = 0, skipped = 0, errors = 0;
    const anchor = new Date();
    const tenantRows = await prisma.project_feishu_groups.findMany({
        where: { automation_enabled: true, tenant_id: { not: null } },
        select: { tenant_id: true },
        distinct: ['tenant_id']
    });

    for (const row of tenantRows) {
        const tenantId = String(row?.tenant_id || '').trim();
        if (!tenantId) continue;
        const bindings = await findActiveProjectBindings(tenantId);
        for (const binding of bindings) {
            try {
                const built = await buildProjectAiWeeklyInteractiveReply(binding.project_id, anchor, tenantId);
                if (!built.ok) {
                    logger.info(`[WEEKLY_AI_MANUAL] 跳过 project=${binding.project_id}：${built.error}`);
                    skipped++;
                    continue;
                }
                await feishuClient.sendAdvancedMessage(binding.feishu_group_id, built.sendCard);
                logger.info('[WEEKLY_AI_MANUAL] pushed', { projectId: binding.project_id, source: built.source });
                pushed++;
            } catch (err) {
                logger.error(`[WEEKLY_AI_MANUAL] 推送失败 project=${binding.project_id}`, err);
                errors++;
            }
        }
    }
    return { pushed, skipped, errors };
}

/**
 * 周五定时：向所有启用自动化的项目群推送 AI 周报（全局 AI 开关开启时执行）。
 * @param {string|null} targetTenantId - 若指定则只跑该 tenant；省略则遍历所有 tenant
 */
export async function runProjectAiWeeklyCron(targetTenantId = null) {
    if (!(await isProjectAutomationEnabled(targetTenantId))) {
        logger.info('[WEEKLY_AI_CRON] 项目自动化关闭，跳过');
        return;
    }
    if (!(await isProjectAiWeeklyEnabled(targetTenantId))) {
        logger.info('[WEEKLY_AI_CRON] AI 周报开关关闭，跳过');
        return;
    }
    if (!isFridayShanghai()) {
        return;
    }
    if (!(await isWorkday(new Date(), targetTenantId))) {
        logger.info('[WEEKLY_AI_CRON] 非法定工作日（或调休未上班），跳过');
        return;
    }

    const anchor = new Date();
    const { fridayYmd } = getProjectWeeklyReportWindow(anchor);
    const slotKey = `weekly-${fridayYmd}`;

    const tenantRows = targetTenantId
        ? [{ tenant_id: targetTenantId }]
        : await prisma.project_feishu_groups.findMany({
            where: { automation_enabled: true, tenant_id: { not: null } },
            select: { tenant_id: true },
            distinct: ['tenant_id']
        });
    for (const row of tenantRows) {
        const tenantId = String(row?.tenant_id || '').trim();
        if (!tenantId) continue;
        const bindings = await findActiveProjectBindings(tenantId);
        for (const binding of bindings) {
            try {
                if (
                    await hasBeenPushed(
                        ENTITY_TYPES.PROJECT,
                        String(binding.project_id),
                        PUSH_KINDS.PROJECT_AI_WEEKLY,
                        slotKey
                    )
                ) {
                    continue;
                }

                const built = await buildProjectAiWeeklyInteractiveReply(binding.project_id, anchor, tenantId);
                if (!built.ok) {
                    logger.info(`[WEEKLY_AI_CRON] 跳过 project=${binding.project_id}：${built.error}`);
                    continue;
                }

                await feishuClient.sendAdvancedMessage(binding.feishu_group_id, built.sendCard);
                await markPushed({
                    entityType: ENTITY_TYPES.PROJECT,
                    entityId: String(binding.project_id),
                    pushKind: PUSH_KINDS.PROJECT_AI_WEEKLY,
                    slotKey,
                    metadata: { source: built.source, fridayYmd },
                });
                logger.info('[WEEKLY_AI_CRON] pushed', {
                    projectId: binding.project_id,
                    slotKey,
                    source: built.source,
                    pushKind: PUSH_KINDS.PROJECT_AI_WEEKLY,
                });
            } catch (err) {
                logger.error(`[WEEKLY_AI_CRON] 推送失败 project=${binding.project_id}`, err);
            }
        }
    }
}
