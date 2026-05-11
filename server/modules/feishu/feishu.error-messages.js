/**
 * 飞书错误提示配置模块
 * 提供统一的、产品化的错误提示文案
 */

/**
 * 错误消息配置
 * 每个错误包含：title（标题）、detail（详情）、suggestion（建议）
 */
export const ERROR_MESSAGES = {
  // 权限类错误
  NO_PERMISSION_ASSIGN: {
    title: '无法转派',
    detail: '您没有此工单的转派权限',
    suggestion: '请联系工单负责人或管理员'
  },
  NO_PERMISSION_RESOLVE: {
    title: '无法标记已解决',
    detail: '只有工单负责人可以标记已解决',
    suggestion: '请联系当前负责人操作'
  },
  NO_PERMISSION_PAUSE: {
    title: '无法暂停',
    detail: '只有工单负责人可以暂停工单',
    suggestion: '请联系当前负责人操作'
  },
  NO_PERMISSION_START: {
    title: '无法开始处理',
    detail: '您没有此工单的处理权限',
    suggestion: '请联系工单管理员分配权限'
  },
  NO_PERMISSION_WATCH: {
    title: '无法添加关注人',
    detail: '您没有此工单的操作权限',
    suggestion: '请联系工单负责人或管理员'
  },
  NO_PERMISSION_FOLLOWUP: {
    title: '无法记录跟进',
    detail: '您没有此工单的跟进权限',
    suggestion: '请确认您是工单关注人或负责人'
  },
  
  // 状态类错误
  INVALID_STATUS_TRANSITION: {
    title: '状态变更失败',
    detail: '工单当前状态不允许此操作',
    suggestion: '请先确认工单状态后重试'
  },
  TICKET_CLOSED: {
    title: '工单已关闭',
    detail: '已关闭的工单无法直接修改',
    suggestion: '如需继续处理，请先在系统中重新打开工单'
  },
  TICKET_RESOLVED: {
    title: '工单已解决',
    detail: '已解决的工单无法执行此操作',
    suggestion: '如有新问题，建议创建新工单'
  },
  TICKET_NOT_FOUND: {
    title: '工单不存在',
    detail: '未找到指定的工单',
    suggestion: '请确认工单ID是否正确'
  },
  ALREADY_IN_PROGRESS: {
    title: '工单已在处理中',
    detail: '当前工单已经是处理中状态',
    suggestion: '无需重复操作'
  },
  ALREADY_PAUSED: {
    title: '工单已暂停',
    detail: '当前工单已经是暂停状态',
    suggestion: '如需继续处理，请点击「继续处理」'
  },
  
  // 绑定类错误
  GROUP_NOT_BOUND: {
    title: '群未绑定工单',
    detail: '当前群尚未关联任何工单',
    suggestion: '请在工单详情页点击「创建飞书群」完成绑定'
  },
  ACCOUNT_NOT_LINKED: {
    title: '账号未关联',
    detail: '您的飞书账号尚未关联系统账号',
    suggestion: '请访问 {bindingUrl} 完成绑定'
  },
  USER_NOT_FOUND: {
    title: '用户不存在',
    detail: '未找到指定用户，可能账号未关联或用户不存在',
    suggestion: '请确认用户已关联飞书账号'
  },
  ASSIGNEE_NOT_FOUND: {
    title: '指派对象未找到',
    detail: '被@的用户未在系统中找到',
    suggestion: '请确认对方已关联飞书账号，或直接在系统中转派'
  },
  
  // 输入类错误
  MISSING_CONTENT: {
    title: '内容不能为空',
    detail: '请输入跟进内容',
    suggestion: '请输入有效内容后重试'
  },
  MISSING_REASON: {
    title: '原因不能为空',
    detail: '暂停工单需要填写原因',
    suggestion: '请输入暂停原因后重试'
  },
  MISSING_ASSIGNEE: {
    title: '未指定负责人',
    detail: '转派操作需要@一位用户',
    suggestion: '请使用格式：指派 @某人'
  },
  CONTENT_TOO_LONG: {
    title: '内容过长',
    detail: '输入内容超出长度限制',
    suggestion: '请精简内容后重试'
  },
  
  // 操作类错误
  OPERATION_FAILED: {
    title: '操作失败',
    detail: '执行操作时发生错误',
    suggestion: '请稍后重试，如持续出现请联系管理员'
  },
  CONCURRENT_MODIFICATION: {
    title: '操作冲突',
    detail: '工单刚被其他人修改',
    suggestion: '请刷新后重试'
  },
  
  // 通用错误
  SYSTEM_ERROR: {
    title: '系统繁忙',
    detail: '请求处理失败，请稍后重试',
    suggestion: '如持续出现，请联系管理员'
  },
  NETWORK_ERROR: {
    title: '网络异常',
    detail: '与服务器通信失败',
    suggestion: '请检查网络连接后重试'
  },
  UNKNOWN_ERROR: {
    title: '未知错误',
    detail: '发生了意外错误',
    suggestion: '请稍后重试或联系管理员'
  }
};

/**
 * 格式化错误卡片
 * @param {string} errorKey 错误键名
 * @param {Object} context 上下文变量（用于替换占位符）
 * @returns {Object} 飞书卡片消息对象
 */
