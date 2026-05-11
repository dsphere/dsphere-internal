/**
 * 飞书卡片模板模块
 * 提供标准化的交互卡片生成函数
 */

/**
 * 状态到卡片模板颜色的映射
 */
const STATUS_TEMPLATE_MAP = {
  Open: 'grey',
  In_Progress: 'blue',
  Paused: 'orange',
  Resolved: 'green',
  Closed: 'purple'
};

/**
 * 状态到中文显示的映射
 */
const STATUS_TEXT_MAP = {
  Open: '待处理',
  In_Progress: '处理中',
  Paused: '已暂停',
  Resolved: '已解决',
  Closed: '已关闭'
};

/**
 * 优先级到显示标签的映射
 */
const PRIORITY_DISPLAY_MAP = {
  P0: '🔴 P0 紧急',
  P1: '🟠 P1 高',
  P2: '🟡 P2 中',
  P3: '🟢 P3 低',
  Low: '🟢 低',
  Medium: '🟡 中',
  High: '🟠 高',
  Critical: '🔴 紧急'
};

/**
 * 获取状态对应的卡片模板颜色
 * @param {string} status 工单状态
 * @returns {string} 模板颜色
 */
export function getStatusTemplate(status) {
  return STATUS_TEMPLATE_MAP[status] || 'grey';
}

/**
 * 获取状态中文显示
 * @param {string} status 工单状态
 * @returns {string} 中文状态
 */
export function getStatusText(status) {
  return STATUS_TEXT_MAP[status] || status || '未知';
}

/**
 * 获取优先级显示文本
 * @param {string} priority 优先级
 * @returns {string} 显示文本
 */
export function getPriorityDisplay(priority) {
  return PRIORITY_DISPLAY_MAP[priority] || priority || '普通';
}

/**
 * 根据工单状态生成可用的操作按钮
 * @param {Object} ticket 工单对象
 * @param {Object} options 选项
 * @returns {Array} 按钮数组
 */
function buildActionButtons(ticket, options = {}) {
  const { _ticketUrl, _showAllActions = true } = options;
  const status = ticket.status || ticket.statusText;
  const ticketId = ticket.id;
  
  const buttons = [];
  
  // 记录跟进 - 始终可用
  buttons.push({
    tag: 'button',
    text: { tag: 'plain_text', content: '记录跟进' },
    type: 'primary',
    value: { action: 'followup', ticketId }
  });
  
  // 根据状态显示不同的操作按钮
  if (status === 'Open' || status === '待处理') {
    buttons.push({
      tag: 'button',
      text: { tag: 'plain_text', content: '开始处理' },
      value: { action: 'start_progress', ticketId }
    });
  }
  
  if (status === 'In_Progress' || status === '处理中') {
    buttons.push({
      tag: 'button',
      text: { tag: 'plain_text', content: '暂停' },
      value: { action: 'pause', ticketId }
    });
    buttons.push({
      tag: 'button',
      text: { tag: 'plain_text', content: '已解决' },
      type: 'default',
      value: { action: 'resolve', ticketId }
    });
  }
  
  if (status === 'Paused' || status === '已暂停') {
    buttons.push({
      tag: 'button',
      text: { tag: 'plain_text', content: '继续处理' },
      value: { action: 'start_progress', ticketId }
    });
    buttons.push({
      tag: 'button',
      text: { tag: 'plain_text', content: '已解决' },
      type: 'default',
      value: { action: 'resolve', ticketId }
    });
  }
  
  return buttons;
}

/**
 * 构建第二行操作按钮（转派、加关注、查看详情）
 * @param {Object} ticket 工单对象
 * @param {Object} options 选项
 * @returns {Array} 按钮数组
 */
function buildSecondaryButtons(ticket, options = {}) {
  const { ticketUrl } = options;
  const ticketId = ticket.id;
  const status = ticket.status || ticket.statusText;
  
  const buttons = [];
  
  // 转派和加关注 - 非关闭状态可用
  if (status !== 'Closed' && status !== '已关闭') {
    buttons.push({
      tag: 'button',
      text: { tag: 'plain_text', content: '转派' },
      value: { action: 'assign', ticketId }
    });
    buttons.push({
      tag: 'button',
      text: { tag: 'plain_text', content: '加关注' },
      value: { action: 'watch', ticketId }
    });
  }
  
  // 查看详情 - 始终可用
  if (ticketUrl) {
    buttons.push({
      tag: 'button',
      text: { tag: 'plain_text', content: '查看详情' },
      url: ticketUrl
    });
  }
  
  return buttons;
}

/**
 * 构建按钮化状态卡片
 * @param {Object} ticket 工单对象
 * @param {Object} options 选项
 * @param {string} options.ticketUrl 工单详情URL
 * @param {string} options.followupsText 最近跟进文本
 * @param {string} options.taskSummary 任务摘要
 * @param {string} options.deliverableSummary 交付物摘要
 * @param {boolean} options.withButtons 是否包含操作按钮（默认true）
 * @returns {Object} 卡片消息对象
 */
