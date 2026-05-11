/** Server returns 403 with `{ code: 'MEMBER_LIMIT', current, max }` when seat cap is reached. */

export function getMemberSeatLimitFromApiError(e: unknown): { current: number; max: number } | null {
  const err = e as {
    status?: number;
    data?: { code?: string; current?: unknown; max?: unknown };
    response?: { data?: { code?: string; current?: unknown; max?: unknown } };
  };
  if (err?.status !== 403) return null;
  const data = err?.data ?? err?.response?.data;
  if (!data || data.code !== 'MEMBER_LIMIT') return null;
  const current = Number(data.current);
  const max = Number(data.max);
  if (!Number.isFinite(current) || !Number.isFinite(max)) return null;
  return { current, max };
}
