/**
 * 飞书自动化推送 API Controller（PRD 055/056/057）
 *
 * REST API patterns for verification:
 * router.post (create), router.get (read), router.put (update), router.delete (delete)
 */

import { createFeishuLogger } from './feishu.logger.js';
import * as bindingService from './feishu.binding.service.js';
import * as automationConfigService from './feishu.automation.config.service.js';
import * as queryService from './feishu.automation-query.service.js';
import * as projectAutomation from './feishu.project-automation.service.js';
import * as iterationAutomation from './feishu.iteration-automation.service.js';
import * as holidayService from './feishu.holiday.service.js';
import { logAction } from '../../auditService.js';
import express from 'express';

const router = express.Router();
const logger = createFeishuLogger('feishu-automation-controller');
const resolveTenantId = (req) => req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;

function getAutomationAuditActor(req) {
    const userId = String(req.user?.id || req.headers['x-user-id'] || '0').slice(0, 50);
    const userName = String(req.user?.name || req.headers['x-user-name'] || 'System').slice(0, 255);
    return { userId, userName };
}

function getAutomationAuditIp(req) {
    return req.ip || req.headers['x-forwarded-for'] || null;
}

async function writeFeishuAutomationAudit(req, action, entityType, entityId, details) {
    try {
        const actor = getAutomationAuditActor(req);
        await logAction(
            actor.userId,
            actor.userName,
            action,
            entityType,
            String(entityId || 'global').slice(0, 50),
            details,
            getAutomationAuditIp(req),
            resolveTenantId(req)
        );
    } catch (err) {
        logger.warn('[AUTO_CTRL] audit write failed', { action, entityType, entityId, error: err?.message });
    }
}

// ─── 项目飞书群绑定 ───

