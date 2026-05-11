/**
 * usageModuleLabel.ts
 * 使用统计页面专用：usage 模块枚举（大写）→ 可读名称映射。
 * 与 ALLOWED_MODULE_FUNCTIONS 的 key 保持同步。
 * 不依赖 React Hook，可在纯工具函数和 JSX 中安全使用。
 */

export const USAGE_MODULE_LABEL_ZH: Record<string, string> = {
  HOME:             '首页',
  DASHBOARD:        '仪表盘',
  LIST:             '客户列表',
  AGENCY:           '代理商',
  SALES:            '销售与财务',
  PROJECTS:         '销售项目',
  RD_PROJECTS:      '产研工作台',
  PRODUCT_ROADMAP:  '产品管理',
  QA:               '质量保障',
  TICKETS:          '工单管理',
  TASKS:            '任务管理',
  HR:               '人力管理',
  HR_OKR:           'OKR 管理',
  RECRUITMENT:      '招聘管理',
  MEMBERS:          '成员管理',
  SETTINGS:         '系统设置',
  AUDIT:            '审计日志',
  KNOWLEDGE:        '客户问答',
  LICENSE:          '许可证管理',
  COST_CONTROL:     '成本控制',
  EXPENSE_CLAIM:    '费用报销',
  EMAIL:            '邮件',
  TECHNICAL_CENTER: '技术中心',
  DELIVERY_ASSETS:  '交付资产',
  APPROVAL_CENTER:  '审批中心',
  ALIYUN_BILLING:   '云服务账单',
};

export const USAGE_MODULE_LABEL_EN: Record<string, string> = {
  HOME:             'Home',
  DASHBOARD:        'Dashboard',
  LIST:             'Customers',
  AGENCY:           'Agencies',
  SALES:            'Sales & Finance',
  PROJECTS:         'Sales Projects',
  RD_PROJECTS:      'R&D Workstation',
  PRODUCT_ROADMAP:  'Product',
  QA:               'Q&A',
  TICKETS:          'Tickets',
  TASKS:            'Tasks',
  HR:               'HR Management',
  HR_OKR:           'OKR Management',
  RECRUITMENT:      'Recruitment',
  MEMBERS:          'Members',
  SETTINGS:         'Settings',
  AUDIT:            'Audit Logs',
  KNOWLEDGE:        'Customer Q&A',
  LICENSE:          'License Management',
  COST_CONTROL:     'Cost Control',
  EXPENSE_CLAIM:    'Expense Claims',
  EMAIL:            'Email',
  TECHNICAL_CENTER: 'Technical Center',
  DELIVERY_ASSETS:  'Delivery Assets',
  APPROVAL_CENTER:  'Approval Center',
  ALIYUN_BILLING:   'Cloud Service Billing',
};

/**
 * 获取模块可读名称。
 * @param moduleCode  数据库中存储的模块枚举值（大写，如 "TICKETS"）
 * @param lang        语言，默认 'zh'
 * @returns 可读名称；无法匹配时原样返回 moduleCode（降级兜底）
 */
export function getModuleLabel(moduleCode: string, lang: 'zh' | 'en' = 'zh'): string {
  const map = lang === 'en' ? USAGE_MODULE_LABEL_EN : USAGE_MODULE_LABEL_ZH;
  return map[moduleCode] ?? moduleCode;
}
