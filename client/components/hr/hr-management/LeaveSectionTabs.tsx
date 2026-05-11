import React from 'react';
import { GitBranch, LayoutList, Table2, Users } from 'lucide-react';
import type { HrLeaveSection } from './hrUrlParams';

interface LeaveSectionTabsProps {
  tt: (key: string, fallback: string) => string;
  active: HrLeaveSection;
  onChange: (tab: HrLeaveSection) => void;
}

const LeaveSectionTabs: React.FC<LeaveSectionTabsProps> = ({ tt, active, onChange }) => {
  const btn = (id: HrLeaveSection, label: string, icon: React.ReactNode) => (
    <button
      type="button"
      onClick={() => onChange(id)}
      className={`flex items-center gap-2 py-3 px-1 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${
        active === id
          ? 'border-emerald-600 text-emerald-700'
          : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
      }`}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div className="border-b border-gray-200 bg-white px-5">
      <div className="flex flex-wrap gap-6">
        {btn('types', tt('hr.leave.subtab.types', 'Leave Types'), <LayoutList size={16} />)}
        {btn('balances', tt('hr.leave.subtab.balances', 'Leave Balances'), <Table2 size={16} />)}
        {btn('overview', tt('hr.leave.subtab.teamOverview', 'Team Balances'), <Users size={16} />)}
        {btn('flow', tt('hr.leave.subtab.flow', 'Approval Flow'), <GitBranch size={16} />)}
      </div>
    </div>
  );
};

export default LeaveSectionTabs;