export function buildStatusCard(ticket, options = {}) {
  const {
    ticketUrl = '',
    followupsText = '暂无跟进记录',
    taskSummary = '暂无任务',
    deliverableSummary = '暂无交付物',
    withButtons = true
  } = options;
  
  const status = ticket.status || 'Open';
  const statusText = ticket.statusText || getStatusText(status);
  const priority = ticket.priority || 'Medium';
  const priorityDisplay = getPriorityDisplay(priority);
  
  const elements = [
    // 基本信息
    {
      tag: 'div',
      fields: [
        { is_short: true, text: { tag: 'lark_md', content: `**标题**\n${ticket.title || '无标题'}` } },
        { is_short: true, text: { tag: 'lark_md', content: `**状态**\n${statusText}` } }
      ]
    },
    {
      tag: 'div',
      fields: [
        { is_short: true, text: { tag: 'lark_md', content: `**处理人**\n${ticket.assignedTo || '未分配'}` } },
        { is_short: true, text: { tag: 'lark_md', content: `**客户**\n${ticket.customer || '未知'}` } }
      ]
    },
    {
      tag: 'div',
      fields: [
        { is_short: true, text: { tag: 'lark_md', content: `**优先级**\n${priorityDisplay}` } },
        { is_short: true, text: { tag: 'lark_md', content: `**创建时间**\n${ticket.createdAt || '-'}` } }
      ]
    },
    {
      tag: 'div',
      fields: [
        { is_short: true, text: { tag: 'lark_md', content: `**任务**\n${taskSummary}` } },
        { is_short: true, text: { tag: 'lark_md', content: `**交付物**\n${deliverableSummary}` } }
      ]
    },
    // 最近跟进
    {
      tag: 'markdown',
      content: `**最近跟进**\n${followupsText}`
    }
  ];
  
  // 添加操作按钮
  if (withButtons) {
    const primaryButtons = buildActionButtons(ticket, { ticketUrl });
    if (primaryButtons.length > 0) {
      elements.push({
        tag: 'action',
        actions: primaryButtons
      });
    }
    
    const secondaryButtons = buildSecondaryButtons(ticket, { ticketUrl });
    if (secondaryButtons.length > 0) {
      elements.push({
        tag: 'action',
        actions: secondaryButtons
      });
    }
  }
  
  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: `📋 工单 #${ticket.id} 状态` },
        template: getStatusTemplate(status)
      },
      elements
    }
  };
}

/**
 * 构建跟进输入表单卡片
 * @param {number} ticketId 工单ID
 * @param {Object} options 选项
 * @returns {Object} 卡片消息对象
 */
export function buildFollowupFormCard(ticketId, options = {}) {
  const { ticketTitle = '' } = options;
  
  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: '📝 记录跟进' },
        template: 'blue'
      },
      elements: [
        {
          tag: 'div',
          text: { tag: 'lark_md', content: ticketTitle ? `工单：**${ticketTitle}**` : `工单 #${ticketId}` }
        },
        {
          tag: 'div',
          text: { tag: 'lark_md', content: '请在下方输入跟进内容：' }
        },
        {
          tag: 'action',
          actions: [
            {
              tag: 'input',
              name: 'followup_content',
              placeholder: { tag: 'plain_text', content: '输入跟进内容...' },
              width: 'fill'
            }
          ]
        },
        {
          tag: 'action',
          actions: [
            {
              tag: 'button',
              text: { tag: 'plain_text', content: '提交' },
              type: 'primary',
              value: { action: 'submit_followup', ticketId }
            },
            {
              tag: 'button',
              text: { tag: 'plain_text', content: '取消' },
              value: { action: 'cancel' }
            }
          ]
        }
      ]
    }
  };
}

/**
 * 构建暂停原因表单卡片
 * @param {number} ticketId 工单ID
 * @param {Object} options 选项
 * @returns {Object} 卡片消息对象
 */
export function buildPauseReasonFormCard(ticketId, options = {}) {
  const { ticketTitle = '' } = options;
  
  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: '⏸️ 暂停工单' },
        template: 'orange'
      },
      elements: [
        {
          tag: 'div',
          text: { tag: 'lark_md', content: ticketTitle ? `工单：**${ticketTitle}**` : `工单 #${ticketId}` }
        },
        {
          tag: 'div',
          text: { tag: 'lark_md', content: '请输入暂停原因：' }
        },
        {
          tag: 'action',
          actions: [
            {
              tag: 'input',
              name: 'pause_reason',
              placeholder: { tag: 'plain_text', content: '例如：等待客户反馈...' },
              width: 'fill'
            }
          ]
        },
        {
          tag: 'action',
          actions: [
            {
              tag: 'button',
              text: { tag: 'plain_text', content: '确认暂停' },
              type: 'primary',
              value: { action: 'submit_pause', ticketId }
            },
            {
              tag: 'button',
              text: { tag: 'plain_text', content: '取消' },
              value: { action: 'cancel' }
            }
          ]
        }
      ]
    }
  };
}

/**
 * 构建人员选择提示卡片（飞书卡片不直接支持人员选择器，提示用户@方式）
 * @param {number} ticketId 工单ID
 * @param {string} actionType 操作类型：'assign' | 'watch'
 * @param {Object} options 选项
 * @returns {Object} 卡片消息对象
 */
export function buildPersonSelectCard(ticketId, actionType, _options = {}) {
  const isAssign = actionType === 'assign';
  const title = isAssign ? '👤 转派工单' : '👥 添加关注人';
  const instruction = isAssign
    ? '请 **@机器人** 并 **@目标负责人** 发送消息完成转派'
    : '请 **@机器人** 并 **@要添加的关注人** 发送消息添加关注';
  const example = isAssign
    ? '@机器人 指派 @张三'
    : '@机器人 加关注 @张三 @李四';
  
  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: title },
        template: 'blue'
      },
      elements: [
        {
          tag: 'div',
          text: { tag: 'lark_md', content: instruction }
        },
        {
          tag: 'div',
          text: { tag: 'lark_md', content: `💡 示例：\`${example}\`` }
        }
      ]
    }
  };
}

/**
 * 构建欢迎卡片（群绑定成功后发送）
 * @param {Object} ticket 工单对象
 * @param {Object} options 选项
 * @param {string} options.taskSummary 任务摘要
 * @param {string} options.deliverableSummary 交付物摘要
 * @returns {Object} 卡片消息对象
 */
