import React from 'react';
import { CheckCircle2, Filter } from 'lucide-react';
import { getPrivateAvatarProxyUrl } from '../../../utils/avatar';
import type { TeamBalanceMatrixRow } from './hooks/useLeaveBalanceViewModel';

interface SickLeaveSectionProps {
  tt: (key: string, fallback: string) => string;
  teamBalancePivotYear: number;
  teamBalanceLeaveTypeColumns: string[];
  filteredTeamBalanceMatrixRows: TeamBalanceMatrixRow[];
  showLeaveBalanceEmployeeFilter: boolean;
  setShowLeaveBalanceEmployeeFilter: (value: boolean) => void;
  leaveBalanceEmployeeFilter: string;
  setLeaveBalanceEmployeeFilter: (value: string) => void;
  leaveBalanceEmployeeOptions: string[];
  headerActions?: React.ReactNode;
}

const SickLeaveSection: React.FC<SickLeaveSectionProps> = ({
  tt,
  teamBalancePivotYear,
  teamBalanceLeaveTypeColumns,
  filteredTeamBalanceMatrixRows,
  showLeaveBalanceEmployeeFilter,
  setShowLeaveBalanceEmployeeFilter,
  leaveBalanceEmployeeFilter,
  setLeaveBalanceEmployeeFilter,
  leaveBalanceEmployeeOptions,
  headerActions
}) => {
  void teamBalancePivotYear;
  const formatLeaveTypeLabel = (value: unknown) => {
    const raw = String(value || '').trim();
    if (!raw) return '-';
    const key = raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '');
    return tt(`hr.leaveType.${key}`, raw);
  };

  const fmt = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : '-');

  return (
    <div>
      {headerActions ? (
        <div className="border-b border-gray-100 bg-white px-6 py-3 flex flex-wrap items-center justify-end gap-2">
          <div className="shrink-0">{headerActions}</div>
        </div>
      ) : null}

      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse min-w-[640px]">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
              <th className="px-6 py-4 font-medium whitespace-nowrap sticky left-0 z-20 bg-gray-50 shadow-[1px_0_0_0_rgb(229,231,235)] relative overflow-visible">
                <div className="flex items-center gap-1">
                  <span>{tt('table.employee', 'Employee')}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowLeaveBalanceEmployeeFilter(!showLeaveBalanceEmployeeFilter);
                    }}
                    className={`filter-button p-1 rounded hover:bg-gray-200 transition-colors ${leaveBalanceEmployeeFilter !== 'ALL' ? 'text-blue-600' : ''}`}
                    title={tt('common.filter', 'Filter')}
                  >
                    <Filter size={12} />
                  </button>
                </div>
                {showLeaveBalanceEmployeeFilter && (
                  <div className="filter-dropdown absolute top-full left-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-[100] min-w-[200px] max-h-[260px] overflow-y-auto">
                    <div className="py-0.5 flex flex-col">
                      <button
                        type="button"
                        onClick={() => setLeaveBalanceEmployeeFilter('ALL')}
                        className={`w-full text-left px-3 py-1.5 text-xs hover:bg-gray-100 ${leaveBalanceEmployeeFilter === 'ALL' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}
                      >
                        {tt('common.all', 'All')}
                      </button>
                      {leaveBalanceEmployeeOptions.map((name) => {
                        const selected = leaveBalanceEmployeeFilter === name;
                        return (
                          <button
                            key={name}
                            type="button"
                            onClick={() => setLeaveBalanceEmployeeFilter(name)}
                            className={`w-full text-left px-3 py-1.5 text-xs hover:bg-gray-100 flex items-center justify-between ${selected ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}
                          >
                            <span className="truncate">{name}</span>
                            {selected && <CheckCircle2 size={12} />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </th>
              {teamBalanceLeaveTypeColumns.map((lt) => (
                <th key={lt} className="px-6 py-4 font-medium text-gray-700 min-w-[7.5rem] max-w-[10rem] align-bottom">
                  <div className="leading-snug line-clamp-2" title={formatLeaveTypeLabel(lt)}>
                    {formatLeaveTypeLabel(lt)}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {filteredTeamBalanceMatrixRows.length > 0 ? (
              filteredTeamBalanceMatrixRows.map((item) => (
                <tr key={item.userId} className="group h-[76px] hover:bg-indigo-50/30 transition-colors">
                  <td className="px-6 py-4 text-sm text-gray-700 sticky left-0 z-10 bg-white group-hover:bg-indigo-50/30 shadow-[1px_0_0_0_rgb(229,231,235)]">
                    <div className="flex items-center gap-1.5">
                      {(() => {
                        const empUrl = getPrivateAvatarProxyUrl(item.employeeAvatarUrl);
                        const empName = item.employeeDisplayName || '?';
                        const empInitials = empName.slice(0, 2).toUpperCase();
                        return empUrl && empUrl.length > 10 ? (
                          <img src={empUrl} alt={item.employeeDisplayName} className="w-5 h-5 rounded-full object-cover border border-gray-100 shrink-0" />
                        ) : (
                          <div className="w-5 h-5 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center text-[10px] font-bold shrink-0">
                            {empInitials}
                          </div>
                        );
                      })()}
                      <span className="leading-snug font-medium text-gray-800">{item.employeeDisplayName}</span>
                    </div>
                  </td>
                  {teamBalanceLeaveTypeColumns.map((lt) => {
                    const cell = item.byLeaveType[lt];
                    return (
                      <td key={lt} className="px-6 py-4 text-sm text-gray-700 align-top">
                        {cell?.notApplicable ? (
                          <span className="text-gray-400">—</span>
                        ) : cell ? (
                          <div className="leading-tight space-y-0.5">
                            <div className="tabular-nums whitespace-nowrap">
                              <span className="text-gray-500">{tt('hr.teamBalance.remainingShort', 'Avail.')}</span>{' '}
                              {fmt(cell.availableDays)}
                            </div>
                            <div className="tabular-nums whitespace-nowrap">
                              <span className="text-gray-500">{tt('hr.teamBalance.usedShort', 'Used')}</span>{' '}
                              {fmt(cell.usedDays)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))
            ) : (
              <tr>
                <td
                  colSpan={Math.max(1, teamBalanceLeaveTypeColumns.length + 1)}
                  className="px-3 py-6 text-center text-xs text-gray-500"
                >
                  {tt('hr.teamBalance.emptyForYear', 'No leave balance rows for this year yet.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default SickLeaveSection;
