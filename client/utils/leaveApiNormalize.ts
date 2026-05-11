/**
 * Normalize leave API payloads — server uses camelCase (typeId, typeName) but
 * clients should tolerate alternate shapes or wrapped responses.
 */

export function normalizeLeaveTypesResponse(res: unknown): unknown[] {
  if (Array.isArray(res)) return res;
  if (res && typeof res === 'object' && Array.isArray((res as { data?: unknown[] }).data)) {
    return (res as { data: unknown[] }).data;
  }
  return [];
}

export function normalizeMyLeaveBalanceRow(row: Record<string, unknown>): {
  typeId: string;
  typeName: string;
  available: number;
  used: number;
  frozen: number;
  willExpireOn?: string | null;
} {
  if (!row || typeof row !== 'object') {
    return {
      typeId: '',
      typeName: '-',
      available: 0,
      used: 0,
      frozen: 0,
      willExpireOn: null
    };
  }
  const typeId = String(
    row.typeId ?? row.type_id ?? row.leave_type_id ?? row.leaveTypeId ?? ''
  ).trim();
  const lt = row.leave_type;
  const fromNested =
    lt && typeof lt === 'object' && lt !== null && 'name' in lt
      ? String((lt as { name?: string }).name || '')
      : '';
  const primary =
    (row.typeName ?? row.type_name ?? row.leaveTypeName ?? fromNested) || typeId || '-';
  const typeName = String(primary);
  return {
    typeId,
    typeName,
    available: Number(row.available ?? 0),
    used: Number(row.used ?? row.used_amount ?? 0),
    frozen: Number(row.frozen ?? row.frozen_amount ?? 0),
    willExpireOn: (row.willExpireOn ?? row.will_expire_on) as string | null | undefined
  };
}