export function buildWelcomeCard(ticket, options = {}) {
  const {
    ticketUrl = '',
    taskSummary = ticket.taskSummary || '暂无任务',
    deliverableSummary = ticket.deliverableSummary || '暂无交付物'
  } = options;
  const ticketId = ticket.id;
  const title = ticket.title || '无标题';
  const priority = ticket.priority || 'Medium';
  const priorityDisplay = getPriorityDisplay(priority);
  
  const elements = [
    {
      tag: 'div',
      text: {
        tag: 'lark_md',
        content: `已绑定工单：**[${priorityDisplay}] ${title}**\n\n👉 点击下方按钮快速操作，或 @我 发送消息记录跟进`
      }
    },
    {
      tag: 'div',
      fields: [
        { is_short: true, text: { tag: 'lark_md', content: `**任务**\n${taskSummary}` } },
        { is_short: true, text: { tag: 'lark_md', content: `**交付物**\n${deliverableSummary}` } }
      ]
    },
    {
      tag: 'action',
      actions: [
        {
          tag: 'button',
          text: { tag: 'plain_text', content: '查看当前状态' },
          type: 'primary',
          value: { action: 'status', ticketId }
        },
        {
          tag: 'button',
          text: { tag: 'plain_text', content: '记录跟进' },
          value: { action: 'followup', ticketId }
        },
        {
          tag: 'button',
          text: { tag: 'plain_text', content: '查看帮助' },
          value: { action: 'help' }
        }
      ]
    }
  ];
  
  if (ticketUrl) {
    elements.push({
      tag: 'action',
      actions: [
        {
          tag: 'button',
          text: { tag: 'plain_text', content: '在系统中查看工单详情' },
          url: ticketUrl
        }
      ]
    });
  }
  
  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: '🎉 工单协作助手已就绪' },
        template: 'green'
      },
      elements
    }
  };
}

/**
 * 构建未绑定群提示卡片
 * @param {Object} options 选项
 * @returns {Object} 卡片消息对象
 */
export function buildUnboundGroupCard(options = {}) {
  const { helpUrl = '' } = options;
  
  const elements = [
    {
      tag: 'div',
      text: {
        tag: 'lark_md',
        content: '当前群尚未绑定工单\n\n👉 请先在工单详情页点击「创建飞书群」完成绑定\n👉 或联系群管理员确认绑定状态'
      }
    }
  ];
  
  if (helpUrl) {
    elements.push({
      tag: 'action',
      actions: [
        {
          tag: 'button',
          text: { tag: 'plain_text', content: '查看帮助' },
          url: helpUrl
        }
      ]
    });
  }
  
  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: '⚠️ 群未绑定工单' },
        template: 'orange'
      },
      elements
    }
  };
}

/**
 * 构建账号未关联提示卡片
 * @param {string} bindingUrl 绑定链接
 * @param {Object} options 选项
 * @returns {Object} 卡片消息对象
 */
export function buildUnlinkedAccountCard(bindingUrl, _options = {}) {
  const elements = [
    {
      tag: 'div',
      text: {
        tag: 'lark_md',
        content: '您的飞书账号尚未关联系统账号\n\n绑定后即可使用完整功能'
      }
    }
  ];
  
  if (bindingUrl) {
    elements.push({
      tag: 'action',
      actions: [
        {
          tag: 'button',
          text: { tag: 'plain_text', content: '立即绑定' },
          type: 'primary',
          url: bindingUrl
        }
      ]
    });
  }
  
  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: '🔗 账号未关联' },
        template: 'orange'
      },
      elements
    }
  };
}

/**
 * 构建操作成功确认卡片
 * @param {string} action 操作类型
 * @param {Object} details 操作详情
 * @returns {Object} 卡片消息对象
 */
export function buildSuccessCard(action, details = {}) {
  const actionMessages = {
    followup: '✅ 跟进已记录',
    start_progress: '✅ 已开始处理',
    pause: '✅ 工单已暂停',
    resolve: '✅ 工单已解决',
    assign: '✅ 已转派',
    watch: '✅ 已添加关注人'
  };
  
  const message = actionMessages[action] || '✅ 操作成功';
  const detailText = details.summary || '';
  
  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: message },
        template: 'green'
      },
      elements: detailText ? [
        {
          tag: 'div',
          text: { tag: 'lark_md', content: detailText }
        }
      ] : []
    }
  };
}

/**
 * 构建帮助卡片
 * @param {Object} options 选项
 * @returns {Object} 卡片消息对象
 */
export function buildHelpCard(options = {}) {
  const { _supportedCommands = [] } = options;
  
  const commandText = `
**📋 基础命令**
• \`状态\` / \`status\` - 查看当前工单状态
• \`help\` / \`帮助\` - 显示此帮助信息

**📌 扩展命令（需在已绑定工单的群内使用）**
• \`已解决\` / \`完成\` - 将工单标记为已解决
• \`指派 @某人\` - 将工单转派给被 @ 的人
• \`加关注 @多人\` - 添加关注人
• \`跟进 内容\` - 添加一条跟进记录
• \`暂停 原因\` - 暂停工单并记录原因
• \`开始处理\` / \`继续处理\` - 开始/继续处理工单
• \`工单内容\` - 查看工单完整正文
• \`跟进记录\` - 查看最近 5 条跟进

**💡 快捷操作**
直接点击状态卡片上的按钮即可快速操作，无需输入命令
`.trim();
  
  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: '🤖 工单协作助手帮助' },
        template: 'blue'
      },
      elements: [
        {
          tag: 'markdown',
          content: commandText
        }
      ]
    }
  };
}

