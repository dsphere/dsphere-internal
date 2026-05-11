
import React, { useState, useRef, useEffect } from 'react';
import { Plus, Upload, ChevronDown, Building2, Users, Settings2 } from 'lucide-react';
import CardListToolBar from '../uicontrols/CardListToolBar';
import FilterChipBar, { FilterChipItem } from '../uicontrols/FilterChipBar';
import CardListActionButton from '../uicontrols/CardListActionButton';

interface CustomerListToolbarProps {
  t: (key: string) => string;
  activeTab: 'CUSTOMERS' | 'AGENCIES';
  /** When false, keep toolbar chrome but disable actions (no permission for this tab’s data). */
  allowTabActions?: boolean;
  searchTerm: string;
  onSearchChange: (term: string) => void;
  viewFilter: string;
  onViewFilterChange: (view: string) => void;
  quickFilter: string;
  onQuickFilterChange: (filter: string) => void;
  onImportCustomers: () => void;
  onImportContacts: () => void;
  onAdd: () => void;
  canManageMailSettings?: boolean;
  onOpenMailSettings?: () => void;
}

const CustomerListToolbar: React.FC<CustomerListToolbarProps> = ({
  t,
  activeTab,
  allowTabActions = true,
  searchTerm,
  onSearchChange,
  viewFilter,
  onViewFilterChange,
  quickFilter,
  onQuickFilterChange,
  onImportCustomers,
  onImportContacts,
  onAdd,
  canManageMailSettings = false,
  onOpenMailSettings
}) => {
  const [showImportMenu, setShowImportMenu] = useState(false);
  const importMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (importMenuRef.current && !importMenuRef.current.contains(event.target as Node)) {
        setShowImportMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const viewChips: FilterChipItem[] = [
    { id: 'all', label: t('common.all') || 'All' },
    { id: 'new', label: t('status.New') },
    { id: 'active', label: t('status.Active') },
    { id: 'prospect', label: t('status.Prospect') },
    { id: 'churned', label: t('status.Churned') }
  ];

  const quickChips: FilterChipItem[] = [
    { id: 'none', label: t('customerList.quick.none') },
    { id: 'recent', label: t('customerList.quick.updated7Days') },
    { id: 'my_owner', label: t('customerList.quick.assignedToMe') }
  ];

  const actionButtons = (
    <>
      {allowTabActions && activeTab === 'CUSTOMERS' && (
        <>
        {canManageMailSettings && onOpenMailSettings ? (
          <button
            type="button"
            onClick={onOpenMailSettings}
            className="flex items-center gap-2 bg-white border border-gray-200 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors shadow-sm whitespace-nowrap font-medium"
          >
            <Settings2 size={18} />
            <span className="hidden sm:inline">{t('customer.mailSettings.button') || 'Mail Settings'}</span>
          </button>
        ) : null}
        <div className="relative" ref={importMenuRef}>
          <button
            type="button"
            onClick={() => setShowImportMenu(!showImportMenu)}
            className="flex items-center gap-2 bg-white border border-gray-200 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors shadow-sm whitespace-nowrap font-medium"
          >
            <Upload size={18} />
            <span className="hidden sm:inline">{t('customerList.import')}</span>
            <ChevronDown size={14} className="text-gray-400" />
          </button>
          {showImportMenu && (
            <div className="absolute right-0 top-full mt-1 w-48 bg-white rounded-lg shadow-xl border border-gray-100 py-1 z-50 animate-fade-in">
              <button
                onClick={() => { onImportCustomers(); setShowImportMenu(false); }}
                className="w-full text-left px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 flex items-center gap-2"
              >
                <Building2 size={16} className="text-blue-500" /> {t('sidebar.customers')}
              </button>
              <button
                onClick={() => { onImportContacts(); setShowImportMenu(false); }}
                className="w-full text-left px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 flex items-center gap-2"
              >
                <Users size={16} className="text-green-500" /> {t('customerList.importContacts')}
              </button>
            </div>
          )}
        </div>
        </>
      )}
      <CardListActionButton
        onClick={allowTabActions ? onAdd : () => {}}
        icon={<Plus size={18} />}
        label={<span className="hidden sm:inline">{activeTab === 'AGENCIES' ? t('agency.add') : t('customerList.addCustomer')}</span>}
        variant={activeTab === 'AGENCIES' ? 'purple' : 'primary'}
        disabled={!allowTabActions}
      />
    </>
  );

  return (
    <CardListToolBar
      title={activeTab === 'AGENCIES' ? t('agency.title') : t('customerList.title')}
      subtitle={activeTab === 'AGENCIES' ? t('agency.subtitle') : t('customerList.subtitle')}
      searchPlaceholder={activeTab === 'AGENCIES' ? t('agency.searchPlaceholder') : t('customerList.searchPlaceholder')}
      searchTerm={searchTerm}
      onSearchChange={onSearchChange}
      actions={actionButtons}
      filters={
        <div className="space-y-3">
          {allowTabActions && activeTab === 'CUSTOMERS' && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0">
                <FilterChipBar chips={viewChips} activeChip={viewFilter} onChange={onViewFilterChange} />
              </div>
              <div className="min-w-0">
                <FilterChipBar chips={quickChips} activeChip={quickFilter} onChange={onQuickFilterChange} />
              </div>
            </div>
          )}
        </div>
      }
    />
  );
};

export default CustomerListToolbar;
