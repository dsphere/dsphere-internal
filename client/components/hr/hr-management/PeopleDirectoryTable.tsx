import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, FolderOpen, Loader2, Plus, Upload } from 'lucide-react';
import { SalesMember, Team } from '../../../types';
import { getPrivateAvatarProxyUrl } from '../../../utils/avatar';
import StandardCardList from '../../uicontrols/StandardCardList';
import CardListActionButton from '../../uicontrols/CardListActionButton';
import EmployeeImportModal from './EmployeeImportModal';
import { formatMemberStorageDirectoryCell } from '../../../utils/formatMemberStorageDirectory';

/**
 * System role cell: show name only (strip trailing id suffixes).
 * Handles "Admin (3)", "Editor #2", and hex/uuid-style ids e.g. "Admin (e108219e)".
 */
const systemRoleLabelForCell = (raw: string) => {
  let s = String(raw || '').trim();
  if (!s) return s;
  for (let i = 0; i < 6; i += 1) {
    const next = s
      .replace(/\s*#[0-9a-fA-F-]{4,}\s*$/gi, '')
      .replace(/\s*#\d+\s*$/g, '')
      .replace(/\s*\([0-9a-fA-F-]{4,}\)\s*$/i, '')
      .replace(/\s*\(\d+\)\s*$/g, '')
      .trim();
    if (next === s) break;
    s = next;
  }
  return s;
};

interface PeopleDirectoryTableProps {
  tt: (key: string, fallback: string) => string;
  peopleDirectoryRows: any[];
  memberStorageStats: {
    byUserId: Record<string, string>;
    perUserQuotaBytes: string | null;
    seatCount: number;
    unlimited: boolean;
  } | null;
  memberStorageLoading: boolean;
  members: SalesMember[];
  teams: Team[];
  selectedTeamId: string | null;
  onSelectTeam: (teamId: string | null) => void;
  isHrmAdmin: boolean;
  canImportEmployees: boolean;
  canExportEmployees: boolean;
  peopleSearchTerm: string;
  onPeopleSearchChange: (value: string) => void;
  onOpenEmployeeCreate: () => void;
  formatDateCell: (value: any) => string;
  openEmployeeDrawerForEdit: (row: any) => void;
  onExportEmployees?: () => void;
  onImportEmployeesSuccess?: () => void;
}

const PeopleDirectoryTable: React.FC<PeopleDirectoryTableProps> = ({
  tt,
  peopleDirectoryRows,
  memberStorageStats,
  memberStorageLoading,
  members,
  teams,
  selectedTeamId,
  onSelectTeam,
  isHrmAdmin,
  canImportEmployees,
  canExportEmployees,
  peopleSearchTerm,
  onPeopleSearchChange,
  onOpenEmployeeCreate,
  formatDateCell,
  openEmployeeDrawerForEdit,
  onExportEmployees,
  onImportEmployeesSuccess
}) => {
  const [expandedTeams, setExpandedTeams] = useState<Record<string, boolean>>({});
  const [catalogCollapsed, setCatalogCollapsed] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const teamEmployeeCount = useMemo(() => {
    const countMap = new Map<string, number>();
    peopleDirectoryRows.forEach((row) => {
      const teamId = String(row.teamId || '').trim();
      if (!teamId) return;
      countMap.set(teamId, (countMap.get(teamId) || 0) + 1);
    });
    return countMap;
  }, [peopleDirectoryRows]);
  const childrenByParent = useMemo(() => {
    const map = new Map<string, Team[]>();
    teams.forEach((team) => {
      const parentId = String(team.parentId || '').trim() || '__ROOT__';
      if (!map.has(parentId)) map.set(parentId, []);
      map.get(parentId)!.push(team);
    });
    map.forEach((rows) => rows.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))));
    return map;
  }, [teams]);
  const toggleTeam = (teamId: string) => {
    setExpandedTeams((prev) => ({ ...prev, [teamId]: !prev[teamId] }));
  };
  const renderTeamNode = (team: Team, depth = 0): React.ReactNode => {
    const teamId = String(team.id);
    const children = childrenByParent.get(teamId) || [];
    const hasChildren = children.length > 0;
    const isExpanded = expandedTeams[teamId] ?? true;
    const isSelected = selectedTeamId === teamId;
    return (
      <div key={teamId}>
        <button
          type="button"
          onClick={() => onSelectTeam(teamId)}
          className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-sm ${isSelected ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-100'}`}
          style={{ paddingLeft: `${depth * 14 + 8}px` }}
        >
          {hasChildren ? (
            <span
              className="p-0.5 hover:bg-gray-200 rounded"
              onClick={(event) => {
                event.stopPropagation();
                toggleTeam(teamId);
              }}
            >
              <ChevronRight size={12} className={`${isExpanded ? 'rotate-90' : ''} transition-transform`} />
            </span>
          ) : (
            <span className="w-[14px]" />
          )}
          <FolderOpen size={14} className={isSelected ? 'text-blue-500' : 'text-gray-400'} />
          <span className="truncate flex-1 text-left">{team.name}</span>
          <span className="text-xs text-gray-400">{teamEmployeeCount.get(teamId) || 0}</span>
        </button>
        {hasChildren && isExpanded && (
          <div className="mt-0.5">
            {children.map((child) => renderTeamNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };
  const rootTeams = childrenByParent.get('__ROOT__') || [];
  const showPeopleHeaderActions = canImportEmployees || canExportEmployees || isHrmAdmin;
  const displayedRows = useMemo(() => {
    if (!selectedTeamId) return peopleDirectoryRows;
    return peopleDirectoryRows.filter((row) => String(row.teamId || '') === String(selectedTeamId));
  }, [peopleDirectoryRows, selectedTeamId]);
  const getRoleBadgeClass = (roleValue: string) => {
    const normalized = String(roleValue || '').toUpperCase();
    if (normalized.includes('ADMIN') || normalized.includes('HR')) {
      return 'bg-blue-100 text-blue-700';
    }
    if (normalized.includes('MANAGER') || normalized.includes('LEAD')) {
      return 'bg-purple-100 text-purple-700';
    }
    if (normalized.includes('ACCOUNTANT') || normalized.includes('FINANCE')) {
      return 'bg-cyan-100 text-cyan-700';
    }
    return 'bg-gray-100 text-gray-700';
  };
  const getEmploymentStatusBadgeClass = (statusValue: string) => {
    const normalized = String(statusValue || '').toUpperCase();
    if (normalized === 'ACTIVE' || normalized === 'ONBOARDING') {
      return 'bg-green-100 text-green-700';
    }
    if (normalized === 'PROBATION' || normalized === 'NOTICE_PERIOD') {
      return 'bg-amber-100 text-amber-700';
    }
    if (normalized === 'TERMINATED' || normalized === 'INACTIVE' || normalized === 'RESIGNED') {
      return 'bg-red-100 text-red-700';
    }
    return 'bg-gray-100 text-gray-700';
  };
  return (
    <StandardCardList
      title={tt('hr.tab.employeeDirectory', 'Employee Directory')}
      subtitle={tt('hr.page.subtitle', 'Backend ACL enforced with encrypted sensitive salary data.')}
      searchPlaceholder={tt('hr.people.searchEmployee', 'Search employee')}
      searchValue={peopleSearchTerm}
      onSearchChange={onPeopleSearchChange}
      onSearchClear={() => onPeopleSearchChange('')}
      headerActions={showPeopleHeaderActions ? (
        <div className="flex items-center gap-2">
          {canImportEmployees ? (
            <CardListActionButton
              onClick={() => setImportModalOpen(true)}
              icon={<Upload size={18} />}
              label={tt('hr.action.importEmployees', 'Import Employees')}
              variant="secondary"
            />
          ) : null}
          {canExportEmployees ? (
            <CardListActionButton
              onClick={onExportEmployees}
              icon={<Download size={18} />}
              label={tt('hr.action.exportEmployees', 'Export Employees')}
              variant="secondary"
            />
          ) : null}
          {isHrmAdmin ? (
            <CardListActionButton
              onClick={onOpenEmployeeCreate}
              icon={<Plus size={18} />}
              label={tt('hr.action.addEmployee', 'Add Employee')}
              variant="primary"
              className="bg-indigo-600 hover:bg-indigo-700"
            />
          ) : null}
        </div>
      ) : null}
    >
      <div className="flex min-h-[600px]">
        <aside className={`${catalogCollapsed ? 'w-14' : 'w-64'} border-r border-gray-200 bg-gray-50/60 p-2 transition-all duration-200`}>
          <div className="flex items-center justify-between px-1 py-1 mb-1">
            {!catalogCollapsed && (
              <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                {tt('hr.people.teamCatalog', 'Team Hierarchy')}
              </div>
            )}
            <button
              type="button"
              onClick={() => setCatalogCollapsed((prev) => !prev)}
              className="p-1 rounded hover:bg-gray-200 text-gray-500"
              title={catalogCollapsed ? tt('common.expand', 'Expand') : tt('common.collapse', 'Collapse')}
            >
              <ChevronLeft size={14} className={`transition-transform ${catalogCollapsed ? 'rotate-180' : ''}`} />
            </button>
          </div>
          {!catalogCollapsed && (
            <>
              <button
                type="button"
                onClick={() => onSelectTeam(null)}
                className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-sm mb-1 ${selectedTeamId === null ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-100'}`}
              >
                <FolderOpen size={14} className={selectedTeamId === null ? 'text-blue-500' : 'text-gray-400'} />
                <span className="flex-1 text-left">{tt('hr.people.allTeams', 'All Teams')}</span>
                <span className="text-xs text-gray-400">{peopleDirectoryRows.length}</span>
              </button>
              <div className="space-y-0.5 max-h-[540px] overflow-auto">
                {rootTeams.map((team) => renderTeamNode(team))}
                {rootTeams.length === 0 && (
                  <div className="px-2 py-3 text-xs text-gray-400">
                    {tt('hr.people.noTeams', 'No teams found')}
                  </div>
                )}
              </div>
            </>
          )}
        </aside>
        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider">
                <th className="px-4 py-3 font-medium">{tt('hr.field.fullName', 'Full Name')}</th>
                <th className="px-4 py-3 font-medium">{tt('hr.field.systemRole', 'System Role')}</th>
                <th className="px-4 py-3 font-medium">{tt('hr.field.manager', 'Manager')}</th>
                <th className="px-4 py-3 font-medium">{tt('hr.field.status', 'Status')}</th>
                <th className="px-4 py-3 font-medium">{tt('hr.field.joinDate', 'Join Date')}</th>
                <th className="px-4 py-3 font-medium">{tt('hr.field.probationEndDate', 'Probation End Date')}</th>
                <th className="px-4 py-3 font-medium whitespace-nowrap">{tt('hr.field.storage', 'Storage')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {displayedRows.map((employee) => (
                <tr
                  key={employee.id}
                  className={`hover:bg-gray-50/60 ${isHrmAdmin ? 'cursor-pointer' : ''}`}
                  onClick={isHrmAdmin ? () => openEmployeeDrawerForEdit(employee) : undefined}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {(() => {
                        const empUrl = getPrivateAvatarProxyUrl(employee.avatarUrl);
                        const empName = employee.name || '?';
                        const empInitials = empName.slice(0, 2).toUpperCase();
                        return empUrl && empUrl.length > 10 ? (
                          <img src={empUrl} alt={employee.name} className="w-9 h-9 rounded-full object-cover font-bold text-sm shrink-0" />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center font-bold text-sm shrink-0">
                            {empInitials}
                          </div>
                        );
                      })()}
                      <div>
                        <div className="font-semibold text-gray-800">{employee.name}</div>
                        <div className="text-xs text-gray-500">{tt('hr.field.team', 'Team')}: {employee.teamName}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-700">
                    {(() => {
                      const roleTokens = String(employee.roles || '')
                        .split(',')
                        .map((role) => role.trim())
                        .filter(Boolean);
                      if (roleTokens.length === 0) {
                        return <span className="text-gray-400">-</span>;
                      }
                      return (
                        <div className="flex flex-wrap gap-1">
                          {roleTokens.map((role) => {
                            const displayRole = systemRoleLabelForCell(role) || role;
                            return (
                              <span
                                key={`${employee.id}-role-${role}`}
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${getRoleBadgeClass(displayRole)}`}
                              >
                                {displayRole}
                              </span>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-700">
                    {(() => {
                      const managerId = String(employee.lineManagerUserId || employee.managerId || '').trim();
                      const manager = managerId ? members.find((m) => String(m.id) === managerId) : undefined;
                      const managerName = String(manager?.name || employee.managerName || '').trim() || '-';
                      const mgrUrl = getPrivateAvatarProxyUrl(manager?.avatarUrl);
                      const mgrInitials = managerName.slice(0, 2).toUpperCase();
                      return (
                        <div className="flex items-center gap-2">
                          {mgrUrl && mgrUrl.length > 10 ? (
                            <img src={mgrUrl} alt={managerName} className="w-6 h-6 rounded-full object-cover border border-gray-100" />
                          ) : (
                            <div className="w-6 h-6 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center text-xs font-bold">
                              {mgrInitials}
                            </div>
                          )}
                          <span>{managerName}</span>
                        </div>
                      );
                    })()}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-700">
                    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${getEmploymentStatusBadgeClass(employee.employmentStatus)}`}>
                      {employee.employmentStatus || '-'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-700">{formatDateCell(employee.joinDate)}</td>
                  <td className="px-4 py-3 text-sm text-gray-700">{formatDateCell(employee.probationEndDate)}</td>
                  <td className="px-4 py-3 text-sm text-gray-700 tabular-nums whitespace-nowrap">
                    {memberStorageLoading ? (
                      <span className="inline-flex items-center gap-1 text-gray-400">
                        <Loader2 size={14} className="animate-spin" />
                      </span>
                    ) : memberStorageStats ? (
                      formatMemberStorageDirectoryCell(
                        memberStorageStats.byUserId[String(employee.userId || employee.id || '').trim()] ?? '0',
                        memberStorageStats.perUserQuotaBytes,
                        memberStorageStats.unlimited
                      )
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {displayedRows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-gray-500">
                    {tt('hr.people.noMembers', 'No team members found.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <EmployeeImportModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImportSuccess={onImportEmployeesSuccess}
        tt={tt}
      />
    </StandardCardList>
  );
};

export default PeopleDirectoryTable;