// ─── 自动化推送卡片（PRD 055/056/057） ───

function escapeFeishuAtDisplayName(name) {
  return String(name || '同事').replace(/</g, '').replace(/>/g, '').replace(/"/g, "'");
}

function riskAtPrefixForCard(r, data) {
  const uid = r?.mentionUserId;
  if (uid == null || !Number.isFinite(Number(uid))) return '';
  const key = String(uid);
  const openId = data?.mentionOpenIdByUserId?.[key];
  if (!openId) return '';
  const disp = escapeFeishuAtDisplayName(data?.mentionDisplayNameByUserId?.[key]);
  return `<at id=${openId}>${disp}</at>`;
}

/**
 * 销售项目「风险提示」命令行用的单行 markdown（含 @）
 */
function riskStatusTag(r) {
  return r.statusLabel ? `【${r.statusLabel}】` : '';
}

const RISK_KIND_TITLE = { overdue: '超期提醒', stagnation: '停滞预警', unassigned: '无负责人' };

function formatRiskItemLine(r, data, { bullet = '-', useRedFont = false } = {}) {
  const prefix = r.id != null && r.id !== '' ? `${r.type} #${r.id}` : r.type;
  const at = riskAtPrefixForCard(r, data);
  const reason = r.reason ? (useRedFont ? `（<font color="red">${r.reason}</font>）` : `（${r.reason}）`) : '';
  return `${bullet} ${riskStatusTag(r)}${prefix} ${r.title}${reason}${at ? ' ' + at : ''}`;
}

function buildGroupedRiskLines(riskItems, data, opts = {}) {
  const groups = [];
  for (const kind of ['overdue', 'stagnation', 'unassigned']) {
    const items = riskItems.filter(r => r.kind === kind);
    if (items.length === 0) continue;
    const title = RISK_KIND_TITLE[kind] || kind;
    const lines = items.map(r => formatRiskItemLine(r, data, opts));
    groups.push(`**${title}【${items.length}】**\n${lines.join('\n')}`);
  }
  return groups;
}

export function formatProgressRiskMarkdownLine(r, data) {
  return formatRiskItemLine(r, data, { bullet: '•', useRedFont: true });
}

export function formatGroupedRiskMarkdown(riskItems, data) {
  const groups = buildGroupedRiskLines(riskItems, data, { bullet: '•', useRedFont: true });
  return groups.join('\n');
}

/**
 * 项目进展推送卡片（PRD 055-2）
 * @param {{ projectId: number, projectName: string, dayIndex: number, totalTasks: number, completedTasks: number, inProgressTasks: number, pendingTasks: number, customerName?: string, projectUrl?: string, rdTasksSummary?: string }} data
 * @returns {Object} 飞书交互式卡片
 */
/**
 * 构建项目全景进度推送的模板变量（PRD 055-2）
 * 与飞书卡片模板配合使用，模板变量字段：
 *   day, event_count, daiban_fenzi, daiban_fenmu,
 *   job_fenzi, job_fenmu, diedaixinxi[], fengxiantishi[],
 *   guanjianshijian[], table_raw_array_1[]
 */
export function buildProjectProgressTemplateVariable(data) {
  const { eventCount, todoStats, taskStats, ticketStats, iterationBreakdown, riskItems, keyEvents } = data;

  const diedaixinxi = (iterationBreakdown || []).map(iter => ({
    name: iter.iterationStatus ? `【${iter.iterationStatus}】${iter.iterationName}` : iter.iterationName,
    fenzi: String(iter.completed),
    fenmu: String(iter.total),
  }));

  const fengxiantishi = [];
  for (const kind of ['overdue', 'stagnation', 'unassigned']) {
    const items = (riskItems || []).filter(r => r.kind === kind);
    if (items.length === 0) continue;
    fengxiantishi.push({ name: `${RISK_KIND_TITLE[kind]}【${items.length}】` });
    for (const r of items) {
      const prefix = r.id != null && r.id !== '' ? `${r.type} #${r.id}` : r.type;
      const at = riskAtPrefixForCard(r, data);
      const reason = r.reason ? `（${r.reason}）` : '';
      fengxiantishi.push({ name: `　${riskStatusTag(r)}${prefix} ${r.title}${reason}${at ? ' ' + at : ''}` });
    }
  }

  const guanjianshijian = (keyEvents || []).map(e => {
    const who = e.userName ? `@${e.userName}：` : '';
    return { name: `${who}${e.date} ${e.title}` };
  });

  const totalTodoTask = (todoStats?.total || 0) + (taskStats?.total || 0);
  const doneTodoTask = (todoStats?.completed || 0) + (taskStats?.completed || 0);
  const overallRate = totalTodoTask > 0 ? Math.round((doneTodoTask / totalTodoTask) * 100) : 0;

  const tk = ticketStats || {};
  const ticketClosed = tk.closed ?? 0;
  const ticketTotal = tk.total ?? 0;

  const table_raw_array_1 = [
    { type: '待办', done: String(todoStats?.completed || 0), total: String(todoStats?.total || 0) },
    { type: '任务', done: String(taskStats?.completed || 0), total: String(taskStats?.total || 0) },
    { type: '工单', done: String(ticketClosed), total: String(ticketTotal) },
  ];

  return {
    day: `第 ${data.dayIndex} 天`,
    event_count: String(eventCount || 0),
    daiban_fenzi: String(todoStats?.completed || 0),
    daiban_fenmu: String(todoStats?.total || 0),
    job_fenzi: String(taskStats?.completed || 0),
    job_fenmu: String(taskStats?.total || 0),
    gongdan_fenzi: String(ticketClosed),
    gongdan_fenmu: String(ticketTotal),
    gongdan_zhuangtai: tk.statusSummaryText || '—',
    gongdan_youxianji: tk.prioritySummaryText || '—',
    diedaixinxi,
    fengxiantishi,
    guanjianshijian,
    table_raw_array_1,
    overall_rate: `${overallRate}%`,
    project_name: data.projectName || '',
    project_url: data.projectUrl || '',
  };
}

/**
 * 构建项目进展卡片（模板模式或兜底 interactive 模式）
 * @param {Object} data 项目进展 DTO + dayIndex + projectUrl
 * @param {string|null} templateId 飞书卡片模板 ID，有则使用模板，无则兜底 interactive
 */
export function buildProjectProgressCard(data, templateId) {
  if (templateId) {
    return {
      type: 'template',
      content: {
        type: 'template',
        data: {
          template_id: templateId,
          template_variable: buildProjectProgressTemplateVariable(data),
        },
      },
    };
  }

  const { eventCount, todoStats, taskStats, ticketStats, iterationBreakdown, riskItems, keyEvents } = data;
  const totalTodoTask = (todoStats?.total || 0) + (taskStats?.total || 0);
  const doneTodoTask = (todoStats?.completed || 0) + (taskStats?.completed || 0);
  const overallRate = totalTodoTask > 0 ? Math.round((doneTodoTask / totalTodoTask) * 100) : 0;

  const elements = [];

  const tk = ticketStats || {};
  const completionLines = [
    `**事件**：${eventCount || 0} 个`,
    `**待办**：${todoStats?.completed || 0} / ${todoStats?.total || 0}`,
    `**任务**：${taskStats?.completed || 0} / ${taskStats?.total || 0}`,
    `**工单**：${tk.closed ?? 0} / ${tk.total ?? 0}（已关闭 / 总数）`,
    tk.statusSummaryText ? `　　状态：${tk.statusSummaryText}` : '',
    tk.prioritySummaryText ? `　　优先级：${tk.prioritySummaryText}` : '',
  ].filter(Boolean);
  if (iterationBreakdown && iterationBreakdown.length > 0) {
    for (const iter of iterationBreakdown) {
      const statusTag = iter.iterationStatus ? `【${iter.iterationStatus}】` : '';
      completionLines.push(`　　${statusTag}${iter.iterationName}：${iter.completed} / ${iter.total}`);
    }
  }
  elements.push({
    tag: 'div',
    text: { tag: 'lark_md', content: `**整体完成率（按类型汇总）**  ${overallRate}%\n${completionLines.join('\n')}` },
  });
  elements.push({ tag: 'hr' });

  if (riskItems && riskItems.length > 0) {
    const groups = buildGroupedRiskLines(riskItems, data);
    elements.push({ tag: 'div', text: { tag: 'lark_md', content: `**⚠️ 风险提示**\n${groups.join('\n')}` } });
    elements.push({ tag: 'hr' });
  }

  if (keyEvents && keyEvents.length > 0) {
    const eventLines = keyEvents.map(e => {
      const who = e.userName ? `@${e.userName}：` : '';
      return e.status ? `- ${who}${e.title} — ${e.status}` : `- ${who}${e.date} ${e.title}${e.countdown || ''}`;
    });
    elements.push({ tag: 'div', text: { tag: 'lark_md', content: `**📅 本周关键事件**\n${eventLines.join('\n')}` } });
    elements.push({ tag: 'hr' });
  }

  if (data.projectUrl) {
    elements.push({
      tag: 'action',
      actions: [{ tag: 'button', text: { tag: 'plain_text', content: '查看项目详情' }, type: 'primary', url: data.projectUrl }],
    });
  }

  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: `【项目全景进度】第 ${data.dayIndex} 天 — ${data.projectName}` },
        template: overallRate >= 80 ? 'green' : overallRate >= 40 ? 'blue' : 'orange',
      },
      elements,
    },
  };
}

