/**
 * Maps leave_entitlements (leave module) rows into the pivot shape expected by
 * useLeaveBalanceViewModel / SickLeaveSection.
 * One row per (user, leave type name, calendar year): if the DB has duplicate windows for the same year,
 * keep the newest row by updated_at (do not sum totals — summing was incorrect for duplicate cycles).
 */

export type TeamPivotBalanceRow = {
  id?: string;
  teamMemberId: string;
  userId: number;
  userName?: string;
  userEmail?: string;
  leaveType: string;
  year: number;
  allocatedDays: number;
  availableDays: number;
  usedDays: number;
  pendingDays: number;
  createdAt?: string;
  updatedAt?: string;
};

const pivotKey = (userId: string | number, leaveType: string, year: number) =>
  `${String(userId)}|${String(leaveType).trim()}|${year}`;

export function aggregateEntitlementsToTeamPivotRows(items: unknown[]): TeamPivotBalanceRow[] {
  const agg = new Map<string, TeamPivotBalanceRow>();

  const sorted = [...items].sort((a, b) => {
    const ta = new Date(
      (a as Record<string, unknown>).updated_at ?? (a as Record<string, unknown>).updatedAt ?? 0
    ).getTime();
    const tb = new Date(
      (b as Record<string, unknown>).updated_at ?? (b as Record<string, unknown>).updatedAt ?? 0
    ).getTime();
    return tb - ta;
  });

  for (const raw of sorted) {
    const row = raw as Record<string, any>;
    const userId = Number(row.user_id ?? row.userId ?? 0);
    if (!userId) continue;

    const vf = row.valid_from ?? row.validFrom;
    if (!vf) continue;
    const year = new Date(vf).getFullYear();
    if (!Number.isFinite(year)) continue;

    const ltObj = row.leave_type ?? row.leaveType;
    const leaveType = String(
      (typeof ltObj === 'object' && ltObj ? ltObj.name : null) ?? row.leave_type_id ?? row.leaveTypeId ?? ''
    ).trim();
    if (!leaveType) continue;

    const total = Number(row.total_amount ?? row.totalAmount ?? 0);
    const used = Number(row.used_amount ?? row.usedAmount ?? 0);
    const frozen = Number(row.frozen_amount ?? row.frozenAmount ?? 0);
    const available = Number(
      row.available_amount ?? row.availableAmount ?? Math.max(0, total - used - frozen)
    );

    const u = row.user ?? {};
    const userName = u.name ?? row.userName;
    const userEmail = u.email ?? row.userEmail;

    const k = pivotKey(userId, leaveType, year);
    if (agg.has(k)) continue;
    agg.set(k, {
      teamMemberId: String(userId),
      userId,
      userName,
      userEmail,
      leaveType,
      year,
      allocatedDays: total,
      availableDays: available,
      usedDays: used,
      pendingDays: 0,
      createdAt: row.created_at ?? row.createdAt,
      updatedAt: row.updated_at ?? row.updatedAt
    });
  }

  return Array.from(agg.values());
}
