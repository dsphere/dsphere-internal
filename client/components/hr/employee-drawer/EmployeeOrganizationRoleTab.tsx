import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle, ChevronDown, Search, X, Shield, MapPin, Building2, CalendarDays, Users } from 'lucide-react';
import { SalesMember, Team, SystemRole } from '../../../types';
import DatePicker from '../../uicontrols/DatePicker';
import { formatDateForDisplay } from '../../../utils/dateDisplay';
import { EmployeeFormState } from './types';
import { LOGGED_IN_USER_ROLE_NAME } from '../../../constants/permissions';
import { formatRoleDisplayLabel, stripRoleDisplayTechnicalSuffix } from '../../../utils/formatRoleDisplayLabel';

interface EmployeeOrganizationRoleTabProps {
  tt: (key: string, fallback: string) => string;
  employeeForm: EmployeeFormState;
  setEmployeeForm: React.Dispatch<React.SetStateAction<EmployeeFormState>>;
  members: SalesMember[];
  teams: Team[];
  roles: SystemRole[];
  readOnly?: boolean;
}

const EmployeeOrganizationRoleTab: React.FC<EmployeeOrganizationRoleTabProps> = ({
  tt,
  employeeForm,
  setEmployeeForm,
  members,
  teams,
  roles,
  readOnly = false
}) => {
  const displayValue = (value: any) => {
    const text = String(value ?? '').trim();
    return text || '-';
  };

  const managerLabel = members.find((member) => String(member.id) === String(employeeForm.managerId))?.name
    || employeeForm.managerId;
  const teamLabel = teams.find((team) => String(team.id) === String(employeeForm.teamId))?.name
    || employeeForm.teamId;
  const roleOptions = roles.length > 0
    ? roles.map((role) => ({ value: String(role.name), label: formatRoleDisplayLabel(role) }))
    : [{ value: LOGGED_IN_USER_ROLE_NAME, label: tt('hr.role.loggedInUser', 'Logged-In User') }];
  const selectedRoles = Array.isArray(employeeForm.roles) && employeeForm.roles.length > 0
    ? employeeForm.roles
    : (employeeForm.role ? [employeeForm.role] : [LOGGED_IN_USER_ROLE_NAME]);
  const [isRoleDropdownOpen, setIsRoleDropdownOpen] = useState(false);
  const [roleSearchQuery, setRoleSearchQuery] = useState('');
  const roleDropdownRef = useRef<HTMLDivElement>(null);
  const roleSearchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (roleDropdownRef.current && !roleDropdownRef.current.contains(event.target as Node)) {
        setIsRoleDropdownOpen(false);
      }
    };
    if (isRoleDropdownOpen) {
      document.addEventListener('mousedown', onClickOutside);
      setTimeout(() => roleSearchInputRef.current?.focus(), 100);
    } else {
      setRoleSearchQuery('');
    }
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, [isRoleDropdownOpen]);
  const filteredRoleOptions = useMemo(() => {
    const keyword = roleSearchQuery.trim().toLowerCase();
    if (!keyword) return roleOptions;
    return roleOptions.filter(
      (option) =>
        option.label.toLowerCase().includes(keyword) || option.value.toLowerCase().includes(keyword),
    );
  }, [roleOptions, roleSearchQuery]);
  const labelForRoleName = (roleName: string) => {
    const stripped = stripRoleDisplayTechnicalSuffix(roleName);
    const match = roles.find((r) => r.name === roleName || r.name === stripped);
    return match ? formatRoleDisplayLabel(match) : stripped || roleName;
  };
  const toggleRole = (roleName: string) => {
    const exists = selectedRoles.includes(roleName);
    const nextRoles = exists
      ? selectedRoles.filter((item) => item !== roleName)
      : [...selectedRoles, roleName];
    setEmployeeForm((prev) => ({
      ...prev,
      roles: nextRoles,
      role: nextRoles[0] || ''
    }));
  };
  const removeRole = (roleName: string, event: React.MouseEvent) => {
    event.stopPropagation();
    const nextRoles = selectedRoles.filter((item) => item !== roleName);
    setEmployeeForm((prev) => ({
      ...prev,
      roles: nextRoles,
      role: nextRoles[0] || ''
    }));
  };

  const ReadOnlyField: React.FC<{ label: string; value: any; isDate?: boolean }> = ({ label, value, isDate = false }) => (
    <div className="space-y-1.5">
      <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{label}</div>
      <div className="text-sm text-gray-900 leading-6">{isDate ? formatDateForDisplay(value) : displayValue(value)}</div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* System Role Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <Shield size={16} /> {tt('hr.field.systemRole', 'System Role')}
        </h3>
        <div className="space-y-2 relative" ref={roleDropdownRef}>
          <div
            role="button"
            tabIndex={0}
            onClick={() => setIsRoleDropdownOpen((prev) => !prev)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                setIsRoleDropdownOpen((prev) => !prev);
              }
            }}
            className="w-full min-h-[42px] px-3 py-2 border border-gray-300 rounded-lg bg-white text-left flex items-center justify-between transition-colors hover:border-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 cursor-pointer"
          >
            <div className="flex-1 min-w-0">
              {selectedRoles.length === 0 ? (
                <span className="text-gray-400 text-sm">{tt('hr.placeholder.selectSystemRole', 'Select system role')}</span>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {selectedRoles.map((roleName) => (
                    <span
                      key={roleName}
                      className="inline-flex items-center gap-1.5 px-2 py-1 bg-blue-100 text-blue-700 rounded-md text-sm font-medium"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <span className="truncate">{labelForRoleName(roleName)}</span>
                      <button
                        type="button"
                        onClick={(event) => removeRole(roleName, event)}
                        className="ml-0.5 hover:bg-blue-200 rounded-full p-0.5 transition-colors flex-shrink-0"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
            <ChevronDown size={18} className={`text-gray-400 transition-transform ml-2 flex-shrink-0 ${isRoleDropdownOpen ? 'rotate-180' : ''}`} />
          </div>
          {isRoleDropdownOpen && (
            <div className="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-[320px] overflow-hidden animate-in fade-in slide-in-from-top-2">
              <div className="sticky top-0 bg-white border-b border-gray-200 p-2">
                <div className="relative">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    ref={roleSearchInputRef}
                    type="text"
                    value={roleSearchQuery}
                    onChange={(e) => setRoleSearchQuery(e.target.value)}
                    placeholder={tt('common.search', 'Search')}
                    className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    onClick={(e) => e.stopPropagation()}
                  />
                </div>
              </div>
              <div className="max-h-[260px] overflow-y-auto">
                {filteredRoleOptions.length === 0 ? (
                  <p className="text-sm text-gray-400 py-3 px-3 text-center">{tt('common.noResults', 'No results')}</p>
                ) : (
                  <div className="py-1">
                    {filteredRoleOptions.map((roleOption) => {
                      const isSelected = selectedRoles.includes(roleOption.value);
                      return (
                        <label
                          key={roleOption.value}
                          className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors ${isSelected ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-50 text-gray-700'}`}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleRole(roleOption.value)}
                            className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-2 focus:ring-blue-500 flex-shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium truncate">{roleOption.label}</div>
                          </div>
                          {isSelected && <CheckCircle size={16} className="text-blue-600 flex-shrink-0" />}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
          <p className="text-xs text-gray-500">
            {selectedRoles.length === 0
              ? tt('common.member.clickToSelect', 'Click to select')
              : `${selectedRoles.length} ${selectedRoles.length > 1 ? tt('common.member.membersSelected', 'selected') : tt('common.member.memberSelected', 'selected')}`}
          </p>
        </div>
      </div>

      {/* Employment Status & Work Location Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <MapPin size={16} /> Status & Location
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.employmentStatus', 'Employment Status')} value={employeeForm.employmentStatus} />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.employmentStatus', 'Employment Status')}</label>
                <select
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm bg-white"
                  value={employeeForm.employmentStatus}
                  onChange={(e) => setEmployeeForm((prev) => ({ ...prev, employmentStatus: e.target.value }))}
                >
                  <option value="ACTIVE">{tt('hr.status.active', 'Active')}</option>
                  <option value="ONBOARDING">{tt('hr.status.onboarding', 'Onboarding')}</option>
                  <option value="PROBATION">{tt('hr.status.probation', 'Probation')}</option>
                  <option value="INACTIVE">{tt('hr.status.inactive', 'Inactive')}</option>
                </select>
              </>
            )}
          </div>
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.workLocation', 'Work Location')} value={employeeForm.workLocation} />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.workLocation', 'Work Location')}</label>
                <input
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                  value={employeeForm.workLocation}
                  onChange={(e) => setEmployeeForm((prev) => ({ ...prev, workLocation: e.target.value }))}
                />
              </>
            )}
          </div>
        </div>
      </div>

      {/* Social Security Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <Shield size={16} /> Social Security
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.socialSecurityPaymentLocation', 'Payment Location')} value={employeeForm.socialSecurityPaymentLocation} />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.socialSecurityPaymentLocation', 'Payment Location')}</label>
                <input
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                  value={employeeForm.socialSecurityPaymentLocation}
                  onChange={(e) => setEmployeeForm((prev) => ({ ...prev, socialSecurityPaymentLocation: e.target.value }))}
                />
              </>
            )}
          </div>
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.socialSecurityContributionBase', 'Contribution Base')} value={employeeForm.socialSecurityContributionBase} />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.socialSecurityContributionBase', 'Contribution Base')}</label>
                <input
                  type="number"
                  step="0.01"
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                  value={employeeForm.socialSecurityContributionBase}
                  onChange={(e) => setEmployeeForm((prev) => ({ ...prev, socialSecurityContributionBase: e.target.value }))}
                />
              </>
            )}
          </div>
        </div>
      </div>

      {/* Work Dates Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <CalendarDays size={16} /> Work Dates
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.joinDate', 'Join Date')} value={employeeForm.joinDate} isDate />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.joinDate', 'Join Date')}</label>
                <div className="mt-1">
                  <DatePicker
                    value={employeeForm.joinDate}
                    onChange={(value) => setEmployeeForm((prev) => ({ ...prev, joinDate: value }))}
                    placeholder={tt('hr.field.joinDate', 'Join Date')}
                  />
                </div>
              </>
            )}
          </div>
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.probationEndDate', 'Probation End Date')} value={employeeForm.probationEndDate} isDate />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.probationEndDate', 'Probation End Date')}</label>
                <div className="mt-1">
                  <DatePicker
                    value={employeeForm.probationEndDate}
                    onChange={(value) => setEmployeeForm((prev) => ({ ...prev, probationEndDate: value }))}
                    placeholder={tt('hr.field.probationEndDate', 'Probation End Date')}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Manager & Organization Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <Building2 size={16} /> Manager & Organization
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.manager', 'Manager')} value={managerLabel} />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.manager', 'Manager')}</label>
                <select
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm bg-white"
                  value={employeeForm.managerId}
                  onChange={(e) => setEmployeeForm((prev) => ({ ...prev, managerId: e.target.value }))}
                >
                  <option value="">{tt('common.none', 'None')}</option>
                  {members.map((member) => (
                    <option key={String(member.id)} value={String(member.id)}>
                      {member.name || member.email || member.id}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.organization', 'Org')} value={teamLabel} />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.organization', 'Org')}</label>
                <select
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm bg-white"
                  value={employeeForm.teamId}
                  onChange={(e) => {
                    const nextTeamId = e.target.value;
                    const selectedTeam = teams.find((team) => String(team.id) === nextTeamId);
                    setEmployeeForm((prev) => ({
                      ...prev,
                      teamId: nextTeamId,
                      managerId: selectedTeam?.managerId ? String(selectedTeam.managerId) : prev.managerId
                    }));
                  }}
                >
                  <option value="">{tt('common.none', 'None')}</option>
                  {teams.map((team) => (
                    <option key={String(team.id)} value={String(team.id)}>
                      {team.name}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default EmployeeOrganizationRoleTab;
