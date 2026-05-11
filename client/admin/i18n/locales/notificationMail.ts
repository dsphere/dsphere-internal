import type { LocaleMap } from './types';

export const notificationMail: { en: LocaleMap; zh: LocaleMap } = {
  en: {
    'notificationMail.title': 'Notification Mail',
    'notificationMail.subtitle': 'Platform-level mail account used to send global notifications to all tenants.',
    'notificationMail.fromName': 'From Name',
    'notificationMail.fromEmail': 'From Email',
    'notificationMail.smtpHost': 'SMTP Host',
    'notificationMail.smtpPort': 'SMTP Port',
    'notificationMail.smtpUser': 'SMTP User',
    'notificationMail.smtpPassword': 'SMTP Password',
  },
  zh: {
    'notificationMail.title': '通知邮件',
    'notificationMail.subtitle': '平台级邮件账户，用于向所有租户发送全局通知。',
    'notificationMail.fromName': '发件人名称',
    'notificationMail.fromEmail': '发件邮箱',
    'notificationMail.smtpHost': 'SMTP 主机',
    'notificationMail.smtpPort': 'SMTP 端口',
    'notificationMail.smtpUser': 'SMTP 用户',
    'notificationMail.smtpPassword': 'SMTP 密码',
  },
};
