import type { LocaleMap } from './types';

export const audit: { en: LocaleMap; zh: LocaleMap } = {
  en: {
    'audit.title': 'Audit Log',
    'audit.subtitle': 'Recent platform admin activity (API and page views)',
    'audit.noEntries': 'No entries yet',
    'audit.col.time': 'Time',
    'audit.col.summary': 'Summary',
    'audit.col.type': 'Type',
    'audit.col.admin': 'Admin',
    'audit.col.source': 'Source',
  },
  zh: {
    'audit.title': '审计日志',
    'audit.subtitle': '近期平台管理员活动 (API 和页面访问)',
    'audit.noEntries': '暂无记录',
    'audit.col.time': '时间',
    'audit.col.summary': '摘要',
    'audit.col.type': '类型',
    'audit.col.admin': '管理员',
    'audit.col.source': '来源',
  },
};
