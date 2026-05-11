import { useNavigate, useLocation } from 'react-router-dom';
import { useDeliveryCenter } from './DeliveryCenterContext';
import ProductLineMultiSelect from '../uicontrols/ProductLineMultiSelect';
import { AlertCircle } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';

const NAV_ITEMS = [
  { key: 'dashboard', labelKey: 'deliveryCenter.nav.dashboard', path: '/delivery-center' },
  { key: 'license', labelKey: 'deliveryCenter.nav.license', path: '/delivery-center/licenses' },
  { key: 'customers', labelKey: 'deliveryCenter.nav.customers', path: '/delivery-center/customers' },
  { key: 'ops', labelKey: 'deliveryCenter.nav.ops', path: '/delivery-center/ops' },
];

export default function DeliveryCenterLayout({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useLanguage();
  const { selectedProductLineId, setSelectedProductLineId, productLines, loading } = useDeliveryCenter();

  const handleProductLineChange = (ids: string[]) => {
    setSelectedProductLineId(ids[0] || null);
  };

  return (
    <div className="flex h-screen">
      <aside className="w-[220px] border-r border-gray-200 py-4 flex flex-col">
        <div className="px-4 pb-4 font-semibold text-base">{t('deliveryCenter.title')}</div>
        <div className="px-4 pb-4">
          <ProductLineMultiSelect
            productLines={productLines}
            selectedIds={selectedProductLineId ? [selectedProductLineId] : []}
            onChange={handleProductLineChange}
            disabled={loading}
            selectionMode="single"
            showLabel={false}
            placeholder={t('deliveryCenter.selectProductLine')}
          />
        </div>
        <nav className="flex-1">
          {NAV_ITEMS.map(item => (
            <div
              key={item.key}
              onClick={() => {
                if (item.path === '/delivery-center') {
                  navigate(selectedProductLineId ? `/delivery-center?productLineId=${selectedProductLineId}` : '/delivery-center');
                } else {
                  navigate(`${item.path}${selectedProductLineId ? `?productLineId=${selectedProductLineId}` : ''}`);
                }
              }}
              className={`px-4 py-2.5 cursor-pointer transition-colors ${
                location.pathname === item.path
                  ? 'bg-gray-100 font-semibold text-gray-900'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
              }`}
            >
              {t(item.labelKey)}
            </div>
          ))}
        </nav>
      </aside>
      <main className="flex-1 overflow-auto p-6">
        {!selectedProductLineId ? (
          <div className="flex flex-col items-center justify-center h-full text-gray-500">
            <AlertCircle size={48} className="mb-4 text-gray-300" />
            <p className="text-lg font-medium">{t('deliveryCenter.pleaseSelectProductLine')}</p>
            <p className="text-sm mt-1">{t('deliveryCenter.selectProductLineHint')}</p>
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