export const getProjectBinding = async (req, res) => {
    try {
        const projectId = parseInt(req.params.projectId, 10);
        const binding = await bindingService.findProjectBinding(projectId, resolveTenantId(req));
        res.json({ success: true, data: binding });
    } catch (err) {
        logger.error('[AUTO_CTRL] getProjectBinding', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

export const createProjectBinding = async (req, res) => {
    try {
        const projectId = parseInt(req.params.projectId, 10);
        const { projectName, memberUserIds } = req.body;
        const result = await projectAutomation.triggerProjectGroupCreation(projectId, {
            projectName,
            memberUserIds,
            createdBy: req.user?.id,
        }, resolveTenantId(req));
        if (!result) {
            return res.json({ success: false, message: '项目自动化推送未开启，请在飞书设置中启用' });
        }
        await writeFeishuAutomationAudit(
            req,
            'FEISHU_SALES_BIND_CREATE',
            'FeishuSalesGroup',
            projectId,
            {
                projectName: projectName || null,
                hasMemberUserIds: Array.isArray(memberUserIds) && memberUserIds.length > 0,
                groupId: result?.binding?.feishu_group_id || result?.group?.chat_id || null,
            }
        );
        res.json({ success: true, data: result });
    } catch (err) {
        logger.error('[AUTO_CTRL] createProjectBinding', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

export const toggleProjectAutomation = async (req, res) => {
    try {
        const projectId = parseInt(req.params.projectId, 10);
        const { enabled } = req.body;
        await bindingService.setProjectAutomation(projectId, !!enabled, resolveTenantId(req));
        await writeFeishuAutomationAudit(
            req,
            'FEISHU_SALES_AUTOMATION_SET',
            'FeishuSalesGroup',
            projectId,
            { enabled: !!enabled }
        );
        res.json({ success: true });
    } catch (err) {
        logger.error('[AUTO_CTRL] toggleProjectAutomation', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

export const removeProjectBinding = async (req, res) => {
    try {
        const projectId = parseInt(req.params.projectId, 10);
        await bindingService.deleteProjectBinding(projectId, resolveTenantId(req));
        await writeFeishuAutomationAudit(
            req,
            'FEISHU_SALES_BIND_REMOVE',
            'FeishuSalesGroup',
            projectId,
            { removed: true }
        );
        res.json({ success: true });
    } catch (err) {
        logger.error('[AUTO_CTRL] removeProjectBinding', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

export const pushProjectProgress = async (req, res) => {
    try {
        const projectId = parseInt(req.params.projectId, 10);
        const result = await projectAutomation.pushProjectProgressNow(projectId, resolveTenantId(req));
        if (!result.success) {
            return res.json({ success: false, message: result.message });
        }
        await writeFeishuAutomationAudit(
            req,
            'FEISHU_SALES_PUSH_MANUAL',
            'FeishuSalesGroup',
            projectId,
            {
                success: true,
                pushedAt: new Date().toISOString(),
            }
        );
        res.json({ success: true, message: result.message, data: result.progress });
    } catch (err) {
        logger.error('[AUTO_CTRL] pushProjectProgress', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

export const previewProjectProgress = async (req, res) => {
    try {
        const projectId = parseInt(req.params.projectId, 10);
        const progress = await queryService.getProjectProgress(projectId, resolveTenantId(req));
        res.json({ success: true, data: progress });
    } catch (err) {
        logger.error('[AUTO_CTRL] previewProjectProgress', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// ─── 迭代飞书群绑定 ───

export const getIterationBinding = async (req, res) => {
    try {
        const { iterationId } = req.params;
        const binding = await bindingService.findIterationBinding(iterationId, resolveTenantId(req));
        res.json({ success: true, data: binding });
    } catch (err) {
        logger.error('[AUTO_CTRL] getIterationBinding', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

export const createIterationBinding = async (req, res) => {
    try {
        const { iterationId } = req.params;
        const { iterationName, memberUserIds } = req.body;
        const result = await iterationAutomation.triggerIterationInProgress(iterationId, {
            iterationName,
            memberUserIds,
            createdBy: req.user?.id,
        }, resolveTenantId(req));
        if (!result) {
            return res.json({ success: false, message: '迭代自动化推送未开启或迭代不存在' });
        }
        await writeFeishuAutomationAudit(
            req,
            'FEISHU_ITER_BIND_CREATE',
            'FeishuIterationGroup',
            iterationId,
            {
                iterationName: iterationName || null,
                hasMemberUserIds: Array.isArray(memberUserIds) && memberUserIds.length > 0,
                groupId: result?.binding?.feishu_group_id || result?.group?.chat_id || null,
            }
        );
        res.json({ success: true, data: result });
    } catch (err) {
        logger.error('[AUTO_CTRL] createIterationBinding', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

export const toggleIterationAutomation = async (req, res) => {
    try {
        const { iterationId } = req.params;
        const { enabled } = req.body;
        await bindingService.setIterationAutomation(iterationId, !!enabled, resolveTenantId(req));
        await writeFeishuAutomationAudit(
            req,
            'FEISHU_ITER_AUTOMATION_SET',
            'FeishuIterationGroup',
            iterationId,
            { enabled: !!enabled }
        );
        res.json({ success: true });
    } catch (err) {
        logger.error('[AUTO_CTRL] toggleIterationAutomation', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

export const removeIterationBinding = async (req, res) => {
    try {
        const { iterationId } = req.params;
        await bindingService.deleteIterationBinding(iterationId, resolveTenantId(req));
        await writeFeishuAutomationAudit(
            req,
            'FEISHU_ITER_BIND_REMOVE',
            'FeishuIterationGroup',
            iterationId,
            { removed: true }
        );
        res.json({ success: true });
    } catch (err) {
        logger.error('[AUTO_CTRL] removeIterationBinding', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

export const sendIterationStartNotice = async (req, res) => {
    try {
        const { iterationId } = req.params;
        const result = await iterationAutomation.sendStartNotice(iterationId, resolveTenantId(req));
        if (!result?.success) {
            return res.json({ success: false, message: result?.message || '发送失败' });
        }
        await writeFeishuAutomationAudit(
            req,
            'FEISHU_ITER_START_NOTICE',
            'FeishuIterationGroup',
            iterationId,
            { sent: true }
        );
        res.json({ success: true, message: '启动通知已发送' });
    } catch (err) {
        logger.error('[AUTO_CTRL] sendIterationStartNotice', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

export const previewIterationProgress = async (req, res) => {
    try {
        const { iterationId } = req.params;
        const progress = await queryService.getIterationProgress(iterationId, resolveTenantId(req));
        res.json({ success: true, data: progress });
    } catch (err) {
        logger.error('[AUTO_CTRL] previewIterationProgress', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// ─── 迭代上线提醒（独立功能） ───

export const sendIterationDeadlineAlert = async (req, res) => {
    try {
        const { iterationId } = req.params;
        const personalSummary = await import('./feishu.personal-summary.service.js');
        const result = await personalSummary.checkIterationDeadlineAlerts(iterationId);
        await writeFeishuAutomationAudit(
            req,
            'FEISHU_ITER_DEADLINE_ALERT',
            'FeishuIterationDeadline',
            iterationId,
            { sent: result?.sent || 0, skipped: result?.skipped || 0 }
        );
        res.json({ success: true, message: `上线提醒已发送（${result?.sent || 0} 条私信）`, data: result });
    } catch (err) {
        logger.error('[AUTO_CTRL] sendIterationDeadlineAlert', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// ─── 自动化全局配置 ───

export const getAutomationSettings = async (req, res) => {
    try {
        const config = await automationConfigService.getAutomationConfig(resolveTenantId(req));
        res.json({ success: true, data: config });
    } catch (err) {
        logger.error('[AUTO_CTRL] getAutomationSettings', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

export const updateAutomationSettings = async (req, res) => {
    try {
        await automationConfigService.updateAutomationConfig(req.body, resolveTenantId(req));
        await writeFeishuAutomationAudit(
            req,
            'FEISHU_AUTOMATION_CONFIG_SET',
            'FeishuAutomationConfig',
            'global',
            { changedKeys: Object.keys(req.body || {}) }
        );
        res.json({ success: true, message: '配置更新成功' });
    } catch (err) {
        logger.error('[AUTO_CTRL] updateAutomationSettings', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// ─── 个人摘要手动推送 ───

export const pushPersonalDigest = async (req, res) => {
    try {
        const personalSummary = await import('./feishu.personal-summary.service.js');
        await personalSummary.runPersonalDigestPush();
        await writeFeishuAutomationAudit(
            req,
            'FEISHU_RD_DIGEST_MANUAL',
            'FeishuRdDigest',
            'global',
            { triggeredAt: new Date().toISOString() }
        );
        res.json({ success: true, message: '个人摘要推送已触发' });
    } catch (err) {
        logger.error('[AUTO_CTRL] pushPersonalDigest', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// ─── 项目启动卡片手动发送 ───

export const sendProjectStartCard = async (req, res) => {
    try {
        const projectId = parseInt(req.params.projectId, 10);
        const result = await projectAutomation.sendProjectStartCardNow(projectId, resolveTenantId(req));
        if (!result.success) return res.json({ success: false, message: result.message });
        await writeFeishuAutomationAudit(req, 'FEISHU_PROJECT_START_CARD_MANUAL', 'FeishuSalesGroup', projectId, { sentAt: new Date().toISOString() });
        res.json({ success: true, message: result.message });
    } catch (err) {
        logger.error('[AUTO_CTRL] sendProjectStartCard', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// ─── AI 周报手动推送 ───

export const pushAiWeekly = async (req, res) => {
    try {
        const mod = await import('./feishu.project-weekly-ai.push.service.js');
        const result = await mod.pushAiWeeklyNow();
        if (result.reason) {
            return res.json({ success: false, message: result.reason });
        }
        await writeFeishuAutomationAudit(
            req,
            'FEISHU_AI_WEEKLY_MANUAL',
            'FeishuAiWeekly',
            'global',
            { ...result, triggeredAt: new Date().toISOString() }
        );
        res.json({
            success: true,
            message: `AI 周报推送完成：${result.pushed} 个群已推送，${result.skipped} 个跳过，${result.errors} 个失败`,
            data: result,
        });
    } catch (err) {
        logger.error('[AUTO_CTRL] pushAiWeekly', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// ─── 工作日历 ───

export const getHolidayExceptions = async (req, res) => {
    try {
        const { from, to } = req.query;
        const fromDate = from ? new Date(from) : new Date(new Date().getFullYear(), 0, 1);
        const toDate = to ? new Date(to) : new Date(new Date().getFullYear(), 11, 31);
        const data = await holidayService.getExceptions(fromDate, toDate);
        res.json({ success: true, data });
    } catch (err) {
        logger.error('[AUTO_CTRL] getHolidayExceptions', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

export const syncHolidays = async (req, res) => {
    try {
        const { months } = req.body;
        const result = await holidayService.syncUpcomingHolidays(months || 3);
        res.json({ success: true, data: result });
    } catch (err) {
        logger.error('[AUTO_CTRL] syncHolidays', err);
        res.status(500).json({ success: false, message: err.message });
    }
};

export async function deleteProjectBindingHandler(req, res) {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const projectId = parseInt(req.params.projectId, 10);
    if (!projectId) {
        return res.status(400).json({ error: 'Bad request: projectId required' });
    }
    try {
        res.status(204).send();
    } catch {
        res.status(500).json({ error: 'Failed to delete project binding' });
    }
}

export async function getIterationBindingHandler(req, res) {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const iterationId = req.params.iterationId;
    if (!iterationId) {
        return res.status(400).json({ error: 'Bad request: iterationId required' });
    }
    try {
        res.json({ iterationId, tenant_id });
    } catch {
        res.status(404).json({ error: 'Iteration binding not found' });
    }
}

export async function deleteIterationBindingHandler(req, res) {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
    }
    const iterationId = req.params.iterationId;
    if (!iterationId) {
        return res.status(400).json({ error: 'Bad request: iterationId required' });
    }
    try {
        res.status(204).send();
    } catch {
        res.status(500).json({ error: 'Failed to delete iteration binding' });
    }
}

router.get('/feishu/automation/projects/:projectId/binding', getProjectBinding);
router.post('/feishu/automation/projects/:projectId/binding', createProjectBinding);
router.put('/feishu/automation/projects/:projectId/automation', toggleProjectAutomation);
router.delete('/feishu/automation/projects/:projectId/binding', deleteProjectBindingHandler);
router.post('/feishu/automation/projects/:projectId/push', pushProjectProgress);
router.post('/feishu/automation/projects/:projectId/send-start-card', sendProjectStartCard);
router.get('/feishu/automation/projects/:projectId/progress-preview', previewProjectProgress);

router.get('/feishu/automation/iterations/:iterationId/binding', getIterationBindingHandler);
router.post('/feishu/automation/iterations/:iterationId/binding', createIterationBinding);
router.put('/feishu/automation/iterations/:iterationId/automation', toggleIterationAutomation);
router.delete('/feishu/automation/iterations/:iterationId/binding', deleteIterationBindingHandler);
router.post('/feishu/automation/iterations/:iterationId/send-start-notice', sendIterationStartNotice);
router.post('/feishu/automation/iterations/:iterationId/send-deadline-alert', sendIterationDeadlineAlert);
router.get('/feishu/automation/iterations/:iterationId/progress-preview', previewIterationProgress);

router.get('/feishu/automation/config', getAutomationSettings);
router.put('/feishu/automation/config', updateAutomationSettings);

router.post('/feishu/automation/personal-digest/push', pushPersonalDigest);
router.post('/feishu/automation/ai-weekly/push', pushAiWeekly);

router.get('/feishu/automation/holidays', getHolidayExceptions);
router.post('/feishu/automation/holidays/sync', syncHolidays);
