import React from 'react';

type EmployeeDrawerTab = 'PROFILE' | 'RESUME' | 'LABOR_CONTRACT';

interface EmployeeDrawerHeaderTabsProps {
  activeTab: EmployeeDrawerTab;
  onChangeTab: (tab: EmployeeDrawerTab) => void;
  tt: (key: string, fallback: string) => string;
}

const EmployeeDrawerHeaderTabs: React.FC<EmployeeDrawerHeaderTabsProps> = ({ activeTab, onChangeTab, tt }) => {
  return (
    <>
      <button
        type="button"
        onClick={() => onChangeTab('PROFILE')}
        className={`py-3 border-b-2 transition-colors whitespace-nowrap ${activeTab === 'PROFILE'
          ? 'border-white text-white'
          : 'border-transparent text-blue-100 hover:text-white'
          }`}
      >
        {tt('hr.tab.profile', 'Profile')}
      </button>
      <button
        type="button"
        onClick={() => onChangeTab('RESUME')}
        className={`py-3 border-b-2 transition-colors whitespace-nowrap ${activeTab === 'RESUME'
          ? 'border-white text-white'
          : 'border-transparent text-blue-100 hover:text-white'
          }`}
      >
        {tt('hr.field.resume', 'Resume')}
      </button>
      <button
        type="button"
        onClick={() => onChangeTab('LABOR_CONTRACT')}
        className={`py-3 border-b-2 transition-colors whitespace-nowrap ${activeTab === 'LABOR_CONTRACT'
          ? 'border-white text-white'
          : 'border-transparent text-blue-100 hover:text-white'
          }`}
      >
        {tt('hr.field.laborContract', 'Labor Contract')}
      </button>
    </>
  );
};

export default EmployeeDrawerHeaderTabs;