/**
 * 项目完成通知卡片（PRD 055-3 丰富版）
 * 包含：业务成果、产品交付、关键事件、交付物，全部真实数据
 */
export function buildProjectCompleteCard(data) {
  const elements = [];

  elements.push({
    tag: 'div',
    fields: [
      { is_short: true, text: { tag: 'lark_md', content: `**客户**\n${data.customerName || '-'}` } },
      { is_short: true, text: { tag: 'lark_md', content: `**完成时间**\n${data.completedAt || '-'}` } },
    ],
  });
  elements.push({ tag: 'hr' });

  const todoLines = (data.todoDetails || []).map(t => {
    const icon = t.completed ? '✅' : '⬜';
    const assignee = t.assignee ? ` @${t.assignee}` : '';
    return `${icon} ${t.title}${assignee}`;
  });
  const taskLines = (data.rdTasks || []).map(t => {
    const icon = t.completed ? '✅' : '⬜';
    const no = t.taskNo ? ` #${t.taskNo}` : '';
    const assignee = t.assignee ? ` @${t.assignee}` : '';
    return `${icon}${no} ${t.title}${assignee}`;
  });

  const bizLines = [];
  if (todoLines.length > 0) {
    bizLines.push(`**待办**（${data.todoStats?.completed || 0}/${data.todoStats?.total || 0} 完成）`);
    bizLines.push(...todoLines);
  }
  if (taskLines.length > 0) {
    if (bizLines.length > 0) bizLines.push('');
    bizLines.push(`**研发任务**（${data.taskStats?.completed || 0}/${data.taskStats?.total || 0} 完成）`);
    bizLines.push(...taskLines);
  }
  if (bizLines.length > 0) {
    elements.push({ tag: 'markdown', content: `**📋 业务成果**\n${bizLines.join('\n')}` });
    elements.push({ tag: 'hr' });
  }

  const iterLines = (data.iterationDelivery || []).map(iter => {
    const ver = iter.version ? ` ${iter.version}` : '';
    return `- 迭代${ver} — ${iter.iterationName}（${iter.completed}/${iter.total} 完成）`;
  });
  if (iterLines.length > 0) {
    elements.push({ tag: 'markdown', content: `**📦 产品交付**\n${iterLines.join('\n')}` });
    elements.push({ tag: 'hr' });
  }

  const eventLines = (data.milestoneEvents || []).map(e => {
    const who = e.userName ? `@${e.userName}：` : '';
    return `- ${who}${e.date} ${e.title}（Event #${e.id}）`;
  });
  if (eventLines.length > 0) {
    elements.push({ tag: 'markdown', content: `**🏁 关键事件**\n${eventLines.join('\n')}` });
    elements.push({ tag: 'hr' });
  }

  const delivLines = (data.deliverables || []).map(d => `- ${d}`);
  if (delivLines.length > 0) {
    elements.push({ tag: 'markdown', content: `**📄 交付物**\n${delivLines.join('\n')}` });
    elements.push({ tag: 'hr' });
  }

  if (data.projectUrl) {
    elements.push({
      tag: 'action',
      actions: [{
        tag: 'button',
        text: { tag: 'plain_text', content: '查看项目详情' },
        type: 'primary',
        url: data.projectUrl,
      }],
    });
  }

  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: `🎉 项目「${data.projectName}」已交付！` },
        template: 'green',
      },
      elements,
    },
  };
}

