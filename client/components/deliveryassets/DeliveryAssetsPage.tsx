import React, { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Server, Package, GitBranch, Settings } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import StandardMainPage from '../uicontrols/StandardMainPage';
import { TabOption } from '../uicontrols/TabSelector';
import TabSelector from '../uicontrols/TabSelector';
import ServiceImageList from './ServiceImageList';
import ClientPackageList from './ClientPackageList';
import BranchList from './BranchList';
import DeployConfigList from './DeployConfigList';
import { canViewPageTab } from '../../utils/accessControl';
import { DELIVERY_ASSETS_TAB_KEY, type DeliveryAssetsTabId } from '../../constants/permissions';

const DeliveryAssetsPage: React.FC = () => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const allowedDeliveryTabs = useMemo(() => {
    const all: DeliveryAssetsTabId[] = ['IMAGES', 'CLIENTS', 'BRANCHES', 'DEPLOY_CONFIG'];
    return all.filter((id) => canViewPageTab(user, DELIVERY_ASSETS_TAB_KEY, id));
  }, [user]);

  const rawAssetTab = (searchParams.get('assetTab') || '') as DeliveryAssetsTabId;
  const fallbackTab = (allowedDeliveryTabs[0] ?? 'IMAGES') as DeliveryAssetsTabId;
  const activeTab = (allowedDeliveryTabs.includes(rawAssetTab) ? rawAssetTab : fallbackTab) as DeliveryAssetsTabId;

  useEffect(() => {
    if (!allowedDeliveryTabs.length) return;
    if (!allowedDeliveryTabs.includes(rawAssetTab) && allowedDeliveryTabs[0]) {
      setSearchParams({ assetTab: allowedDeliveryTabs[0] });
    }
  }, [allowedDeliveryTabs, rawAssetTab, setSearchParams]);

  const tabs: TabOption[] = useMemo(
    () =>
      [
        { id: 'IMAGES', label: t('deliveryAssets.tab.images'), icon: <Server size={16} /> },
        { id: 'CLIENTS', label: t('deliveryAssets.tab.clients'), icon: <Package size={16} /> },
        { id: 'BRANCHES', label: t('deliveryAssets.tab.branches'), icon: <GitBranch size={16} /> },
        { id: 'DEPLOY_CONFIG', label: t('deliveryAssets.tab.deployConfig'), icon: <Settings size={16} /> },
      ].filter((tab) => allowedDeliveryTabs.includes(tab.id as DeliveryAssetsTabId)),
    [allowedDeliveryTabs, t],
  );

  const handleTabChange = (tabId: string) => {
    setSearchParams({ assetTab: tabId });
  };

  const renderTabContent = () => {
    if (activeTab === 'IMAGES') return <ServiceImageList />;
    if (activeTab === 'CLIENTS') return <ClientPackageList />;
    if (activeTab === 'BRANCHES') return <BranchList />;
    if (activeTab === 'DEPLOY_CONFIG') return <DeployConfigList />;
    return null;
  };

  return (
    <StandardMainPage
      pageIcon={<Package size={22} className="text-indigo-600" />}
      title={t('deliveryAssets.title')}
      subtitle={t('deliveryAssets.subtitle')}
      middleClassName="space-y-6"
      topRightTabSelector={
        allowedDeliveryTabs.length > 1 ? (
          <TabSelector
            tabs={tabs}
            activeTab={activeTab}
            onTabChange={handleTabChange}
          />
        ) : undefined
      }
    >
      {renderTabContent()}
    </StandardMainPage>
  );
};

export default DeliveryAssetsPage;
