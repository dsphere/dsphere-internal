import type { LocaleMap } from './types';

export const system: { en: LocaleMap; zh: LocaleMap } = {
  en: {
    'system.title': 'System Settings',
    'system.timezone.title': 'System Timezone',
    'system.timezone.description': 'Changing the timezone will affect the execution time of all scheduled tasks (such as daily reports, automatic leave processing, etc.).',
    'system.timezone.changeWarning': 'After the timezone change, all scheduled tasks will be rescheduled with the new timezone.',
    'system.error.loadFailed': 'Failed to load system settings',
    'system.error.updateFailed': 'Failed to update system timezone',
  },
  zh: {
    'system.title': '系统设置',
    'system.timezone.title': '系统时区',
    'system.timezone.description': '更改时区将影响所有定时任务的执行时间（如每日报表、休假自动处理等）。',
    'system.timezone.changeWarning': '时区变更后，所有定时任务将以新的时区重新调度。',
    'system.error.loadFailed': '加载系统设置失败',
    'system.error.updateFailed': '更新系统时区失败',
  },
};
