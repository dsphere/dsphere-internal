import React, { useEffect, useState } from 'react';
import { getPrivateAvatarProxyUrl } from '../../../../utils/avatar';
import ListColumnFilter from '../../../uicontrols/ListColumnFilter';

const decodeDisplayFileName = (value: unknown): string => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const cleaned = raw.split('?')[0].split('#')[0];
  try {
    return decodeURIComponent(cleaned);
  } catch {
    return cleaned;
  }
};

const getHardwareCategoryIcon = (category: string): string => {
  const normalized = String(category || '').toUpperCase();
  const iconMap: Record<string, string> = {
    LAPTOP: '💻',
    DISPLAYER: '🖥️',
    MAINFRAME_BOX: '🖥️',
    MOUSE: '🖱️',
    MOBILE_PHONE: '📱',
    DOCKING_STATION: '🔌',
    HARDDISK: '💾',
    PRINTER: '🖨️',
    PAPER_SHREDDER: '🗑️',
    TV_SET: '📺',
    SERVER: '🗄️',
    ROUTER: '📡',
    BALER: '📦'
  };
  return iconMap[normalized] || '📦';
};

const getCertificateTypeIcon = (type: string): string => {
  const normalized = String(type || '').toUpperCase();
  const iconMap: Record<string, string> = {
    IDENTITY: '🪪',
    PATENT: '📜',
    SOFTWARE_COPYRIGHT: '💽',
    AUTHENTICATION: '✅',
    GOVERNMENT: '🏛️'
  };
  return iconMap[normalized] || '📄';
};

interface AssetInventoryTabContentProps {
  activeTab: string;
  activeLabel: string;
  tt: (key: string, fallback: string) => string;
  hardwareLoading: boolean;
  filteredHardwareRows: any[];
  openHardwareDrawer: (row: any) => void;
  statusBadgeClass: (status: any) => string;
  statusText: (status: any) => string;
  assetTypeText: (assetType: any) => string;
  categoryText: (category: any) => string;
  operationSystemText: (os: any) => string;
  chipTypeText: (chip: any) => string;
  formatCurrencyText: (cost: any, currency: any) => string;
  hardwareStatusFilter: string[];
  onHardwareStatusFilterChange: (keys: string[]) => void;
  hardwareStatusFilterOptions: Array<{ key: string; label: string }>;
  hardwareAssetTypeFilter: string[];
  onHardwareAssetTypeFilterChange: (keys: string[]) => void;
  hardwareAssetTypeFilterOptions: Array<{ key: string; label: string }>;
  hardwareCategoryFilter: string[];
  onHardwareCategoryFilterChange: (keys: string[]) => void;
  hardwareCategoryFilterOptions: Array<{ key: string; label: string }>;
  hardwareOwnerFilter: string[];
  onHardwareOwnerFilterChange: (keys: string[]) => void;
  hardwareOwnerFilterOptions: Array<{ key: string; label: string }>;
  resolveOwnerMember: (owner: string) => any;
  ownerInitials: (owner: string) => string;
  stripHtml: (value: string) => string;

  softwareLoading: boolean;
  filteredSoftwareRows: any[];
  openSoftwareDrawer: (row: any) => void;
  softwareTypeText: (type: any) => string;
  accessHolderNames: (ids: string[]) => string[];

  certificateLoading: boolean;
  filteredCertificateRows: any[];
  openCertificateDrawer: (row: any) => void;
  certificateTypeText: (type: any) => string;
  certificateOwnerEntityText: (ownerEntity: any) => string;
  selectedCertificateIds: string[];
  onToggleCertificateSelection: (id: string) => void;
  onToggleSelectAllFilteredCertificates: (checked: boolean) => void;

  purchaseContractLoading: boolean;
  filteredPurchaseContractRows: any[];
  openPurchaseContractDrawer: (row: any) => void;
  purchaseContractTypeText: (type: any) => string;

  reportLoading: boolean;
  filteredReportRows: any[];
  openReportDrawer: (row: any) => void;
  reportTypeText: (type: any) => string;
}

