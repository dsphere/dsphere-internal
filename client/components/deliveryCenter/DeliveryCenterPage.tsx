import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Package, LayoutDashboard, Award, Users, Wrench, Star } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { DeliveryCenterProvider, useDeliveryCenter } from './DeliveryCenterContext';
import TabSelector, { type TabOption } from '../uicontrols/TabSelector';
import ProductLineMultiSelect from '../uicontrols/ProductLineMultiSelect';
import DashboardView from './Dashboard/DashboardView';
import LicenseManagement from './License/LicenseManagement';
import CustomerDeliveryView from './Customer/CustomerDeliveryView';
import OpsToolsPage from './OpsTools/OpsToolsPage';
import { useNotification } from '../../contexts/useNotification';

type DeliveryCenterTabId = 'dashboard' | 'licenses' | 'customers' | 'ops';

const VALID_TABS: DeliveryCenterTabId[] = ['dashboard', 'licenses', 'customers', 'ops'];

function DeliveryCenterContent() {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const { selectedProductLineId, setSelectedProductLineId, productLines, loading, defaultProductLineId, setDefaultProductLineId } = useDeliveryCenter();
  const [searchParams, setSearchParams] = useSearchParams();

  // Sync tab with URL: ?tab=licenses
  const urlTab = searchParams.get('tab');
  const activeTab: DeliveryCenterTabId = VALID_TABS.includes(urlTab as DeliveryCenterTabId) ? urlTab as DeliveryCenterTabId : 'dashboard';

  const handleTabChange = (tabId: string) => {
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);
      newParams.set('tab', tabId);
      return newParams;
    }, { replace: true });
  };

  const tabs: TabOption[] = [
    { id: 'dashboard', label: t('deliveryCenter.nav.dashboard'), icon: <LayoutDashboard size={16} /> },
    { id: 'licenses', label: t('deliveryCenter.nav.license'), icon: <Award size={16} /> },
    { id: 'customers', label: t('deliveryCenter.nav.customers'), icon: <Users size={16} /> },
    { id: 'ops', label: t('deliveryCenter.nav.ops'), icon: <Wrench size={16} /> },
  ];

  const handleProductLineChange = (ids: string[]) => {
    setSelectedProductLineId(ids[0] || null);
  };

  const handleSetDefault = async () => {
    try {
      await setDefaultProductLineId(
        defaultProductLineId === selectedProductLineId ? null : selectedProductLineId
      );
      showNotification(
        defaultProductLineId === selectedProductLineId
          ? t('deliveryCenter.defaultProductLine.cleared')
          : t('deliveryCenter.defaultProductLine.saved'),
        'success'
      );
    } catch (e) {
      showNotification(t('deliveryCenter.defaultProductLine.saveFailed'), 'error');
    }
  };

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return <DashboardView />;
      case 'licenses':
        return <LicenseManagement />;
      case 'customers':
        return <CustomerDeliveryView />;
      case 'ops':
        return <OpsToolsPage />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-gray-50/50">
      {/* Header */}
      <div className="shrink-0 px-6 py-4 bg-white border-b border-gray-200">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Package className="text-indigo-600" size={22} />
            <h1 className="text-xl font-bold text-gray-800">{t('deliveryCenter.title')}</h1>
          </div>
          <div className="flex items-center gap-3">
            <ProductLineMultiSelect
              productLines={productLines}
              selectedIds={selectedProductLineId ? [selectedProductLineId] : []}
              onChange={handleProductLineChange}
              disabled={loading}
              selectionMode="single"
              showLabel={false}
              placeholder={t('deliveryCenter.selectProductLine')}
            />
            {selectedProductLineId && (
              <button
                type="button"
                onClick={handleSetDefault}
                className={`p-2 rounded-full transition-colors ${
                  defaultProductLineId === selectedProductLineId
                    ? 'text-amber-500 bg-amber-50 hover:bg-amber-100'
                    : 'text-gray-400 hover:text-amber-500 hover:bg-gray-100'
                }`}
                title={
                  defaultProductLineId === selectedProductLineId
                    ? t('deliveryCenter.defaultProductLine.clearTooltip')
                    : t('deliveryCenter.defaultProductLine.setTooltip')
                }
              >
                <Star size={16} fill={defaultProductLineId === selectedProductLineId ? 'currentColor' : 'none'} />
              </button>
            )}
            <TabSelector
              tabs={tabs}
              activeTab={activeTab}
              onTabChange={handleTabChange}
            />
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-hidden p-6">
        <div className="h-full flex flex-col">
          {renderContent()}
        </div>
      </div>
    </div>
  );
}

export default function DeliveryCenterPage() {
  return (
    <DeliveryCenterProvider>
      <DeliveryCenterContent />
    </DeliveryCenterProvider>
  );
}
