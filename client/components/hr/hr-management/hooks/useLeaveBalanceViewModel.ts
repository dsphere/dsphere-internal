import { useMemo, useState } from 'react';
import { SalesMember } from '../../../../types';
import { userMatchesLeaveTypeUsageScope } from '../../../../utils/leaveTypeScope';

export type TeamBalanceCell = {
  availableDays: number;
  usedDays: number;
  /** User is outside usage_rules scope — show em dash, ignore stale DB rows */
  notApplicable?: boolean;
};

export type TeamBalanceMatrixRow = {
  userId: string;
  employeeDisplayName: string;
  employeeAvatarUrl: string;
  /** Leave type name → metrics for the pivot year */
  byLeaveType: Record<string, TeamBalanceCell>;
};

type LeaveTypeRow = {
  name?: string;
  status?: string;
  sort_order?: number;
  usage_rules?: unknown;
};

export const useLeaveBalanceViewModel = (
  leaveBalances: any[],
  members: SalesMember[],
  /** `undefined` = types not loaded yet (show legacy columns from balances only) */
  leaveTypesFromApi?: LeaveTypeRow[] | null
) => {
  const [leaveBalanceEmployeeFilter, setLeaveBalanceEmployeeFilter] = useState('ALL');
  const [showLeaveBalanceEmployeeFilter, setShowLeaveBalanceEmployeeFilter] = useState(false);

  const teamBalancePivotYear = useMemo(() => new Date().getFullYear(), []);

  const leaveBalanceRows = useMemo(
    () =>
      leaveBalances.map((item) => {
        const member = members.find((m) => String(m.id) === String(item.userId || ''));
        const employeeDisplayName = item.userName || item.userEmail || member?.name || String(item.userId || '-');
        return {
          ...item,
          employeeDisplayName,
          employeeAvatarUrl: member?.avatarUrl || ''
        };
      }),
    [leaveBalances, members]
  );

  const activeLeaveTypes = useMemo((): LeaveTypeRow[] | null => {
    if (leaveTypesFromApi === undefined || leaveTypesFromApi === null) return null;
    return [...leaveTypesFromApi]
      .filter((t) => String((t as LeaveTypeRow).status || '').toUpperCase() === 'ACTIVE')
      .sort((a, b) => (Number((a as LeaveTypeRow).sort_order) || 0) - (Number((b as LeaveTypeRow).sort_order) || 0));
  }, [leaveTypesFromApi]);

  const { teamBalanceLeaveTypeColumns, teamBalanceMatrixRows } = useMemo(() => {
    const year = teamBalancePivotYear;
    const rowsForYear = leaveBalanceRows.filter((r) => Number(r.year) === year);
    const sorted = [...rowsForYear].sort((a, b) => {
      const ta = String(a.updatedAt || a.createdAt || '').localeCompare(String(b.updatedAt || b.createdAt || ''));
      return -ta;
    });

    const balanceByUserAndTypeName = new Map<string, { availableDays: number; usedDays: number }>();
    for (const row of sorted) {
      const lt = String(row.leaveType || '').trim();
      const uid = String(row.userId ?? row.teamMemberId ?? '').trim();
      if (!lt || !uid) continue;
      const k = `${uid}|${lt}`;
      if (!balanceByUserAndTypeName.has(k)) {
        balanceByUserAndTypeName.set(k, {
          availableDays: Number(row.availableDays ?? 0),
          usedDays: Number(row.usedDays ?? 0)
        });
      }
    }

    if (activeLeaveTypes === null) {
      const typeSet = new Set<string>();
      const byUser = new Map<string, TeamBalanceMatrixRow>();

      for (const row of sorted) {
        const lt = String(row.leaveType || '').trim();
        if (!lt) continue;
        typeSet.add(lt);
        const uid = String(row.userId ?? row.teamMemberId ?? '').trim();
        if (!uid) continue;

        if (!byUser.has(uid)) {
          const base = leaveBalanceRows.find((r) => String(r.userId ?? r.teamMemberId) === uid) || row;
          byUser.set(uid, {
            userId: uid,
            employeeDisplayName: String(base.employeeDisplayName || row.employeeDisplayName || '-'),
            employeeAvatarUrl: String(base.employeeAvatarUrl || row.employeeAvatarUrl || ''),
            byLeaveType: {}
          });
        }
        const entry = byUser.get(uid)!;
        if (!entry.byLeaveType[lt]) {
          entry.byLeaveType[lt] = {
            availableDays: Number(row.availableDays ?? 0),
            usedDays: Number(row.usedDays ?? 0)
          };
        }
      }

      const columns = Array.from(typeSet).sort((a, b) => a.localeCompare(b));
      const matrixRows = Array.from(byUser.values()).sort((a, b) =>
        a.employeeDisplayName.localeCompare(b.employeeDisplayName, undefined, { sensitivity: 'base' })
      );

      return { teamBalanceLeaveTypeColumns: columns, teamBalanceMatrixRows: matrixRows };
    }

    if (activeLeaveTypes.length === 0) {
      return { teamBalanceLeaveTypeColumns: [], teamBalanceMatrixRows: [] };
    }

    const columns = activeLeaveTypes
      .map((t) => String((t as LeaveTypeRow).name || '').trim())
      .filter((n) => n.length > 0);

    const userIdSet = new Set<string>();
    members.forEach((m) => userIdSet.add(String(m.id)));
    sorted.forEach((r) => {
      const uid = String(r.userId ?? r.teamMemberId ?? '').trim();
      if (uid) userIdSet.add(uid);
    });

    const matrixRows: TeamBalanceMatrixRow[] = [];

    for (const uid of userIdSet) {
      const member = members.find((m) => String(m.id) === uid);
      const base = leaveBalanceRows.find((r) => String(r.userId ?? r.teamMemberId) === uid) || sorted[0];
      const teamId = member?.teamId != null ? Number(member.teamId) : null;
      const displayName =
        member?.name || base?.employeeDisplayName || base?.userName || base?.userEmail || uid;
      const avatarUrl = member?.avatarUrl || base?.employeeAvatarUrl || '';

      const byLeaveType: Record<string, TeamBalanceCell> = {};
      const numericUserId = Number(uid);

      for (const lt of activeLeaveTypes) {
        const name = String((lt as LeaveTypeRow).name || '').trim();
        if (!name) continue;
        const inScope =
          Number.isFinite(numericUserId) && numericUserId > 0
            ? userMatchesLeaveTypeUsageScope(numericUserId, teamId, (lt as LeaveTypeRow).usage_rules)
            : true;

        if (!inScope) {
          byLeaveType[name] = { availableDays: 0, usedDays: 0, notApplicable: true };
          continue;
        }

        const fromBal = balanceByUserAndTypeName.get(`${uid}|${name}`);
        if (fromBal) {
          byLeaveType[name] = {
            availableDays: fromBal.availableDays,
            usedDays: fromBal.usedDays
          };
        } else {
          byLeaveType[name] = { availableDays: 0, usedDays: 0 };
        }
      }

      matrixRows.push({
        userId: uid,
        employeeDisplayName: String(displayName),
        employeeAvatarUrl: String(avatarUrl || ''),
        byLeaveType
      });
    }

    matrixRows.sort((a, b) =>
      a.employeeDisplayName.localeCompare(b.employeeDisplayName, undefined, { sensitivity: 'base' })
    );

    return { teamBalanceLeaveTypeColumns: columns, teamBalanceMatrixRows: matrixRows };
  }, [leaveBalanceRows, teamBalancePivotYear, members, activeLeaveTypes]);

  const leaveBalanceEmployeeOptions = useMemo(
    () =>
      Array.from(new Set(teamBalanceMatrixRows.map((row) => String(row.employeeDisplayName || '-')))).sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: 'base' })
      ),
    [teamBalanceMatrixRows]
  );

  const filteredTeamBalanceMatrixRows = useMemo(() => {
    if (leaveBalanceEmployeeFilter === 'ALL') return teamBalanceMatrixRows;
    return teamBalanceMatrixRows.filter((row) => String(row.employeeDisplayName || '-') === leaveBalanceEmployeeFilter);
  }, [teamBalanceMatrixRows, leaveBalanceEmployeeFilter]);

  return {
    teamBalancePivotYear,
    teamBalanceLeaveTypeColumns,
    teamBalanceMatrixRows,
    filteredTeamBalanceMatrixRows,
    leaveBalanceEmployeeFilter,
    setLeaveBalanceEmployeeFilter,
    leaveBalanceEmployeeOptions,
    showLeaveBalanceEmployeeFilter,
    setShowLeaveBalanceEmployeeFilter
  };
};