/**
 * 迭代进度推送卡片（PRD 057-2）
 * @param {{ iterationId: string, iterationName: string, dayIndex: number, totalTasks: number, completedTasks: number, inProgressTasks: number, blockedTasks?: number, iterationUrl?: string }} data
 */
export function buildIterationProgressCard(data) {
  const rate = data.totalTasks > 0 ? Math.round((data.completedTasks / data.totalTasks) * 100) : 0;
  const barLen = 10;
  const filled = Math.round(rate / barLen);
  const bar = '▓'.repeat(filled) + '░'.repeat(barLen - filled);

  const elements = [
    {
      tag: 'div',
      fields: [
        { is_short: true, text: { tag: 'lark_md', content: `**推送日**\nDay ${data.dayIndex}` } },
        { is_short: true, text: { tag: 'lark_md', content: `**完成率**\n${bar} ${rate}%` } },
      ],
    },
    {
      tag: 'div',
      fields: [
        { is_short: true, text: { tag: 'lark_md', content: `**已完成** ${data.completedTasks}` } },
        { is_short: true, text: { tag: 'lark_md', content: `**进行中** ${data.inProgressTasks}` } },
      ],
    },
    {
      tag: 'div',
      fields: [
        { is_short: true, text: { tag: 'lark_md', content: `**任务**\n${data.taskSummary || '暂无任务'}` } },
        { is_short: true, text: { tag: 'lark_md', content: `**交付物**\n${data.deliverableSummary || '暂无交付物'}` } },
      ],
    },
  ];

  if (data.blockedTasks > 0) {
    elements.push({ tag: 'markdown', content: `⚠️ **阻塞任务**: ${data.blockedTasks} 项` });
  }

  if (data.iterationUrl) {
    elements.push({
      tag: 'action',
      actions: [{
        tag: 'button',
        text: { tag: 'plain_text', content: '查看迭代详情' },
        type: 'primary',
        url: data.iterationUrl,
      }],
    });
  }

  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: `📈 迭代进度 — ${data.iterationName}` },
        template: rate >= 80 ? 'green' : rate >= 40 ? 'blue' : 'orange',
      },
      elements,
    },
  };
}

const PROJECT_STATUS_TEXT_MAP = {
  Not_Started: '未开始',
  Delivering: '交付中',
  Completed: '已完成',
  On_Hold: '已暂停',
  Cancelled: '已取消',
  In_Progress: '进行中',
};

function getProjectStatusText(status) {
  return PROJECT_STATUS_TEXT_MAP[status] || status || '-';
}

/**
 * 项目启动卡片模板变量（配合飞书卡片模板使用）
 */
export function buildProjectStartTemplateVariable(data) {
  const period = [data.startDate, data.endDate].filter(Boolean).join(' ~ ') || '-';
  const members = Array.isArray(data.memberNames) && data.memberNames.length > 0
    ? data.memberNames.join('、')
    : '暂无成员';
  return {
    sale_project_name: data.projectName || '-',
    customer: data.customerName || '-',
    project_begin_end: period,
    person_in_charge: data.ownerName || '未指定',
    memners: members,
    status: getProjectStatusText(data.status),
    daiban_count: String(data.todoCount ?? 0),
    lichengbei: String(data.eventCount ?? 0),
  };
}

/**
 * 项目启动通知（建群后发送）
 * @param {{ projectName, customerName, ownerName, memberNames, startDate, endDate, status, todoCount, eventCount, projectUrl }} data
 * @param {string|null} templateId 飞书卡片模板 ID，有则使用模板，无则兜底 interactive
 */
