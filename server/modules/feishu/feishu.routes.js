/**
 * 飞书API路由定义
 */

import express from 'express';
import * as feishuController from './feishu.controller.js';
import * as feishuAutomationController from './feishu.automation.controller.js';

const router = express.Router();

// 工单群组管理API
router.post('/tickets/:ticketId/group', feishuController.createTicketGroup);
router.get('/tickets/:ticketId/group', feishuController.getTicketGroup);
router.post('/tickets/:ticketId/group/members', feishuController.inviteGroupMembers);
router.delete('/tickets/:ticketId/group', feishuController.deleteTicketGroup);

// 发送卡片消息到工单绑定的群
router.post('/tickets/:ticketId/send-card', feishuController.sendTicketCard);

// 延时更新卡片消息（超过3秒的业务处理）
router.patch('/messages/:messageId/card', feishuController.updateCardMessage);

// 测试端点
router.get('/test-connection', feishuController.testFeishuConnection);

// ==================== 飞书配置管理 API ====================

// 获取飞书配置
router.get('/settings', feishuController.getFeishuSettings);

// 更新飞书配置
router.put('/settings', feishuController.updateFeishuSettings);

// 测试飞书连接
router.post('/settings/test', feishuController.testFeishuSettingsConnection);

// 工单提醒测试（仅 Admin）：对近 5 分钟内创建的符合条件的工单群发送一次提醒
router.post('/settings/reminder-test', feishuController.testFeishuReminder);

// ==================== 自动回复规则管理 API ====================

// 获取规则列表
router.get('/reply-rules', feishuController.getReplyRules);

// 获取单条规则
router.get('/reply-rules/:id', feishuController.getReplyRule);

// 创建规则
router.post('/reply-rules', feishuController.createReplyRule);

// 更新规则
router.put('/reply-rules/:id', feishuController.updateReplyRule);

// 删除规则
router.delete('/reply-rules/:id', feishuController.deleteReplyRule);

// 切换规则启用状态
router.patch('/reply-rules/:id/toggle', feishuController.toggleReplyRule);

// ==================== 飞书自动化推送 API（PRD 055/056/057） ====================

// 项目飞书群绑定
router.get('/automation/projects/:projectId/binding', feishuAutomationController.getProjectBinding);
router.post('/automation/projects/:projectId/binding', feishuAutomationController.createProjectBinding);
router.put('/automation/projects/:projectId/automation', feishuAutomationController.toggleProjectAutomation);
router.delete('/automation/projects/:projectId/binding', feishuAutomationController.removeProjectBinding);
router.post('/automation/projects/:projectId/push', feishuAutomationController.pushProjectProgress);
router.post('/automation/projects/:projectId/send-start-card', feishuAutomationController.sendProjectStartCard);
router.get('/automation/projects/:projectId/progress-preview', feishuAutomationController.previewProjectProgress);

// 迭代飞书群绑定
router.get('/automation/iterations/:iterationId/binding', feishuAutomationController.getIterationBinding);
router.post('/automation/iterations/:iterationId/binding', feishuAutomationController.createIterationBinding);
router.put('/automation/iterations/:iterationId/automation', feishuAutomationController.toggleIterationAutomation);
router.delete('/automation/iterations/:iterationId/binding', feishuAutomationController.removeIterationBinding);
router.post('/automation/iterations/:iterationId/send-start-notice', feishuAutomationController.sendIterationStartNotice);
router.post('/automation/iterations/:iterationId/send-deadline-alert', feishuAutomationController.sendIterationDeadlineAlert);
router.get('/automation/iterations/:iterationId/progress-preview', feishuAutomationController.previewIterationProgress);

// 自动化全局配置
router.get('/automation/config', feishuAutomationController.getAutomationSettings);
router.put('/automation/config', feishuAutomationController.updateAutomationSettings);

// 个人摘要手动推送
router.post('/automation/personal-digest/push', feishuAutomationController.pushPersonalDigest);

// AI 周报手动推送
router.post('/automation/ai-weekly/push', feishuAutomationController.pushAiWeekly);

// 工作日历
router.get('/automation/holidays', feishuAutomationController.getHolidayExceptions);
router.post('/automation/holidays/sync', feishuAutomationController.syncHolidays);

export default router;