const AssetInventoryTabContent: React.FC<AssetInventoryTabContentProps> = (props) => {
  const {
    activeTab,
    activeLabel,
    tt,
    hardwareLoading,
    filteredHardwareRows,
    openHardwareDrawer,
    statusBadgeClass,
    statusText,
    assetTypeText,
    categoryText,
    operationSystemText,
    chipTypeText,
    formatCurrencyText,
    hardwareStatusFilter,
    onHardwareStatusFilterChange,
    hardwareStatusFilterOptions,
    hardwareAssetTypeFilter,
    onHardwareAssetTypeFilterChange,
    hardwareAssetTypeFilterOptions,
    hardwareCategoryFilter,
    onHardwareCategoryFilterChange,
    hardwareCategoryFilterOptions,
    hardwareOwnerFilter,
    onHardwareOwnerFilterChange,
    hardwareOwnerFilterOptions,
    resolveOwnerMember,
    ownerInitials,
    stripHtml,
    softwareLoading,
    filteredSoftwareRows,
    openSoftwareDrawer,
    softwareTypeText,
    accessHolderNames,
    certificateLoading,
    filteredCertificateRows,
    openCertificateDrawer,
    certificateTypeText,
    certificateOwnerEntityText,
    selectedCertificateIds,
    onToggleCertificateSelection,
    onToggleSelectAllFilteredCertificates,
    purchaseContractLoading,
    filteredPurchaseContractRows,
    openPurchaseContractDrawer,
    purchaseContractTypeText,
    reportLoading,
    filteredReportRows,
    openReportDrawer,
    reportTypeText
  } = props;
  const [showStatusFilter, setShowStatusFilter] = useState(false);
  const [showAssetTypeFilter, setShowAssetTypeFilter] = useState(false);
  const [showCategoryFilter, setShowCategoryFilter] = useState(false);
  const [showOwnerFilter, setShowOwnerFilter] = useState(false);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('.filter-button') || target.closest('.filter-dropdown')) return;
      setShowStatusFilter(false);
      setShowAssetTypeFilter(false);
      setShowCategoryFilter(false);
      setShowOwnerFilter(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);
  const renderMemberCell = (name: string) => {
    if (!name) return '-';
    const ownerMember = resolveOwnerMember(name);
    const rawUrl = ownerMember?.avatarUrl || (ownerMember as any)?.avatar;
    const avatarUrl = getPrivateAvatarProxyUrl(rawUrl);
    const initials = name.slice(0, 2).toUpperCase();
    return (
      <div className="inline-flex items-center gap-2">
        {avatarUrl && avatarUrl.length > 10 ? (
          <img src={avatarUrl} alt={name} className="w-7 h-7 rounded-full object-cover border border-gray-200" />
        ) : (
          <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 text-[11px] font-semibold inline-flex items-center justify-center border border-indigo-200">
            {initials}
          </div>
        )}
        <span>{name}</span>
      </div>
    );
  };

  if (activeTab === 'HARDWARE') {
    return (
      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse min-w-[1600px]">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.column.name', 'Name')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.hardware.column.no', 'No.')}</th>
              <th className="px-6 py-4 font-medium relative overflow-visible">
                <div className="flex items-center gap-1">
                  <span>{tt('table.status', 'Status')}</span>
                  <ListColumnFilter
                    title={tt('table.status', 'Status')}
                    onToggle={(e) => {
                      e.stopPropagation();
                      setShowStatusFilter(!showStatusFilter);
                      setShowAssetTypeFilter(false);
                      setShowCategoryFilter(false);
                      setShowOwnerFilter(false);
                    }}
                    isOpen={showStatusFilter}
                    activeCount={hardwareStatusFilter.length}
                    allLabel={tt('common.all', 'All')}
                    isAllSelected={hardwareStatusFilter.length === 0}
                    onClear={() => onHardwareStatusFilterChange([])}
                    options={hardwareStatusFilterOptions}
                    selectedKeys={hardwareStatusFilter}
                    onToggleOption={(key) => {
                      const next = hardwareStatusFilter.includes(key)
                        ? hardwareStatusFilter.filter((item) => item !== key)
                        : [...hardwareStatusFilter, key];
                      onHardwareStatusFilterChange(next);
                    }}
                  />
                </div>
              </th>
              <th className="px-6 py-4 font-medium relative overflow-visible">
                <div className="flex items-center gap-1">
                  <span>{tt('hr.assetInventory.hardware.column.assetType', 'Asset Type')}</span>
                  <ListColumnFilter
                    title={tt('hr.assetInventory.hardware.column.assetType', 'Asset Type')}
                    onToggle={(e) => {
                      e.stopPropagation();
                      setShowAssetTypeFilter(!showAssetTypeFilter);
                      setShowStatusFilter(false);
                      setShowCategoryFilter(false);
                      setShowOwnerFilter(false);
                    }}
                    isOpen={showAssetTypeFilter}
                    activeCount={hardwareAssetTypeFilter.length}
                    allLabel={tt('common.all', 'All')}
                    isAllSelected={hardwareAssetTypeFilter.length === 0}
                    onClear={() => onHardwareAssetTypeFilterChange([])}
                    options={hardwareAssetTypeFilterOptions}
                    selectedKeys={hardwareAssetTypeFilter}
                    onToggleOption={(key) => {
                      const next = hardwareAssetTypeFilter.includes(key)
                        ? hardwareAssetTypeFilter.filter((item) => item !== key)
                        : [...hardwareAssetTypeFilter, key];
                      onHardwareAssetTypeFilterChange(next);
                    }}
                  />
                </div>
              </th>
              <th className="px-6 py-4 font-medium relative overflow-visible">
                <div className="flex items-center gap-1">
                  <span>{tt('hr.field.category', 'Category')}</span>
                  <ListColumnFilter
                    title={tt('hr.field.category', 'Category')}
                    onToggle={(e) => {
                      e.stopPropagation();
                      setShowCategoryFilter(!showCategoryFilter);
                      setShowStatusFilter(false);
                      setShowAssetTypeFilter(false);
                      setShowOwnerFilter(false);
                    }}
                    isOpen={showCategoryFilter}
                    activeCount={hardwareCategoryFilter.length}
                    allLabel={tt('common.all', 'All')}
                    isAllSelected={hardwareCategoryFilter.length === 0}
                    onClear={() => onHardwareCategoryFilterChange([])}
                    options={hardwareCategoryFilterOptions}
                    selectedKeys={hardwareCategoryFilter}
                    onToggleOption={(key) => {
                      const next = hardwareCategoryFilter.includes(key)
                        ? hardwareCategoryFilter.filter((item) => item !== key)
                        : [...hardwareCategoryFilter, key];
                      onHardwareCategoryFilterChange(next);
                    }}
                  />
                </div>
              </th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.column.model', 'Model')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.hardware.column.purchaseDate', 'Purchase Date')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.hardware.column.cost', 'Cost')}</th>
              <th className="px-6 py-4 font-medium relative overflow-visible">
                <div className="flex items-center gap-1">
                  <span>{tt('hr.field.owner', 'Owner')}</span>
                  <ListColumnFilter
                    title={tt('hr.field.owner', 'Owner')}
                    onToggle={(e) => {
                      e.stopPropagation();
                      setShowOwnerFilter(!showOwnerFilter);
                      setShowStatusFilter(false);
                      setShowAssetTypeFilter(false);
                      setShowCategoryFilter(false);
                    }}
                    isOpen={showOwnerFilter}
                    activeCount={hardwareOwnerFilter.length}
                    allLabel={tt('common.all', 'All')}
                    isAllSelected={hardwareOwnerFilter.length === 0}
                    onClear={() => onHardwareOwnerFilterChange([])}
                    options={hardwareOwnerFilterOptions}
                    selectedKeys={hardwareOwnerFilter}
                    onToggleOption={(key) => {
                      const next = hardwareOwnerFilter.includes(key)
                        ? hardwareOwnerFilter.filter((item) => item !== key)
                        : [...hardwareOwnerFilter, key];
                      onHardwareOwnerFilterChange(next);
                    }}
                  />
                </div>
              </th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.column.notes', 'Notes')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {hardwareLoading ? (
              <tr>
                <td colSpan={10} className="px-6 py-10 text-center text-gray-500">{tt('common.loadingGeneric', 'Loading...')}</td>
              </tr>
            ) : filteredHardwareRows.length > 0 ? filteredHardwareRows.map((row) => (
              <tr
                key={row.id}
                className="hover:bg-gray-50/60 transition-colors cursor-pointer"
                onClick={() => openHardwareDrawer(row)}
              >
                <td className="px-6 py-4 text-sm text-gray-700">{row.name || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.no || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">
                  <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${statusBadgeClass(row.status)}`}>
                    {statusText(row.status)}
                  </span>
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">{assetTypeText(row.assetType)}</td>
                <td className="px-6 py-4 text-sm text-gray-700">
                  <span className="inline-flex items-center gap-2">
                    <span>{getHardwareCategoryIcon(row.category)}</span>
                    <span>{categoryText(row.category)}</span>
                  </span>
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.model || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.purchaseDate || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{formatCurrencyText(row.cost, row.costCurrency)}</td>
                <td className="px-6 py-4 text-sm text-gray-700">
                  {row.owner ? (
                    <div className="inline-flex items-center gap-2">
                      {(() => {
                        const ownerMember = resolveOwnerMember(row.owner);
                        const rawUrl = ownerMember?.avatarUrl || (ownerMember as any)?.avatar;
                        const avatarUrl = getPrivateAvatarProxyUrl(rawUrl);
                        const initials = String(row.owner).slice(0, 2).toUpperCase();
                        return avatarUrl && avatarUrl.length > 10 ? (
                          <img src={avatarUrl} alt={row.owner} className="w-7 h-7 rounded-full object-cover border border-gray-200" />
                        ) : (
                          <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 text-[11px] font-semibold inline-flex items-center justify-center border border-indigo-200">
                            {initials}
                          </div>
                        );
                      })()}
                      <span>{row.owner}</span>
                    </div>
                  ) : '-'}
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">{stripHtml(row.notes || '') || '-'}</td>
              </tr>
            )) : (
              <tr>
                <td colSpan={10} className="px-6 py-10 text-center text-gray-500">
                  {tt('hr.assetInventory.hardware.empty', 'No hardware records yet.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  }

  if (activeTab === 'SOFTWARE') {
    return (
      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse min-w-[1900px]">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.column.name', 'Name')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.field.type', 'Type')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.column.website', 'Website')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.software.column.purchaseDate', 'Purchase Date')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.software.column.cost', 'Cost')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.software.column.expirationDate', 'Expiration Date')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.software.column.account', 'Account')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.software.column.password', 'Password')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.software.column.usageDescription', 'Usage Description')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.field.owner', 'Owner')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.software.column.accessHolders', 'Access Holders')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {softwareLoading ? (
              <tr>
                <td colSpan={11} className="px-6 py-10 text-center text-gray-500">{tt('common.loadingGeneric', 'Loading...')}</td>
              </tr>
            ) : filteredSoftwareRows.length > 0 ? filteredSoftwareRows.map((row) => (
              <tr
                key={row.id}
                className="hover:bg-gray-50/60 transition-colors cursor-pointer"
                onClick={() => openSoftwareDrawer(row)}
              >
                <td className="px-6 py-4 text-sm text-gray-700">{row.name || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{softwareTypeText(row.type)}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.website || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.purchaseDate || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{formatCurrencyText(row.cost, row.costCurrency)}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.expirationDate || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.account || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.password ? '********' : '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{stripHtml(row.usageDescription || '') || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{renderMemberCell(row.owner)}</td>
                <td className="px-6 py-4 text-sm text-gray-700">
                  {accessHolderNames(row.accessHolderIds).join(', ') || '-'}
                </td>
              </tr>
            )) : (
              <tr>
                <td colSpan={11} className="px-6 py-10 text-center text-gray-500">
                  {tt('hr.assetInventory.software.empty', 'No software records yet.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  }

  if (activeTab === 'CERTIFICATE') {
    const selectedSet = new Set(selectedCertificateIds);
    const allFilteredSelected = filteredCertificateRows.length > 0 && filteredCertificateRows.every((row) => selectedSet.has(row.id));
    return (
      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse min-w-[1920px]">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
              <th className="px-6 py-4 font-medium">
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={(e) => onToggleSelectAllFilteredCertificates(e.target.checked)}
                  onClick={(e) => e.stopPropagation()}
                />
              </th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.column.name', 'Name')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.field.type', 'Type')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.certificate.column.ownerEntity', 'Owner Entity')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.certificate.column.certifiedDate', 'Certified Date')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.certificate.column.effectiveDate', 'Effective Date')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.certificate.column.certificateNo', 'Certificate Number')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.certificate.column.registerNumber', 'Register Number')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.certificate.column.originalFile', 'Original File')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.column.notes', 'Notes')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {certificateLoading ? (
              <tr>
                <td colSpan={10} className="px-6 py-10 text-center text-gray-500">{tt('common.loadingGeneric', 'Loading...')}</td>
              </tr>
            ) : filteredCertificateRows.length > 0 ? filteredCertificateRows.map((row) => (
              <tr
                key={row.id}
                className="hover:bg-gray-50/60 transition-colors cursor-pointer"
                onClick={() => openCertificateDrawer(row)}
              >
                <td className="px-6 py-4 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={selectedSet.has(row.id)}
                    onChange={() => onToggleCertificateSelection(row.id)}
                    onClick={(e) => e.stopPropagation()}
                  />
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.name || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">
                  <span className="inline-flex items-center gap-2">
                    <span>{getCertificateTypeIcon(row.type)}</span>
                    <span>{certificateTypeText(row.type)}</span>
                  </span>
                </td>
                <td className="px-6 py-4 text-sm text-gray-700">{certificateOwnerEntityText(row.ownerEntity)}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.certifiedDate || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.effectiveDate || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.certificateNo || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.type === 'SOFTWARE_COPYRIGHT' ? (row.registerNumber || '-') : '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{decodeDisplayFileName(row.originalFileName) || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{stripHtml(row.notes || '') || '-'}</td>
              </tr>
            )) : (
              <tr>
                <td colSpan={10} className="px-6 py-10 text-center text-gray-500">
                  {tt('hr.assetInventory.certificate.empty', 'No certificate records yet.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  }

  if (activeTab === 'PURCHASE_CONTRACT') {
    return (
      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse min-w-[1800px]">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.purchaseContract.column.sellerName', 'Seller Name')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.field.type', 'Type')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.purchaseContract.column.startDate', 'Start Date')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.purchaseContract.column.endDate', 'End Date')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.purchaseContract.column.cost', 'Cost')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.purchaseContract.column.requirementFulfilled', 'Requirement Fulfilled')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.purchaseContract.column.contractFile', 'Contract File')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.purchaseContract.column.followingMember', 'Following Member')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.column.notes', 'Notes')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {purchaseContractLoading ? (
              <tr>
                <td colSpan={9} className="px-6 py-10 text-center text-gray-500">{tt('common.loadingGeneric', 'Loading...')}</td>
              </tr>
            ) : filteredPurchaseContractRows.length > 0 ? filteredPurchaseContractRows.map((row) => (
              <tr
                key={row.id}
                className="hover:bg-gray-50/60 transition-colors cursor-pointer"
                onClick={() => openPurchaseContractDrawer(row)}
              >
                <td className="px-6 py-4 text-sm text-gray-700">{row.sellerName || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{purchaseContractTypeText(row.type)}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.startDate || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.endDate || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{formatCurrencyText(row.cost, row.costCurrency)}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.requirementFulfilled ? tt('common.yes', 'Yes') : tt('common.no', 'No')}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.contractFileName || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{renderMemberCell(row.followingMember)}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{stripHtml(row.notes || '') || '-'}</td>
              </tr>
            )) : (
              <tr>
                <td colSpan={9} className="px-6 py-10 text-center text-gray-500">
                  {tt('hr.assetInventory.purchaseContract.empty', 'No purchase contract records yet.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  }

  if (activeTab === 'REPORTS') {
    return (
      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse min-w-[1600px]">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.column.name', 'Name')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.field.type', 'Type')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.report.column.fileName', 'File Name')}</th>
              <th className="px-6 py-4 font-medium">{tt('table.date', 'Date')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.report.column.file', 'File')}</th>
              <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.report.column.followingMember', 'Following Member')}</th>
              <th className="px-6 py-4 font-medium">{tt('table.description', 'Description')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {reportLoading ? (
              <tr>
                <td colSpan={7} className="px-6 py-10 text-center text-gray-500">{tt('common.loadingGeneric', 'Loading...')}</td>
              </tr>
            ) : filteredReportRows.length > 0 ? filteredReportRows.map((row) => (
              <tr
                key={row.id}
                className="hover:bg-gray-50/60 transition-colors cursor-pointer"
                onClick={() => openReportDrawer(row)}
              >
                <td className="px-6 py-4 text-sm text-gray-700">{row.name || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{reportTypeText(row.type)}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.fileName || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.date || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{row.fileName || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{renderMemberCell(row.followingMember)}</td>
                <td className="px-6 py-4 text-sm text-gray-700">{stripHtml(row.description || '') || '-'}</td>
              </tr>
            )) : (
              <tr>
                <td colSpan={7} className="px-6 py-10 text-center text-gray-500">
                  {tt('hr.assetInventory.report.empty', 'No report records yet.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto flex-1">
      <table className="w-full text-left border-collapse table-fixed">
        <thead>
          <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
            <th className="px-6 py-4 font-medium">{tt('hr.assetInventory.column.name', 'Name')}</th>
            <th className="px-6 py-4 font-medium">{tt('hr.field.type', 'Type')}</th>
            <th className="px-6 py-4 font-medium">{tt('table.description', 'Description')}</th>
            <th className="px-6 py-4 font-medium">{tt('table.updatedAt', 'Updated At')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          <tr>
            <td colSpan={4} className="px-6 py-10 text-center text-gray-500">
              {tt('hr.assetInventory.emptyForTab', 'No records in {tab} yet.').replace('{tab}', activeLabel || '-')}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
};

export default AssetInventoryTabContent;