export function formatErrorCard(errorKey, context = {}) {
  const msg = ERROR_MESSAGES[errorKey] || ERROR_MESSAGES.UNKNOWN_ERROR;
  
  const replaceVars = (str) => {
    if (!str || typeof str !== 'string') return str || '';
    return str.replace(/\{(\w+)\}/g, (_, key) => context[key] || `{${key}}`);
  };
  
  const detail = replaceVars(msg.detail);
  const suggestion = replaceVars(msg.suggestion);
  
  return {
    type: 'interactive',
    content: {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: 'plain_text', content: `⚠️ ${msg.title}` },
        template: 'red'
      },
      elements: [
        {
          tag: 'div',
          text: { tag: 'lark_md', content: detail }
        },
        {
          tag: 'div',
          text: { tag: 'lark_md', content: `💡 ${suggestion}` }
        }
      ]
    }
  };
}

/**
 * 格式化错误文本（纯文本版本，用于简单回复）
 * @param {string} errorKey 错误键名
 * @param {Object} context 上下文变量
 * @returns {string} 格式化的错误文本
 */
export function formatErrorText(errorKey, context = {}) {
  const msg = ERROR_MESSAGES[errorKey] || ERROR_MESSAGES.UNKNOWN_ERROR;
  
  const replaceVars = (str) => {
    if (!str || typeof str !== 'string') return str || '';
    return str.replace(/\{(\w+)\}/g, (_, key) => context[key] || `{${key}}`);
  };
  
  const detail = replaceVars(msg.detail);
  const suggestion = replaceVars(msg.suggestion);
  
  return `⚠️ ${msg.title}\n${detail}\n💡 ${suggestion}`;
}

/**
 * 判断错误是否为权限相关
 * @param {string} errorKey 错误键名
 * @returns {boolean}
 */
export function isPermissionError(errorKey) {
  if (!errorKey) return false;
  return errorKey.startsWith('NO_PERMISSION_');
}

/**
 * 判断错误是否为状态相关
 * @param {string} errorKey 错误键名
 * @returns {boolean}
 */
export function isStatusError(errorKey) {
  const statusErrors = [
    'INVALID_STATUS_TRANSITION',
    'TICKET_CLOSED',
    'TICKET_RESOLVED',
    'ALREADY_IN_PROGRESS',
    'ALREADY_PAUSED'
  ];
  return statusErrors.includes(errorKey);
}

/**
 * 判断错误是否为绑定相关
 * @param {string} errorKey 错误键名
 * @returns {boolean}
 */
export function isBindingError(errorKey) {
  const bindingErrors = [
    'GROUP_NOT_BOUND',
    'ACCOUNT_NOT_LINKED',
    'USER_NOT_FOUND',
    'ASSIGNEE_NOT_FOUND'
  ];
  return bindingErrors.includes(errorKey);
}

/**
 * 根据原始错误映射到标准错误键
 * @param {Error|Object|string} error 原始错误
 * @returns {string} 错误键名
 */
export function mapErrorToKey(error) {
  if (!error) return 'UNKNOWN_ERROR';
  
  const message = (typeof error === 'string' ? error : (error.message || '')).toLowerCase();
  const code = (typeof error === 'object' && error.code) ? error.code : '';
  
  // 权限错误
  if (message.includes('permission') || message.includes('权限') || code === 'FORBIDDEN') {
    return 'NO_PERMISSION_FOLLOWUP';
  }
  
  // 关闭/已解决状态（优先于通用状态检查）
  if (message.includes('closed') || message.includes('关闭')) {
    return 'TICKET_CLOSED';
  }
  if (message.includes('resolved') || message.includes('已解决')) {
    return 'TICKET_RESOLVED';
  }
  
  // 状态转移错误
  if (message.includes('status') || message.includes('状态')) {
    return 'INVALID_STATUS_TRANSITION';
  }
  
  // 绑定错误（优先于 not found，因为 "not bound" 包含 "not"）
  if (message.includes('not bound') || message.includes('未绑定')) {
    if (message.includes('group') || message.includes('群')) {
      return 'GROUP_NOT_BOUND';
    }
    return 'GROUP_NOT_BOUND';
  }
  if (message.includes('not linked') || message.includes('未关联')) {
    return 'ACCOUNT_NOT_LINKED';
  }
  
  // 未找到错误
  if (message.includes('not found') || message.includes('不存在') || code === 'NOT_FOUND') {
    if (message.includes('user') || message.includes('用户')) {
      return 'USER_NOT_FOUND';
    }
    if (message.includes('ticket') || message.includes('工单')) {
      return 'TICKET_NOT_FOUND';
    }
    return 'TICKET_NOT_FOUND';
  }
  
  // 冲突错误
  if (message.includes('conflict') || message.includes('version') || code === 'CONFLICT') {
    return 'CONCURRENT_MODIFICATION';
  }
  
  // 网络错误
  if (message.includes('network') || message.includes('timeout') || message.includes('econnrefused')) {
    return 'NETWORK_ERROR';
  }
  
  // 默认系统错误
  return 'SYSTEM_ERROR';
}

export default {
  ERROR_MESSAGES,
  formatErrorCard,
  formatErrorText,
  isPermissionError,
  isStatusError,
  isBindingError,
  mapErrorToKey
};
