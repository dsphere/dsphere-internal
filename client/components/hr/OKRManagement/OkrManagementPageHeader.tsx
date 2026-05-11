import React from 'react';
import { Target } from 'lucide-react';
import type { OkrLevel } from '../../../types';
import TabSelector, { type TabOption } from '../../uicontrols/TabSelector';

export type OkrTabItem = OkrLevel | 'DASHBOARD' | 'MY_OKR';

interface OkrManagementPageHeaderProps {
  tt: (key: string, fallback: string) => string;
  /** Visible tabs only: `canAccessOkrSection` (and related OKR rules) plus `canViewPageTab` for `OKR_TAB_KEY` in the parent. */
  okrTabItems: OkrTabItem[];
  activeView: 'LIST' | 'DASHBOARD';
  /** When `BY_LEVEL`, `level` selects Company / Team / Member lists. */
  listScope: 'BY_LEVEL' | 'MY_OKR';
  level: OkrLevel;
  levelLabelMap: Record<OkrLevel, string>;
  onSelectDashboard: () => void;
  onSelectLevel: (next: OkrLevel) => void;
  onSelectMyOkr: () => void;
}

const OkrManagementPageHeader: React.FC<OkrManagementPageHeaderProps> = ({
  tt,
  okrTabItems,
  activeView,
  listScope,
  level,
  levelLabelMap,
  onSelectDashboard,
  onSelectLevel,
  onSelectMyOkr
}) => {
  const tabOptions: TabOption[] = okrTabItems.map((item) => ({
    id: item,
    label:
      item === 'DASHBOARD'
        ? tt('okr.tab.dashboard', 'Dashboard')
        : item === 'MY_OKR'
          ? tt('okr.tab.myOkr', 'My OKR')
          : levelLabelMap[item as OkrLevel]
  }));

  const activeTabId: string =
    activeView === 'DASHBOARD' ? 'DASHBOARD' : listScope === 'MY_OKR' ? 'MY_OKR' : level;

  const handleTabChange = (id: string) => {
    if (id === 'DASHBOARD') {
      onSelectDashboard();
      return;
    }
    if (id === 'MY_OKR') {
      onSelectMyOkr();
      return;
    }
    onSelectLevel(id as OkrLevel);
  };

  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
          <Target className="text-indigo-600" size={26} />
          {tt('okr.page.title', 'OKR Management')}
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          {tt('okr.page.subtitle', 'Create and track objectives and key results from company to team and member level.')}
        </p>
      </div>
      {okrTabItems.length > 1 ? (
        <TabSelector tabs={tabOptions} activeTab={activeTabId} onTabChange={handleTabChange} />
      ) : null}
    </div>
  );
};

export default OkrManagementPageHeader;
