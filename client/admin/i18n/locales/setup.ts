import type { LocaleMap } from './types';

export const setup: { en: LocaleMap; zh: LocaleMap } = {
  en: {
    'setup.title': 'Initialize Platform',
    'setup.subtitle': 'Create your admin account',
    'setup.emailLabel': 'Admin Email',
    'setup.passwordLabel': 'Password',
    'setup.confirmPasswordLabel': 'Confirm Password',
    'setup.submit': 'Create Admin Account',
    'setup.submitting': 'Creating...',
    'setup.error.emailRequired': 'Email is required',
    'setup.error.emailInvalid': 'Invalid email format',
    'setup.error.passwordTooShort': 'Password must be at least 8 characters',
    'setup.error.passwordMismatch': 'Passwords do not match',
    'setup.error.serverError': 'An error occurred. Please try again.',
  },
  zh: {
    'setup.title': '初始化平台',
    'setup.subtitle': '创建您的管理员账户',
    'setup.emailLabel': '管理员邮箱',
    'setup.passwordLabel': '密码',
    'setup.confirmPasswordLabel': '确认密码',
    'setup.submit': '创建管理员账户',
    'setup.submitting': '创建中...',
    'setup.error.emailRequired': '邮箱不能为空',
    'setup.error.emailInvalid': '邮箱格式无效',
    'setup.error.passwordTooShort': '密码长度至少为8个字符',
    'setup.error.passwordMismatch': '两次输入的密码不一致',
    'setup.error.serverError': '发生错误，请重试。',
  },
};