export function buildProjectStartCard(data, templateId) {
  if (templateId) {
    return {
      type: 'template',
      content: {
        type: 'template',
        data: {
          template_id: templateId,
          template_variable: buildProjectStartTemplateVariable(data),
        },
      },
    };
  }

  const period = [data.startDate, data.endDate].filter(Boolean).join(' ~ ') || '-';
  const members = data.memberNames?.length > 0 ? data.memberNames.join('、') : '暂无成员';
  const lines = [
    `**项目**：${data.projectName}`,
    `**客户**：${data.customerName || '-'}`,
    `**周期**：${period}`,
    `**负责人**：${data.ownerName || '未指定'}`,
    `**成员**：${members}`,
  ];
  if (data.status) lines.push(`**状态**：${getProjectStatusText(data.status)}`);
  lines.push('', '群内将定期自动同步项目进展，请关注关键节点提醒。');

  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: '🚀 项目群已创建' },
        template: 'blue',
      },
      elements: [
        { tag: 'markdown', content: lines.join('\n') },
        {
          tag: 'div',
          fields: [
            { is_short: true, text: { tag: 'lark_md', content: `**待办**\n${data.todoCount ?? 0} 项` } },
            { is_short: true, text: { tag: 'lark_md', content: `**里程碑**\n${data.eventCount ?? 0} 项` } },
          ],
        },
        ...(data.projectUrl ? [{
          tag: 'action',
          actions: [{
            tag: 'button',
            text: { tag: 'plain_text', content: '查看详情' },
            type: 'primary',
            url: data.projectUrl,
          }],
        }] : []),
      ],
    },
  };
}

/**
 * 迭代启动通知（PRD 057 §4.1）
 * @param {{ iterationName, startDate, endDate, ownerName, memberNames, goal, taskSummary, deliverableSummary, iterationUrl }} data
 */
export function buildIterationStartCard(data) {
  const period = [data.startDate, data.endDate].filter(Boolean).join(' ~ ') || '-';
  const members = data.memberNames?.length > 0 ? data.memberNames.join('、') : '暂无成员';
  const lines = [
    `**迭代**：${data.iterationName}`,
    `**周期**：${period}`,
    `**负责人**：${data.ownerName || '未指定'}`,
    `**成员**：${members}`,
  ];
  if (data.goal) lines.push(`**目标**：${data.goal}`);
  lines.push('', '群内将在 **第 1/3/5 个工作日** 自动同步进展（10:00），请关注关键节点提醒。');

  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: '🚀 迭代已启动' },
        template: 'blue',
      },
      elements: [
        { tag: 'markdown', content: lines.join('\n') },
        {
          tag: 'div',
          fields: [
            { is_short: true, text: { tag: 'lark_md', content: `**任务**\n${data.taskSummary || '暂无任务'}` } },
            { is_short: true, text: { tag: 'lark_md', content: `**交付物**\n${data.deliverableSummary || '暂无交付物'}` } },
          ],
        },
        ...(data.iterationUrl ? [{
          tag: 'action',
          actions: [{
            tag: 'button',
            text: { tag: 'plain_text', content: '查看详情' },
            type: 'primary',
            url: data.iterationUrl,
          }],
        }] : []),
      ],
    },
  };
}

/**
 * 迭代发布成功通知（PRD 057-3）
 */
export function buildIterationReleaseCard(data) {
  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: `🚀 迭代发布 — ${data.iterationName}` },
        template: 'green',
      },
      elements: [
        { tag: 'markdown', content: `**版本**: ${data.version || '-'}\n**发布时间**: ${data.releasedAt || '-'}` },
        {
          tag: 'div',
          fields: [
            { is_short: true, text: { tag: 'lark_md', content: `**任务**\n${data.taskSummary || '暂无任务'}` } },
            { is_short: true, text: { tag: 'lark_md', content: `**交付物**\n${data.deliverableSummary || '暂无交付物'}` } },
          ],
        },
        ...(data.iterationUrl ? [{
          tag: 'action',
          actions: [{
            tag: 'button',
            text: { tag: 'plain_text', content: '查看详情' },
            type: 'primary',
            url: data.iterationUrl,
          }],
        }] : []),
      ],
    },
  };
}

/**
 * 个人晨会摘要卡片（PRD 056-1 模板卡片版）
 * @param {Object} data 个人摘要数据
 * @param {string|null} templateId 飞书卡片模板 ID，默认 AAqKPkiu0WlD6
 */
export function buildPersonalDigestCard(data, templateId) {
  const today = new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Shanghai' });

  const jinri_wait_done = (data.todayTodos || []).slice(0, 15).map(t => {
    const no = t.taskNo ? `#${t.taskNo} ` : '';
    const pri = t.priority ? getPriorityDisplay(t.priority) + ' ' : '';
    const overdue = t.overdueDays > 0 ? ` (超期${t.overdueDays}天)` : '';
    return { name: `${pri}${no}${t.title}${overdue}` };
  });

  if (jinri_wait_done.length === 0) jinri_wait_done.push({ name: '无待办' });

  const jinri_diedai = (data.iterationDigests || []).map(d => {
    const day = d.dayIndex ? `第${d.dayIndex}天` : '';
    const deadline = d.endDate ? `${d.endDate}上线` : '';
    const parts = [d.name, day, `完成率${d.rate}%`, deadline].filter(Boolean).join(' | ');
    return { name: parts };
  });
  if (jinri_diedai.length === 0) jinri_diedai.push({ name: '无关联迭代' });

  const fengxianzuse = (data.riskItems || []).slice(0, 10).map(r => {
    const pri = r.priority === 'Critical' ? '🔴 ' : '';
    return { name: `${pri}${r.title}：${r.reason}` };
  });
  if (fengxianzuse.length === 0) fengxianzuse.push({ name: '无风险项' });

  const jinriguanjian = (data.todayScheduleEvents || []).map(e => {
    const time = e.startTime ? `${e.startTime} ` : '';
    const proj = e.projectName ? `（${e.projectName}）` : '';
    return { name: `${time}${e.title}${proj}` };
  });
  if (jinriguanjian.length === 0) jinriguanjian.push({ name: '无关键节点' });

  return {
    type: 'template',
    content: {
      type: 'template',
      data: {
        template_id: templateId || 'AAqKPkiu0WlD6',
        template_variable: {
          date: today,
          jinri_wait_done,
          jinri_diedai,
          fengxianzuse,
          jinriguanjian,
        },
      },
    },
  };
}

