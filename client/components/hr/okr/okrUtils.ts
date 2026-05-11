import { OkrKeyResult, OkrLevel, OkrObjective } from '../../../types';

export const inputStyle = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500';
export const levelOptions: OkrLevel[] = ['COMPANY', 'TEAM', 'MEMBER'];
export const OBJECTIVE_TITLE_PREFIX = 'OBJ - ';
export const KEY_RESULT_TITLE_PREFIX = 'KEY - ';

export const formatDisplayDate = (value?: string | null) => {
  if (!value) return '-';
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString();
  }
  return String(value).split('T')[0].split(' ')[0];
};

export const statusBadgeStyle = (status?: string) => {
  switch (status) {
    case 'Completed':
      return 'bg-emerald-100 text-emerald-700';
    case 'Active':
    case 'On Track':
      return 'bg-indigo-100 text-indigo-700';
    case 'At Risk':
      return 'bg-amber-100 text-amber-700';
    case 'Archived':
      return 'bg-gray-100 text-gray-600';
    default:
      return 'bg-slate-100 text-slate-700';
  }
};

export const stripTitlePrefix = (title: string | null | undefined, prefix: string) =>
  String(title || '').replace(new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i'), '');

export const withTitlePrefix = (title: string | null | undefined, prefix: string) => {
  const normalized = String(title || '').trim();
  if (!normalized) return '';
  const stripped = stripTitlePrefix(normalized, prefix).trim();
  return `${prefix}${stripped}`;
};

export const toDescriptionPreview = (value?: string | null) => {
  if (!value) return '';
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

export const calcKrProgress = (kr: OkrKeyResult) => {
  const start = Number(kr.startValue ?? 0);
  const current = Number(kr.currentValue ?? 0);
  const target = Number(kr.targetValue ?? 0);
  const denominator = target - start;
  if (denominator <= 0) return current >= target ? 100 : 0;
  const progress = ((current - start) / denominator) * 100;
  return Math.max(0, Math.min(100, Number(progress.toFixed(2))));
};

export const resolveLocaleText = (
  t: ((key: string) => string) | undefined,
  key: string,
  fallback: string
) => {
  if (!t) return fallback;
  const value = t(key);
  if (!value || value === key) return fallback;
  return value;
};

const toDate = (value?: string | null) => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const getDaysSince = (value?: string | null): number | null => {
  const date = toDate(value);
  if (!date) return null;
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  if (diffMs < 0) return 0;
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
};

export const getObjectiveHealth = (objective: OkrObjective): 'On Track' | 'Needs Attention' | 'Blocked' => {
  const status = String(objective.status || '');
  if (status === 'Completed') return 'On Track';
  if (status === 'At Risk') return 'Blocked';
  if (status === 'Archived') return 'Needs Attention';

  const progress = Number(objective.progress || 0);
  const start = toDate(objective.periodStart);
  const end = toDate(objective.periodEnd);
  if (!start || !end || end.getTime() <= start.getTime()) {
    if (progress >= 60) return 'On Track';
    if (progress >= 25) return 'Needs Attention';
    return 'Blocked';
  }

  const now = new Date();
  const total = end.getTime() - start.getTime();
  const elapsed = Math.max(0, Math.min(total, now.getTime() - start.getTime()));
  const expectedProgress = (elapsed / total) * 100;
  const gap = progress - expectedProgress;
  if (gap < -20) return 'Blocked';
  if (gap < -8) return 'Needs Attention';
  return 'On Track';
};

export const getHealthStyle = (health: 'On Track' | 'Needs Attention' | 'Blocked') => {
  if (health === 'On Track') return 'bg-emerald-100 text-emerald-700 border border-emerald-200';
  if (health === 'Needs Attention') return 'bg-amber-100 text-amber-700 border border-amber-200';
  return 'bg-rose-100 text-rose-700 border border-rose-200';
};

export const getCurrentQuarterRange = () => {
  const now = new Date();
  const quarterStartMonth = Math.floor(now.getMonth() / 3) * 3;
  const start = new Date(now.getFullYear(), quarterStartMonth, 1);
  const end = new Date(now.getFullYear(), quarterStartMonth + 3, 0);
  const toYmd = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };
  return { start: toYmd(start), end: toYmd(end) };
};
