import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import TabSelector from '../../uicontrols/TabSelector';
import DeploymentTemplateList from './DeploymentTemplateList';
import CapacityEvaluator from './CapacityEvaluator';
import CapacityTemplateList from './CapacityTemplateList';
import ConditionBranchList from './ConditionBranchList';
import ResourceTypeList from './ResourceTypeList';
import { useLanguage } from '../../../contexts/useLanguage';

const TABS = [
  { id: 'templates', labelKey: 'deliveryCenter.ops.templates' },
  { id: 'resourceTypes', labelKey: 'deliveryCenter.ops.resourceTypes' },
  { id: 'capacity', labelKey: 'deliveryCenter.ops.capacity' },
  { id: 'capacityTemplates', labelKey: 'deliveryCenter.ops.capacityTemplates' },
  { id: 'conditionBranches', labelKey: 'deliveryCenter.ops.conditionBranches' },
];

const VALID_OPS_TABS = ['templates', 'resourceTypes', 'capacity', 'capacityTemplates', 'conditionBranches'];

export default function OpsToolsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useLanguage();

  const urlTab = searchParams.get('opsTab');
  const activeTab = VALID_OPS_TABS.includes(urlTab || '') ? urlTab! : 'templates';

  const handleTabChange = (tabId: string) => {
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);
      newParams.set('opsTab', tabId);
      return newParams;
    }, { replace: true });
  };

  return (
    <div>
      <div className="text-xl font-semibold mb-6">{t('deliveryCenter.ops.title')}</div>
      <TabSelector
        tabs={TABS.map(tab => ({ id: tab.id, label: t(tab.labelKey) }))}
        activeTab={activeTab}
        onTabChange={handleTabChange}
      />
      <div className="mt-6">
        {activeTab === 'templates' && <DeploymentTemplateList />}
        {activeTab === 'resourceTypes' && <ResourceTypeList />}
        {activeTab === 'capacity' && <CapacityEvaluator />}
        {activeTab === 'capacityTemplates' && <CapacityTemplateList />}
        {activeTab === 'conditionBranches' && <ConditionBranchList />}
      </div>
    </div>
  );
}
