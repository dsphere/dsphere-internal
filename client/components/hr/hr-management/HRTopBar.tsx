import React from 'react';
import { Briefcase, CalendarClock, ShieldCheck, Users } from 'lucide-react';
import type { HrMainTab } from './hrUrlParams';
import type { HrTabId } from '../../../constants/permissions';

interface HRTopBarProps {
  tt: (key: string, fallback: string) => string;
  activeTab: HrMainTab;
  onTabChange: (tab: HrMainTab) => void;
  /** When length ≤ 1, the tab strip is not rendered. */
  allowedHrTabs: HrTabId[];
}

const HR_MAIN_TAB_ORDER: HrTabId[] = ['people', 'leave', 'salary', 'assets'];

const HRTopBar: React.FC<HRTopBarProps> = ({
  tt,
  activeTab,
  onTabChange,
  allowedHrTabs
}) => {
  const allowedSet = new Set(allowedHrTabs);
  return (
    <>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <img src="/res/favicon.png" alt="HRM" className="w-7 h-7 object-contain rounded" />
            {tt('hr.page.title', 'Human Resource Management')}
          </h1>
          <p className="text-sm text-gray-500 mt-1">{tt('hr.page.subtitle', 'Backend ACL enforced with encrypted sensitive salary data.')}</p>
        </div>
        {allowedHrTabs.length > 1 ? (
          <div className="flex bg-white p-1 rounded-xl border border-gray-200 shadow-sm overflow-x-auto">
            {HR_MAIN_TAB_ORDER.filter((id) => allowedSet.has(id)).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => onTabChange(id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${activeTab === id
                  ? id === 'people'
                    ? 'bg-purple-600 text-white shadow-md'
                    : id === 'leave'
                      ? 'bg-green-600 text-white shadow-md'
                      : id === 'salary'
                        ? 'bg-blue-600 text-white shadow-md'
                        : 'bg-amber-600 text-white shadow-md'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }`}
              >
                {id === 'people' ? <Users size={18} /> : null}
                {id === 'leave' ? <CalendarClock size={18} /> : null}
                {id === 'salary' ? <Briefcase size={18} /> : null}
                {id === 'assets' ? <ShieldCheck size={18} /> : null}
                {id === 'people' ? tt('hr.tab.employeeDirectory', 'Employee Directory') : null}
                {id === 'leave' ? tt('hr.tab.leavesPolicy', 'Leave Management') : null}
                {id === 'salary' ? tt('hr.tab.salary', 'Salary') : null}
                {id === 'assets' ? tt('hr.tab.assetInventory', 'Asset Inventory') : null}
              </button>
            ))}
          </div>
        ) : null}
      </div>

    </>
  );
};

export default HRTopBar;
