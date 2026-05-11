/**
 * 飞书卡片模板模块单元测试
 */

import { jest } from '@jest/globals';
import {
  buildStatusCard,
  buildFollowupFormCard,
  buildPauseReasonFormCard,
  buildPersonSelectCard,
  buildWelcomeCard,
  buildUnboundGroupCard,
  buildUnlinkedAccountCard,
  buildSuccessCard,
  buildHelpCard,
  getStatusTemplate,
  getStatusText,
  getPriorityDisplay,
  buildPersonalDigestCard,
  buildRealtimeAlertCard,
  buildHealthSnapshotCard,
  buildIterationStartCard,
  buildIterationProgressCard,
  buildIterationReleaseCard,
  buildProjectProgressCard,
  formatProgressRiskMarkdownLine,
} from './feishu.card-templates.js';

jest.mock('../../../config/index.js');

describe('feishu.card-templates', () => {
  describe('getStatusTemplate', () => {
    it('should return correct template color for each status', () => {
      expect(getStatusTemplate('Open')).toBe('grey');
      expect(getStatusTemplate('In_Progress')).toBe('blue');
      expect(getStatusTemplate('Paused')).toBe('orange');
      expect(getStatusTemplate('Resolved')).toBe('green');
      expect(getStatusTemplate('Closed')).toBe('purple');
    });

    it('should return grey for unknown status', () => {
      expect(getStatusTemplate('Unknown')).toBe('grey');
      expect(getStatusTemplate(null)).toBe('grey');
      expect(getStatusTemplate(undefined)).toBe('grey');
    });
  });

  describe('getStatusText', () => {
    it('should return correct Chinese text for each status', () => {
      expect(getStatusText('Open')).toBe('待处理');
      expect(getStatusText('In_Progress')).toBe('处理中');
      expect(getStatusText('Paused')).toBe('已暂停');
      expect(getStatusText('Resolved')).toBe('已解决');
      expect(getStatusText('Closed')).toBe('已关闭');
    });

    it('should return original value for unknown status', () => {
      expect(getStatusText('Custom')).toBe('Custom');
      expect(getStatusText(null)).toBe('未知');
    });
  });

  describe('getPriorityDisplay', () => {
    it('should return correct display for each priority', () => {
      expect(getPriorityDisplay('P0')).toBe('🔴 P0 紧急');
      expect(getPriorityDisplay('P1')).toBe('🟠 P1 高');
      expect(getPriorityDisplay('P2')).toBe('🟡 P2 中');
      expect(getPriorityDisplay('P3')).toBe('🟢 P3 低');
    });

    it('should handle legacy priority values', () => {
      expect(getPriorityDisplay('High')).toBe('🟠 高');
      expect(getPriorityDisplay('Medium')).toBe('🟡 中');
      expect(getPriorityDisplay('Low')).toBe('🟢 低');
      expect(getPriorityDisplay('Critical')).toBe('🔴 紧急');
    });

    it('should return original value for unknown priority', () => {
      expect(getPriorityDisplay('Custom')).toBe('Custom');
      expect(getPriorityDisplay(null)).toBe('普通');
    });
  });

  describe('buildStatusCard', () => {
    const mockTicket = {
      id: 123,
      title: '测试工单',
      status: 'In_Progress',
      statusText: '处理中',
      assignedTo: '张三',
      customer: 'ABC公司',
      priority: 'P1',
      createdAt: '2026-03-23 10:00:00'
    };

    it('should build a valid interactive card', () => {
      const card = buildStatusCard(mockTicket, { ticketUrl: 'https://example.com/tickets/123' });
      
      expect(card.type).toBe('interactive');
      expect(card.content).toBeDefined();
      expect(card.content.config.wide_screen_mode).toBe(true);
      expect(card.content.header.title.content).toContain('#123');
      expect(card.content.header.template).toBe('blue');
    });

    it('should include action buttons for In_Progress status', () => {
      const card = buildStatusCard(mockTicket, { ticketUrl: 'https://example.com/tickets/123' });
      
      const actionElements = card.content.elements.filter(e => e.tag === 'action');
      expect(actionElements.length).toBeGreaterThan(0);
      
      const allButtons = actionElements.flatMap(e => e.actions);
      const buttonTexts = allButtons.map(b => b.text?.content);
      
      expect(buttonTexts).toContain('记录跟进');
      expect(buttonTexts).toContain('暂停');
      expect(buttonTexts).toContain('已解决');
    });

    it('should include start_progress button for Open status', () => {
      const openTicket = { ...mockTicket, status: 'Open' };
      const card = buildStatusCard(openTicket, { ticketUrl: 'https://example.com/tickets/123' });
      
      const actionElements = card.content.elements.filter(e => e.tag === 'action');
      const allButtons = actionElements.flatMap(e => e.actions);
      const buttonTexts = allButtons.map(b => b.text?.content);
      
      expect(buttonTexts).toContain('开始处理');
    });

    it('should include continue button for Paused status', () => {
      const pausedTicket = { ...mockTicket, status: 'Paused' };
      const card = buildStatusCard(pausedTicket, { ticketUrl: 'https://example.com/tickets/123' });
      
      const actionElements = card.content.elements.filter(e => e.tag === 'action');
      const allButtons = actionElements.flatMap(e => e.actions);
      const buttonTexts = allButtons.map(b => b.text?.content);
      
      expect(buttonTexts).toContain('继续处理');
    });

    it('should not include action buttons when withButtons is false', () => {
      const card = buildStatusCard(mockTicket, { withButtons: false });
      
      const actionElements = card.content.elements.filter(e => e.tag === 'action');
      expect(actionElements.length).toBe(0);
    });

    it('should include followups text', () => {
      const card = buildStatusCard(mockTicket, { followupsText: '测试跟进内容' });
      
      const markdownElement = card.content.elements.find(e => e.tag === 'markdown');
      expect(markdownElement.content).toContain('最近跟进');
      expect(markdownElement.content).toContain('测试跟进内容');
    });

    it('should include task and deliverable summary', () => {
      const card = buildStatusCard(mockTicket, {
        taskSummary: '2 项',
        deliverableSummary: '1 项'
      });
      const summaryRow = card.content.elements.find((e) =>
        e.tag === 'div' &&
        Array.isArray(e.fields) &&
        e.fields.some((f) => f.text?.content?.includes('**任务**')) &&
        e.fields.some((f) => f.text?.content?.includes('**交付物**'))
      );

      expect(summaryRow).toBeDefined();
      expect(summaryRow.fields[0].text.content).toContain('2 项');
      expect(summaryRow.fields[1].text.content).toContain('1 项');
    });
  });

  describe('buildFollowupFormCard', () => {
    it('should build a valid form card', () => {
      const card = buildFollowupFormCard(123, { ticketTitle: '测试工单' });
      
      expect(card.type).toBe('interactive');
      expect(card.content.header.title.content).toBe('📝 记录跟进');
      expect(card.content.header.template).toBe('blue');
    });

    it('should include submit and cancel buttons', () => {
      const card = buildFollowupFormCard(123);
      
      const actionElements = card.content.elements.filter(e => e.tag === 'action');
      const allButtons = actionElements.flatMap(e => e.actions).filter(a => a.tag === 'button');
      const buttonTexts = allButtons.map(b => b.text?.content);
      
      expect(buttonTexts).toContain('提交');
      expect(buttonTexts).toContain('取消');
    });

    it('should include correct action values', () => {
      const card = buildFollowupFormCard(123);
      
      const actionElements = card.content.elements.filter(e => e.tag === 'action');
      const allButtons = actionElements.flatMap(e => e.actions).filter(a => a.tag === 'button');
      const submitButton = allButtons.find(b => b.text?.content === '提交');
      
      expect(submitButton.value).toEqual({ action: 'submit_followup', ticketId: 123 });
    });
  });

  describe('buildPauseReasonFormCard', () => {
    it('should build a valid pause form card', () => {
      const card = buildPauseReasonFormCard(123);
      
      expect(card.type).toBe('interactive');
      expect(card.content.header.title.content).toBe('⏸️ 暂停工单');
      expect(card.content.header.template).toBe('orange');
    });

    it('should include submit pause action', () => {
      const card = buildPauseReasonFormCard(123);
      
      const actionElements = card.content.elements.filter(e => e.tag === 'action');
      const allButtons = actionElements.flatMap(e => e.actions).filter(a => a.tag === 'button');
      const submitButton = allButtons.find(b => b.text?.content === '确认暂停');
      
      expect(submitButton.value).toEqual({ action: 'submit_pause', ticketId: 123 });
    });
  });

  describe('buildPersonSelectCard', () => {
    it('should build assign card with correct content', () => {
      const card = buildPersonSelectCard(123, 'assign');
      
      expect(card.content.header.title.content).toBe('👤 转派工单');
      
      const textElement = card.content.elements.find(e => e.tag === 'div');
      expect(textElement.text.content).toContain('转派');
    });

    it('should build watch card with correct content', () => {
      const card = buildPersonSelectCard(123, 'watch');
      
      expect(card.content.header.title.content).toBe('👥 添加关注人');
      
      const textElement = card.content.elements.find(e => e.tag === 'div');
      expect(textElement.text.content).toContain('关注人');
    });
  });

  describe('buildWelcomeCard', () => {
    const mockTicket = {
      id: 123,
      title: '测试工单',
      priority: 'P0',
      taskSummary: '2 项',
      deliverableSummary: '1 项'
    };

    it('should build a valid welcome card', () => {
      const card = buildWelcomeCard(mockTicket, { ticketUrl: 'https://example.com/tickets/123' });
      
      expect(card.type).toBe('interactive');
      expect(card.content.header.title.content).toContain('工单协作助手已就绪');
      expect(card.content.header.template).toBe('green');
    });

    it('should include ticket info', () => {
      const card = buildWelcomeCard(mockTicket);
      
      const textElement = card.content.elements.find(e => e.tag === 'div');
      expect(textElement.text.content).toContain('测试工单');
    });

    it('should include action buttons', () => {
      const card = buildWelcomeCard(mockTicket);
      
      const actionElements = card.content.elements.filter(e => e.tag === 'action');
      const allButtons = actionElements.flatMap(e => e.actions);
      const buttonTexts = allButtons.map(b => b.text?.content);
      
      expect(buttonTexts).toContain('查看当前状态');
      expect(buttonTexts).toContain('记录跟进');
      expect(buttonTexts).toContain('查看帮助');
    });

    it('should include task and deliverable summary', () => {
      const card = buildWelcomeCard(mockTicket);
      const summaryRow = card.content.elements.find((e) =>
        e.tag === 'div' &&
        Array.isArray(e.fields) &&
        e.fields.some((f) => f.text?.content?.includes('**任务**')) &&
        e.fields.some((f) => f.text?.content?.includes('**交付物**'))
      );

      expect(summaryRow).toBeDefined();
      expect(summaryRow.fields[0].text.content).toContain('2 项');
      expect(summaryRow.fields[1].text.content).toContain('1 项');
    });
  });

  describe('buildUnboundGroupCard', () => {
    it('should build a valid unbound card', () => {
      const card = buildUnboundGroupCard();
      
      expect(card.type).toBe('interactive');
      expect(card.content.header.title.content).toContain('群未绑定工单');
      expect(card.content.header.template).toBe('orange');
    });

    it('should include guidance text', () => {
      const card = buildUnboundGroupCard();
      
      const textElement = card.content.elements.find(e => e.tag === 'div');
      expect(textElement.text.content).toContain('创建飞书群');
    });
  });

  describe('buildUnlinkedAccountCard', () => {
    it('should build a valid unlinked account card', () => {
      const card = buildUnlinkedAccountCard('https://example.com/bind');
      
      expect(card.type).toBe('interactive');
      expect(card.content.header.title.content).toContain('账号未关联');
      expect(card.content.header.template).toBe('orange');
    });

    it('should include binding button', () => {
      const card = buildUnlinkedAccountCard('https://example.com/bind');
      
      const actionElements = card.content.elements.filter(e => e.tag === 'action');
      const allButtons = actionElements.flatMap(e => e.actions);
      const bindButton = allButtons.find(b => b.text?.content === '立即绑定');
      
      expect(bindButton).toBeDefined();
      expect(bindButton.url).toBe('https://example.com/bind');
    });
  });

  describe('buildSuccessCard', () => {
    it('should build correct card for each action type', () => {
      const followupCard = buildSuccessCard('followup');
      expect(followupCard.content.header.title.content).toBe('✅ 跟进已记录');
      
      const pauseCard = buildSuccessCard('pause');
      expect(pauseCard.content.header.title.content).toBe('✅ 工单已暂停');
      
      const resolveCard = buildSuccessCard('resolve');
      expect(resolveCard.content.header.title.content).toBe('✅ 工单已解决');
    });

    it('should include summary when provided', () => {
      const card = buildSuccessCard('followup', { summary: '已记录跟进内容' });
      
      const textElement = card.content.elements.find(e => e.tag === 'div');
      expect(textElement.text.content).toBe('已记录跟进内容');
    });
  });

  describe('buildHelpCard', () => {
    it('should build a valid help card', () => {
      const card = buildHelpCard();
      
      expect(card.type).toBe('interactive');
      expect(card.content.header.title.content).toContain('帮助');
      expect(card.content.header.template).toBe('blue');
    });

    it('should include command documentation', () => {
      const card = buildHelpCard();
      
      const markdownElement = card.content.elements.find(e => e.tag === 'markdown');
      expect(markdownElement.content).toContain('状态');
      expect(markdownElement.content).toContain('跟进');
      expect(markdownElement.content).toContain('指派');
    });
  });

  // ─── PRD 056 卡片模板测试 ───

  describe('buildPersonalDigestCard', () => {
    const fullData = {
      userName: '张三',
      todayTodos: [
        {
          id: 1, title: '修复登录 bug', priority: 'Critical', status: 'InProgress',
          taskNo: 101, projectName: '核心平台', iterationName: 'v2.1',
          taskUrl: 'https://example.com/rd-projects/1/tasks/1', overdueDays: 2, blockerInfo: null,
        },
        {
          id: 2, title: '实现搜索功能', priority: 'High', status: 'Open',
          taskNo: 102, projectName: '核心平台', iterationName: 'v2.1',
          taskUrl: 'https://example.com/rd-projects/1/tasks/2', overdueDays: 0,
          blockerInfo: { title: '依赖 API 未就绪', taskNo: 99, reason: '接口未发布', projectName: '网关', crossProject: true },
        },
      ],
      iterationDigests: [
        { iterationId: 'iter-1', name: 'v2.1', rate: 60, endDate: '4/5', dayIndex: 8 },
      ],
      riskItems: [
        { title: '#101 修复登录 bug', reason: '超期 2 天', priority: 'Critical' },
        { title: '#102 实现搜索功能', reason: '被 #99 依赖 API 未就绪 阻塞（跨项目：网关）', priority: 'High' },
      ],
      todayScheduleEvents: [
        { id: 1, title: '产品评审会', type: 'Meeting', startDate: '3/27', projectName: '客户A项目' },
        { id: 2, title: '里程碑交付', type: 'Milestone', startDate: '3/27', projectName: null },
      ],
      dashboardUrl: 'https://example.com/dashboard',
    };

    it('should return template card with default template_id when none provided', () => {
      const card = buildPersonalDigestCard(fullData);
      expect(card.type).toBe('template');
      expect(card.content.type).toBe('template');
      expect(card.content.data.template_id).toBe('AAqKPkiu0WlD6');
    });

    it('should use custom template_id when provided', () => {
      const card = buildPersonalDigestCard(fullData, 'AAqCustomId123');
      expect(card.content.data.template_id).toBe('AAqCustomId123');
    });

    it('should include date variable', () => {
      const card = buildPersonalDigestCard(fullData);
      const v = card.content.data.template_variable;
      expect(v.date).toBeDefined();
      expect(typeof v.date).toBe('string');
    });

    it('should include jinri_wait_done with task details', () => {
      const card = buildPersonalDigestCard(fullData);
      const v = card.content.data.template_variable;
      expect(v.jinri_wait_done).toHaveLength(2);
      expect(v.jinri_wait_done[0].name).toContain('#101');
      expect(v.jinri_wait_done[0].name).toContain('修复登录 bug');
      expect(v.jinri_wait_done[0].name).toContain('超期2天');
    });

    it('should include jinri_diedai with iteration info', () => {
      const card = buildPersonalDigestCard(fullData);
      const v = card.content.data.template_variable;
      expect(v.jinri_diedai).toHaveLength(1);
      expect(v.jinri_diedai[0].name).toContain('v2.1');
      expect(v.jinri_diedai[0].name).toContain('第8天');
      expect(v.jinri_diedai[0].name).toContain('完成率60%');
      expect(v.jinri_diedai[0].name).toContain('4/5上线');
    });

    it('should include fengxianzuse with risk details', () => {
      const card = buildPersonalDigestCard(fullData);
      const v = card.content.data.template_variable;
      expect(v.fengxianzuse).toHaveLength(2);
      expect(v.fengxianzuse[0].name).toContain('🔴');
      expect(v.fengxianzuse[0].name).toContain('超期 2 天');
    });

    it('should include jinriguanjian with schedule events', () => {
      const card = buildPersonalDigestCard(fullData);
      const v = card.content.data.template_variable;
      expect(v.jinriguanjian).toHaveLength(2);
      expect(v.jinriguanjian[0].name).toContain('产品评审会');
      expect(v.jinriguanjian[0].name).toContain('客户A项目');
    });

    it('should handle empty data with fallback items', () => {
      const card = buildPersonalDigestCard({ userName: '空', todayTodos: [], iterationDigests: [] });
      expect(card.type).toBe('template');
      const v = card.content.data.template_variable;
      expect(v.jinri_wait_done).toEqual([{ name: '无待办' }]);
      expect(v.jinri_diedai).toEqual([{ name: '无关联迭代' }]);
      expect(v.fengxianzuse).toEqual([{ name: '无风险项' }]);
    });

    it('should show 无风险项 when riskItems is empty', () => {
      const card = buildPersonalDigestCard({ userName: '空', todayTodos: [], iterationDigests: [], riskItems: [] });
      const v = card.content.data.template_variable;
      expect(v.fengxianzuse).toEqual([{ name: '无风险项' }]);
    });
  });

  describe('buildRealtimeAlertCard', () => {
    it('should build card with red template for Critical priority', () => {
      const card = buildRealtimeAlertCard({
        taskTitle: '#101 紧急 bug', taskType: '研发任务', priority: 'Critical',
        triggerReason: 'Critical 任务已指派给你', taskUrl: 'https://example.com/task/1',
      });
      expect(card.type).toBe('interactive');
      expect(card.content.header.template).toBe('red');
      expect(card.content.header.title.content).toContain('#101 紧急 bug');
    });

    it('should build card with orange template for normal priority', () => {
      const card = buildRealtimeAlertCard({
        taskTitle: '#102 功能', taskType: '研发任务', priority: 'High',
        triggerReason: '任务已指派给你',
      });
      expect(card.content.header.template).toBe('orange');
    });

    it('should include triggerReason in markdown', () => {
      const card = buildRealtimeAlertCard({
        taskTitle: 'test', taskType: '研发任务', priority: 'High',
        triggerReason: '任务已转派给你',
      });
      const md = card.content.elements.find(e => e.tag === 'markdown');
      expect(md.content).toContain('任务已转派给你');
    });

    it('should include 查看详情 button when taskUrl is provided', () => {
      const card = buildRealtimeAlertCard({
        taskTitle: 'test', taskType: '研发任务', triggerReason: 'test',
        taskUrl: 'https://example.com/task/1',
      });
      const action = card.content.elements.find(e => e.tag === 'action');
      expect(action).toBeDefined();
      expect(action.actions[0].text.content).toBe('查看详情');
    });

    it('should omit button when no taskUrl', () => {
      const card = buildRealtimeAlertCard({
        taskTitle: 'test', taskType: '研发任务', triggerReason: 'test',
      });
      const action = card.content.elements.find(e => e.tag === 'action');
      expect(action).toBeUndefined();
    });
  });

  describe('buildHealthSnapshotCard', () => {
    it('should build green card when on track', () => {
      const card = buildHealthSnapshotCard({
        iterationName: 'v2.1', totalTasks: 10, completedRate: 80,
        blockedCount: 0, riskCount: 0, onTrack: true,
        iterationUrl: 'https://example.com/iter/1',
      });
      expect(card.content.header.template).toBe('green');
      expect(card.content.header.title.content).toContain('🟢');
      expect(card.content.header.title.content).toContain('v2.1');
    });

    it('should build red card when not on track', () => {
      const card = buildHealthSnapshotCard({
        iterationName: 'v2.1', totalTasks: 10, completedRate: 20,
        blockedCount: 3, riskCount: 5, onTrack: false,
      });
      expect(card.content.header.template).toBe('red');
      expect(card.content.header.title.content).toContain('🔴');
    });

    it('should include completion rate and blocked count', () => {
      const card = buildHealthSnapshotCard({
        iterationName: 'v2.1', totalTasks: 10, completedRate: 50,
        blockedCount: 2, riskCount: 3, onTrack: false,
      });
      const fields = card.content.elements.flatMap(e => e.fields || []);
      const fieldTexts = fields.map(f => f.text.content);
      expect(fieldTexts.some(t => t.includes('50%'))).toBe(true);
      expect(fieldTexts.some(t => t.includes('2 项'))).toBe(true);
    });
  });

  describe('iteration cards', () => {
    it('should include task and deliverable summary in start card', () => {
      const card = buildIterationStartCard({
        iterationName: '迭代 A',
        startDate: '2026/03/27',
        endDate: '2026/03/31',
        memberNames: ['张三'],
        goal: '完成核心功能',
        taskSummary: '3 项',
        deliverableSummary: '2 项',
        iterationUrl: 'https://example.com/iterations/1',
      });

      const summaryRow = card.content.elements.find((e) =>
        e.tag === 'div' &&
        Array.isArray(e.fields) &&
        e.fields.some((f) => f.text?.content?.includes('**任务**')) &&
        e.fields.some((f) => f.text?.content?.includes('**交付物**'))
      );

      expect(summaryRow).toBeDefined();
      expect(summaryRow.fields[0].text.content).toContain('3 项');
      expect(summaryRow.fields[1].text.content).toContain('2 项');
    });

    it('should include task and deliverable summary in progress card', () => {
      const card = buildIterationProgressCard({
        iterationId: 'iter-1',
        iterationName: '迭代 A',
        dayIndex: 1,
        totalTasks: 10,
        completedTasks: 4,
        inProgressTasks: 3,
        blockedTasks: 1,
        taskSummary: '4 项',
        deliverableSummary: '1 项',
        iterationUrl: 'https://example.com/iterations/1',
      });

      const summaryRow = card.content.elements.find((e) =>
        e.tag === 'div' &&
        Array.isArray(e.fields) &&
        e.fields.some((f) => f.text?.content?.includes('**任务**')) &&
        e.fields.some((f) => f.text?.content?.includes('**交付物**'))
      );

      expect(summaryRow).toBeDefined();
      expect(summaryRow.fields[0].text.content).toContain('4 项');
      expect(summaryRow.fields[1].text.content).toContain('1 项');
    });

    it('should include task and deliverable summary in release card', () => {
      const card = buildIterationReleaseCard({
        iterationName: '迭代 A',
        version: 'v1.0.0',
        releasedAt: '2026/03/27',
        taskSummary: '5 项',
        deliverableSummary: '2 项',
        iterationUrl: 'https://example.com/iterations/1',
      });

      const summaryRow = card.content.elements.find((e) =>
        e.tag === 'div' &&
        Array.isArray(e.fields) &&
        e.fields.some((f) => f.text?.content?.includes('**任务**')) &&
        e.fields.some((f) => f.text?.content?.includes('**交付物**'))
      );

      expect(summaryRow).toBeDefined();
      expect(summaryRow.fields[0].text.content).toContain('5 项');
      expect(summaryRow.fields[1].text.content).toContain('2 项');
    });
  });

  describe('buildProjectProgressCard — risk mentions', () => {
    const base = {
      projectName: '测试项目',
      dayIndex: 1,
      eventCount: 0,
      todoStats: { total: 0, completed: 0 },
      taskStats: { total: 0, completed: 0 },
      ticketStats: { total: 0, closed: 0 },
      iterationBreakdown: [],
      keyEvents: [],
      riskItems: [
        { type: '待办', id: 9, title: '跟进客户', reason: '超期 3 天', entity: 'todo', kind: 'overdue', mentionUserId: 5 },
      ],
      mentionOpenIdByUserId: { '5': 'ou_open_test' },
      mentionDisplayNameByUserId: { '5': '张三' },
    };

    it('should embed feishu at tag in fallback lark_md risk block', () => {
      const card = buildProjectProgressCard(base, null);
      const riskDiv = card.content.elements.find(
        (e) => e.tag === 'div' && e.text?.tag === 'lark_md' && String(e.text?.content || '').includes('风险提示')
      );
      expect(riskDiv).toBeDefined();
      expect(riskDiv.text.content).toContain('<at id=ou_open_test>张三</at>');
    });

    it('should escape angle brackets in display name for at tag', () => {
      const card = buildProjectProgressCard({
        ...base,
        mentionDisplayNameByUserId: { '5': '张<三>' },
      }, null);
      const riskDiv = card.content.elements.find(
        (e) => e.tag === 'div' && e.text?.tag === 'lark_md' && String(e.text?.content || '').includes('风险提示')
      );
      expect(riskDiv.text.content).toContain('张三');
      expect(riskDiv.text.content).not.toContain('<三>');
    });
  });

  describe('formatProgressRiskMarkdownLine', () => {
    it('should prefix with at when mapping exists', () => {
      const line = formatProgressRiskMarkdownLine(
        { type: '任务', id: 1, title: 'T', reason: 'R', mentionUserId: 2 },
        { mentionOpenIdByUserId: { '2': 'ou_x' }, mentionDisplayNameByUserId: { '2': '李' } }
      );
      expect(line).toContain('<at id=ou_x>李</at>');
    });
  });
});
