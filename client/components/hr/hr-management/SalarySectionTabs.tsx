import React from 'react';
import { BadgeDollarSign, HandCoins, ScrollText } from 'lucide-react';

type SalaryAdminTab = 'RECORDS' | 'SALARY_BASE' | 'ASSURANCE';

interface SalarySectionTabsProps {
  tt: (key: string, fallback: string) => string;
  salaryAdminTab: SalaryAdminTab;
  setSalaryAdminTab: (tab: SalaryAdminTab) => void;
  headerActions?: React.ReactNode;
}

const SalarySectionTabs: React.FC<SalarySectionTabsProps> = ({
  tt,
  salaryAdminTab,
  setSalaryAdminTab,
  headerActions
}) => {
  return (
    <div className="border-b border-gray-200 bg-white px-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-6">
          <button
            type="button"
            onClick={() => setSalaryAdminTab('RECORDS')}
            className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${salaryAdminTab === 'RECORDS'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
          >
            <span className="flex items-center gap-2">
              <ScrollText size={16} />
              {tt('hr.salary.tab.records', 'Salary Records')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSalaryAdminTab('SALARY_BASE')}
            className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${salaryAdminTab === 'SALARY_BASE'
              ? 'border-purple-600 text-purple-600'
              : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
          >
            <span className="flex items-center gap-2">
              <BadgeDollarSign size={16} />
              {tt('hr.salary.tab.basePackage', 'Salary Base')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSalaryAdminTab('ASSURANCE')}
            className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${salaryAdminTab === 'ASSURANCE'
              ? 'border-emerald-600 text-emerald-600'
              : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
          >
            <span className="flex items-center gap-2">
              <HandCoins size={16} />
              {tt('hr.salary.tab.assurance', 'Assurance')}
            </span>
          </button>
        </div>
        {headerActions ? <div className="shrink-0">{headerActions}</div> : null}
      </div>
    </div>
  );
};

export default SalarySectionTabs;
