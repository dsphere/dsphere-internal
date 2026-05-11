export const isMaskedValue = (value: any) => String(value ?? '').includes('*');

export const toSafeNumber = (value: any) => {
  const numeric = Number(value ?? 0);
  return Number.isFinite(numeric) ? numeric : 0;
};

export const pickFirstValue = (item: any, keys: string[]) => {
  for (const key of keys) {
    const value = item?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') return value;
  }
  return undefined;
};

export const formatMoneyCell = (value: any) => {
  if (isMaskedValue(value)) return '***';
  const numeric = toSafeNumber(value);
  return numeric.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export const resolveNumericOrMasked = (item: any, keys: string[], fallback = 0) => {
  const raw = pickFirstValue(item, keys);
  if (isMaskedValue(raw)) return '***';
  if (raw === undefined) return fallback;
  return toSafeNumber(raw);
};

export const calcDiffOrMasked = (left: any, right: any) => {
  if (isMaskedValue(left) || isMaskedValue(right)) return '***';
  return toSafeNumber(left) - toSafeNumber(right);
};

export const formatDateCell = (value: any) => {
  const raw = String(value || '').trim();
  if (!raw || raw === '-') return '-';
  const datePart = raw.includes('T') ? raw.split('T')[0] : raw;
  const match = datePart.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : datePart;
};

export const formatYearMonthCell = (value: any) => {
  const raw = String(value || '').trim();
  if (!raw || raw === '-') return '-';
  const datePart = raw.includes('T') ? raw.split('T')[0] : raw;
  const match = datePart.match(/^(\d{4})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}` : datePart.slice(0, 7);
};
