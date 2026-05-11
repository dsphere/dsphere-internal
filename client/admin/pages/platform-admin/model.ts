import type { TenantDetail, TenantListItem } from '../../types';

export const PAGE_SIZE = 20;

export function getNullableNumber(value: unknown): number | null {
  if (value == null || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

/** Whole days; null = no trial window. Rejects NaN, negatives, and empty/undefined. */
export function normalizePlanTrialPeriodDaysForMenuPolicy(raw: unknown): number | null {
  if (raw === '' || raw == null) return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return null;
    return Math.trunc(raw);
  }
  const t = String(raw).trim().replace(/\s/g, '').replace(/,/g, '.');
  if (t === '') return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.trunc(n);
}

export function normalizeTenantListItem(row: Record<string, unknown>): TenantListItem {
  const getString = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback);
  const getNullableString = (value: unknown): string | null => (typeof value === 'string' ? value : null);
  const getNumber = (value: unknown, fallback = 0): number => {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '') {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
    return fallback;
  };

  return {
    id: getString(row.id ?? row.tenantId),
    name: getString(row.name),
    slug: getString(row.slug),
    status: getString(row.status, 'active'),
    plan_name: getNullableString(row.plan_name ?? row.planName),
    sub_status: getNullableString(row.sub_status ?? row.subStatus),
    seat_count: getNullableNumber(row.seat_count ?? row.seatCount),
    member_count: getNumber(row.member_count ?? row.memberCount ?? row.members),
    created_at: getString(row.created_at ?? row.createdAt)
  };
}

export function normalizeTenantDetail(row: Record<string, unknown>): TenantDetail {
  const li = normalizeTenantListItem(row);
  const planIdRaw = row.plan_id ?? row.planId;
  const planId =
    planIdRaw != null && planIdRaw !== ''
      ? (() => {
          const n = Number(planIdRaw);
          return Number.isFinite(n) ? n : null;
        })()
      : null;
  const upm = getNullableNumber(row.unit_price_monthly ?? row.price_monthly);
  const upy = getNullableNumber(row.unit_price_yearly);
  return {
    id: li.id,
    name: li.name,
    slug: li.slug,
    status: li.status,
    plan_id: planId,
    plan_name: li.plan_name,
    unit_price_monthly: upm,
    unit_price_yearly: upy,
    sub_status: li.sub_status,
    billing_cycle: typeof row.billing_cycle === 'string' ? row.billing_cycle : null,
    trial_ends_at: typeof row.trial_ends_at === 'string' ? row.trial_ends_at : null,
    current_period_end: typeof row.current_period_end === 'string' ? row.current_period_end : null,
    seat_count: li.seat_count,
    member_count: li.member_count,
    created_at: li.created_at,
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : li.created_at
  };
}
