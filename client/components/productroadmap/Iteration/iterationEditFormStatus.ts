/** 与列表筛选、normalizeIterationStatus 对齐；须含 Released（发布后），否则下拉无对应 option 会回退成「未开始」 */
export const ITERATION_STATUS_VALUES = [
  'NotStarted',
  'InProgress',
  'Paused',
  'PendingRelease',
  'Deploying',
  'Published',
  'Released',
  'Closed',
] as const;
export type IterationStatus = (typeof ITERATION_STATUS_VALUES)[number];

export function mapLegacyIterationStatus(s: string | undefined): IterationStatus | undefined {
  if (!s) return undefined;
  if (ITERATION_STATUS_VALUES.includes(s as IterationStatus)) return s as IterationStatus;
  if (s === 'Pending') return 'NotStarted';
  if (s === 'In Progress') return 'InProgress';
  if (s === 'Cancelled') return 'Closed';
  if (s === 'Completed') return 'Published';
  return undefined;
}