/**
 * 实时任务提醒卡片（PRD 056-2）
 * @param {{ taskTitle: string, taskType: string, priority?: string, assigneeName?: string, triggerReason: string, taskUrl?: string }} data
 */
export function buildRealtimeAlertCard(data) {
  const priorityText = data.priority ? getPriorityDisplay(data.priority) : '';

  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: `🔔 任务提醒 — ${data.taskTitle}` },
        template: data.priority === 'P0' || data.priority === 'Critical' ? 'red' : 'orange',
      },
      elements: [
        {
          tag: 'div',
          fields: [
            { is_short: true, text: { tag: 'lark_md', content: `**类型**\n${data.taskType || '任务'}` } },
            ...(priorityText ? [{ is_short: true, text: { tag: 'lark_md', content: `**优先级**\n${priorityText}` } }] : []),
          ],
        },
        { tag: 'markdown', content: `**原因**: ${data.triggerReason}` },
        ...(data.taskUrl ? [{
          tag: 'action',
          actions: [{
            tag: 'button',
            text: { tag: 'plain_text', content: '查看详情' },
            type: 'primary',
            url: data.taskUrl,
          }],
        }] : []),
      ],
    },
  };
}

/**
 * 迭代健康度快照卡片（PRD 056-3，P2 可选）
 * @param {{ iterationName: string, totalTasks: number, completedRate: number, blockedCount: number, riskCount: number, onTrack: boolean, iterationUrl?: string }} data
 */
export function buildHealthSnapshotCard(data) {
  const statusEmoji = data.onTrack ? '🟢' : '🔴';
  const statusText = data.onTrack ? '正常' : '存在风险';

  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: `${statusEmoji} 迭代健康度 — ${data.iterationName}` },
        template: data.onTrack ? 'green' : 'red',
      },
      elements: [
        {
          tag: 'div',
          fields: [
            { is_short: true, text: { tag: 'lark_md', content: `**整体状态**\n${statusText}` } },
            { is_short: true, text: { tag: 'lark_md', content: `**完成率**\n${data.completedRate}%` } },
          ],
        },
        {
          tag: 'div',
          fields: [
            { is_short: true, text: { tag: 'lark_md', content: `**阻塞**\n${data.blockedCount} 项` } },
            { is_short: true, text: { tag: 'lark_md', content: `**风险**\n${data.riskCount} 项` } },
          ],
        },
        ...(data.iterationUrl ? [{
          tag: 'action',
          actions: [{
            tag: 'button',
            text: { tag: 'plain_text', content: '查看迭代' },
            type: 'primary',
            url: data.iterationUrl,
          }],
        }] : []),
      ],
    },
  };
}

/**
 * 迭代上线提醒 — 私信卡片（发给个人，列出该用户的未完成任务）
 */
export function buildDeadlineDmCard({ iterationName, endDateStr, tasks, iterationUrl }) {
  const taskElements = tasks.map(t => ({
    tag: 'markdown',
    content: `• **#${t.task_no || '-'}** ${t.title}　\`${t.status}\`${t.priority === 'Critical' || t.priority === 'High' ? '　🔴' : ''}`,
  }));

  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: `⚠️ 迭代「${iterationName}」将于 ${endDateStr} 上线` },
        template: 'orange',
      },
      elements: [
        { tag: 'markdown', content: `你有 **${tasks.length}** 个任务未完成，请尽快处理：` },
        { tag: 'hr' },
        ...taskElements,
        { tag: 'hr' },
        ...(iterationUrl ? [{
          tag: 'action',
          actions: [{
            tag: 'button',
            text: { tag: 'plain_text', content: '查看迭代详情' },
            type: 'primary',
            url: iterationUrl,
          }],
        }] : []),
      ],
    },
  };
}

/**
 * 迭代上线提醒 — 群通知卡片（发到群，汇总所有人的未完成任务）
 */
export function buildDeadlineGroupCard({ iterationName, endDateStr, totalTasks, byUser, userMap, iterationUrl }) {
  const personSections = [];
  for (const [uid, userTasks] of byUser) {
    const userName = userMap.get(uid)?.name || `用户${uid}`;
    const lines = userTasks.map(t =>
      `• #${t.task_no || '-'} ${t.title}　\`${t.status}\``
    ).join('\n');
    personSections.push({
      tag: 'markdown',
      content: `**${userName}**（${userTasks.length} 个）\n${lines}`,
    });
  }

  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: `⚠️ 迭代「${iterationName}」将于 ${endDateStr} 上线 — 未完成任务` },
        template: 'red',
      },
      elements: [
        { tag: 'markdown', content: `共 **${totalTasks}** 个任务未完成，涉及 **${byUser.size}** 人` },
        { tag: 'hr' },
        ...personSections,
        { tag: 'hr' },
        ...(iterationUrl ? [{
          tag: 'action',
          actions: [{
            tag: 'button',
            text: { tag: 'plain_text', content: '查看迭代详情' },
            type: 'primary',
            url: iterationUrl,
          }],
        }] : []),
      ],
    },
  };
}

export default {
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
  buildProjectProgressCard,
  buildProjectProgressTemplateVariable,
  buildProjectStartTemplateVariable,
  buildProjectCompleteCard,
  buildIterationProgressCard,
  buildIterationStartCard,
  buildIterationReleaseCard,
  buildPersonalDigestCard,
  buildRealtimeAlertCard,
  buildHealthSnapshotCard,
  buildDeadlineDmCard,
  buildDeadlineGroupCard,
};
