import React from 'react';
import { AppWindow, Award, BarChart3, FileText, Monitor, Save, ShoppingCart, Info, Tag, Settings, CreditCard, Users, Key, FileBox, Package, ScrollText, BarChart, CalendarDays } from 'lucide-react';
import StandardDrawer from '../../../uicontrols/StandardDrawer';
import DatePicker from '../../../uicontrols/DatePicker';
import StandardCombox from '../../../uicontrols/StandardCombox';
import MemberMultiSelect from '../../../uicontrols/MemberMultiSelect';
import RichTextEditor from '../../../uicontrols/RichTextEditor';
import FileSelectPreviewCard from '../../../uicontrols/FileSelectPreviewCard';
import StandardFileUploadCard from '../../../uicontrols/StandardFileUploadCard';
import PrivateOssFilePreview, { resolvePrivateOssPreviewUrl } from '../../../uicontrols/PrivateOssFilePreview';
import { getFileName } from '../../../../utils/previewEncryptedFile';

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

interface AssetInventoryDrawersProps {
  tt: (key: string, fallback: string) => string;
  inputStyle: string;
  userId?: string;

  isHardwareDrawerOpen: boolean;
  isHardwareDrawerReadOnly: boolean;
  setIsHardwareDrawerReadOnly: (v: boolean) => void;
  setIsHardwareDrawerOpen: (v: boolean) => void;
  handleSaveHardware: () => void;
  hardwareForm: any;
  setHardwareForm: (updater: any) => void;
  statusText: (status: any) => string;
  assetTypeText: (assetType: any) => string;
  categoryText: (category: any) => string;
  operationSystemText: (os: any) => string;
  chipTypeText: (chipType: any) => string;
  formatCurrencyText: (value: any, currency: any) => string;
  toDisplayHtml: (value: string) => string;
  hardwareStatusOptions: any[];
  hardwareAssetTypeOptions: any[];
  hardwareCategoryOptions: any[];
  hardwareOperationSystemOptions: any[];
  hardwareChipTypeOptions: any[];
  hardwareCurrencyOptions: any[];
  normalizeCurrency: (value: any) => any;
  currencySymbolMap: Record<string, string>;
  toCurrencyInputValue: (value: any) => string;
  members: any[];
  selectedOwnerId: any;

  isSoftwareDrawerOpen: boolean;
  isSoftwareDrawerReadOnly: boolean;
  setIsSoftwareDrawerReadOnly: (v: boolean) => void;
  setIsSoftwareDrawerOpen: (v: boolean) => void;
  handleSaveSoftware: () => void;
  softwareForm: any;
  setSoftwareForm: (updater: any) => void;
  softwareTypeText: (type: any) => string;
  softwareTypeOptions: any[];
  selectedSoftwareOwnerId: any;
  accessHolderNames: (ids: string[]) => string[];

  isCertificateDrawerOpen: boolean;
  isCertificateDrawerReadOnly: boolean;
  setIsCertificateDrawerReadOnly: (v: boolean) => void;
  setIsCertificateDrawerOpen: (v: boolean) => void;
  handleSaveCertificate: () => void;
  certificateForm: any;
  setCertificateForm: (updater: any) => void;
  certificateTypeText: (type: any) => string;
  certificateOwnerEntityText: (ownerEntity: any) => string;
  certificateTypeOptions: any[];
  certificateOwnerEntityOptions: any[];
  certificateUploadFile: File | null;
  setCertificateUploadFile: (file: File | null) => void;
  certificatePreviewFile: any;
  setCertificatePreviewFile: (file: any) => void;
  isParsingCertificateByAi: boolean;

  isPurchaseContractDrawerOpen: boolean;
  isPurchaseContractDrawerReadOnly: boolean;
  setIsPurchaseContractDrawerReadOnly: (v: boolean) => void;
  setIsPurchaseContractDrawerOpen: (v: boolean) => void;
  handleSavePurchaseContract: () => void;
  purchaseContractForm: any;
  setPurchaseContractForm: (updater: any) => void;
  purchaseContractTypeText: (type: any) => string;
  purchaseContractTypeOptions: any[];
  selectedFollowingMemberId: any;
  purchaseContractUploadFile: File | null;
  setPurchaseContractUploadFile: (file: File | null) => void;
  purchaseContractPreviewFile: any;
  setPurchaseContractPreviewFile: (file: any) => void;

  isReportDrawerOpen: boolean;
  isReportDrawerReadOnly: boolean;
  setIsReportDrawerReadOnly: (v: boolean) => void;
  setIsReportDrawerOpen: (v: boolean) => void;
  handleSaveReport: () => void;
  reportForm: any;
  setReportForm: (updater: any) => void;
  reportTypeText: (type: any) => string;
  reportTypeOptions: any[];
  selectedReportFollowingMemberId: any;
  reportUploadFile: File | null;
  setReportUploadFile: (file: File | null) => void;
  reportPreviewFile: any;
  setReportPreviewFile: (file: any) => void;
}

const AssetInventoryDrawers: React.FC<AssetInventoryDrawersProps> = (props) => {
  const {
    tt,
    inputStyle,
    userId,
    isHardwareDrawerOpen,
    isHardwareDrawerReadOnly,
    setIsHardwareDrawerReadOnly,
    setIsHardwareDrawerOpen,
    handleSaveHardware,
    hardwareForm,
    setHardwareForm,
    statusText,
    assetTypeText,
    categoryText,
    operationSystemText,
    chipTypeText,
    formatCurrencyText,
    toDisplayHtml,
    hardwareStatusOptions,
    hardwareAssetTypeOptions,
    hardwareCategoryOptions,
    hardwareOperationSystemOptions,
    hardwareChipTypeOptions,
    hardwareCurrencyOptions,
    normalizeCurrency,
    currencySymbolMap,
    toCurrencyInputValue,
    members,
    selectedOwnerId,
    isSoftwareDrawerOpen,
    isSoftwareDrawerReadOnly,
    setIsSoftwareDrawerReadOnly,
    setIsSoftwareDrawerOpen,
    handleSaveSoftware,
    softwareForm,
    setSoftwareForm,
    softwareTypeText,
    softwareTypeOptions,
    selectedSoftwareOwnerId,
    accessHolderNames,
    isCertificateDrawerOpen,
    isCertificateDrawerReadOnly,
    setIsCertificateDrawerReadOnly,
    setIsCertificateDrawerOpen,
    handleSaveCertificate,
    certificateForm,
    setCertificateForm,
    certificateTypeText,
    certificateOwnerEntityText,
    certificateTypeOptions,
    certificateOwnerEntityOptions,
    certificateUploadFile,
    setCertificateUploadFile,
    certificatePreviewFile,
    setCertificatePreviewFile,
    isParsingCertificateByAi,
    isPurchaseContractDrawerOpen,
    isPurchaseContractDrawerReadOnly,
    setIsPurchaseContractDrawerReadOnly,
    setIsPurchaseContractDrawerOpen,
    handleSavePurchaseContract,
    purchaseContractForm,
    setPurchaseContractForm,
    purchaseContractTypeText,
    purchaseContractTypeOptions,
    selectedFollowingMemberId,
    purchaseContractUploadFile,
    setPurchaseContractUploadFile,
    purchaseContractPreviewFile,
    setPurchaseContractPreviewFile,
    isReportDrawerOpen,
    isReportDrawerReadOnly,
    setIsReportDrawerReadOnly,
    setIsReportDrawerOpen,
    handleSaveReport,
    reportForm,
    setReportForm,
    reportTypeText,
    reportTypeOptions,
    selectedReportFollowingMemberId,
    reportUploadFile,
    setReportUploadFile,
    reportPreviewFile,
    setReportPreviewFile
  } = props;
  const fileFallbackName = tt('hr.assetInventory.common.fileFallback', 'file');
  const costInputPlaceholder = tt('hr.assetInventory.common.costPlaceholder', '0.00');
  const memberOptions = members.map((member) => ({
    value: String(member.id),
    label: member.name || String(member.id)
  }));
  const resolveMemberNameById = (selectedId: string) =>
    members.find((member) => String(member.id) === selectedId)?.name || '';
  const normalizedHardwareCategory = String(hardwareForm.category || '').toUpperCase();
  const isDisplayerCategory = normalizedHardwareCategory === 'DISPLAYER';
  const showAccountPasswordFields = normalizedHardwareCategory === 'LAPTOP' || normalizedHardwareCategory === 'MOBILE_PHONE';
  const requiredMark = <span className="text-red-500 ml-0.5">*</span>;
  const hardwareCategoryIcon = (category: string) => {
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
  const renderHardwareCategoryLabel = (category: string) => `${hardwareCategoryIcon(category)} ${categoryText(category as any)}`;
  const certificateTypeIcon = (type: string) => {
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
  const renderCertificateTypeLabel = (type: string) => `${certificateTypeIcon(type)} ${certificateTypeText(type as any)}`;
  const isSoftwareCopyrightCertificate = certificateForm.type === 'SOFTWARE_COPYRIGHT';
  const isAiParsableCertificateType = certificateForm.type === 'SOFTWARE_COPYRIGHT' || certificateForm.type === 'PATENT';

  return (
    <>
      <StandardDrawer
        isOpen={isHardwareDrawerOpen}
        onClose={() => {
          setIsHardwareDrawerReadOnly(true);
          setIsHardwareDrawerOpen(false);
        }}
        title={tt('hr.assetInventory.hardware.drawer.title', 'Hardware Record')}
        subtitle={tt('hr.assetInventory.tab.hardware', 'Hardware')}
        widthClass="w-full md:w-[880px]"
        readOnly={isHardwareDrawerReadOnly}
        readOnlyStyleMode="overview-form"
        onEdit={() => setIsHardwareDrawerReadOnly(false)}
        editLabel={tt('common.edit', 'Edit')}
        footerRightActions={[
          {
            id: 'hardware-cancel',
            label: isHardwareDrawerReadOnly ? tt('common.close', 'Close') : tt('common.cancel', 'Cancel'),
            onClick: () => {
              setIsHardwareDrawerReadOnly(true);
              setIsHardwareDrawerOpen(false);
            },
            variant: 'secondary'
          },
          ...(!isHardwareDrawerReadOnly ? [{
            id: 'hardware-save',
            label: tt('common.save', 'Save'),
            icon: <Save size={16} />,
            onClick: handleSaveHardware,
            variant: 'primary' as const
          }] : [])
        ]}
      >
        {isHardwareDrawerReadOnly ? (
          <div className="space-y-6">
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                  <Monitor size={14} />
                </span>
                <span>{tt('hr.assetInventory.tab.hardware', 'Hardware')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.column.name', 'Name')}</div><div className="text-sm text-gray-900 mt-1">{hardwareForm.name || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.hardware.column.no', 'No.')}</div><div className="text-sm text-gray-900 mt-1">{hardwareForm.no || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('table.status', 'Status')}</div><div className="text-sm text-gray-900 mt-1">{statusText(hardwareForm.status)}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.hardware.column.assetType', 'Asset Type')}</div><div className="text-sm text-gray-900 mt-1">{assetTypeText(hardwareForm.assetType)}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.field.category', 'Category')}</div><div className="text-sm text-gray-900 mt-1">{categoryText(hardwareForm.category)}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.column.model', 'Model')}</div><div className="text-sm text-gray-900 mt-1">{hardwareForm.model || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.column.color', 'Color')}</div><div className="text-sm text-gray-900 mt-1">{hardwareForm.color || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.hardware.column.screenSize', 'Screen Size')}</div><div className="text-sm text-gray-900 mt-1">{hardwareForm.screenSize || '-'}</div></div>
                {!isDisplayerCategory && (
                  <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.hardware.column.operationSystem', 'Operation System')}</div><div className="text-sm text-gray-900 mt-1">{operationSystemText(hardwareForm.operationSystem)}</div></div>
                )}
                {!isDisplayerCategory && (
                  <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.hardware.column.chipType', 'Chip Type')}</div><div className="text-sm text-gray-900 mt-1">{chipTypeText(hardwareForm.chipType)}</div></div>
                )}
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.hardware.column.purchaseDate', 'Purchase Date')}</div><div className="text-sm text-gray-900 mt-1">{hardwareForm.purchaseDate || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.hardware.column.cost', 'Cost')}</div><div className="text-sm text-gray-900 mt-1">{formatCurrencyText(hardwareForm.cost, hardwareForm.costCurrency)}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.field.owner', 'Owner')}</div><div className="text-sm text-gray-900 mt-1">{hardwareForm.owner || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.field.location', 'Location')}</div><div className="text-sm text-gray-900 mt-1">{hardwareForm.location || '-'}</div></div>
                {showAccountPasswordFields && (
                  <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.hardware.column.account', 'Account')}</div><div className="text-sm text-gray-900 mt-1">{hardwareForm.account || '-'}</div></div>
                )}
                {showAccountPasswordFields && (
                  <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.hardware.column.password', 'Password')}</div><div className="text-sm text-gray-900 mt-1">{hardwareForm.password || '-'}</div></div>
                )}
                <div className="md:col-span-2">
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('table.notes', 'Notes')}</div>
                  <div className="text-sm text-gray-900 mt-1 prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: toDisplayHtml(hardwareForm.notes) }} />
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Basic Info Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <Info size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>{tt('hr.assetInventory.hardware.section.basicInfo', 'Basic Information')}</span>
            </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('hr.assetInventory.column.name', 'Name')}{requiredMark}</label><input className={inputStyle} value={hardwareForm.name} onChange={(e) => setHardwareForm((prev: any) => ({ ...prev, name: e.target.value }))} /></div>
                <div><label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('hr.assetInventory.hardware.column.no', 'No.')}{requiredMark}</label><input className={inputStyle} value={hardwareForm.no} onChange={(e) => setHardwareForm((prev: any) => ({ ...prev, no: e.target.value }))} /></div>
              </div>
            </div>

            {/* Classification Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <Tag size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>{tt('hr.assetInventory.hardware.section.classification', 'Classification')}</span>
            </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('table.status', 'Status')}{requiredMark}</label><select className={inputStyle} value={hardwareForm.status} onChange={(e) => setHardwareForm((prev: any) => ({ ...prev, status: e.target.value }))}>{hardwareStatusOptions.map((option) => <option key={option.id} value={option.id}>{tt(option.key, option.fallback)}</option>)}</select></div>
                <div><label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('hr.assetInventory.hardware.column.assetType', 'Asset Type')}{requiredMark}</label><select className={inputStyle} value={hardwareForm.assetType} onChange={(e) => setHardwareForm((prev: any) => ({ ...prev, assetType: e.target.value }))}>{hardwareAssetTypeOptions.map((option) => <option key={option.id} value={option.id}>{tt(option.key, option.fallback)}</option>)}</select></div>
                <div className="md:col-span-2"><label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('hr.field.category', 'Category')}{requiredMark}</label><select className={inputStyle} value={hardwareForm.category} onChange={(e) => setHardwareForm((prev: any) => ({ ...prev, category: e.target.value }))}>{hardwareCategoryOptions.map((option) => <option key={option.id} value={option.id}>{renderHardwareCategoryLabel(option.id)}</option>)}</select></div>
              </div>
            </div>

            {/* Specifications Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <Settings size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>{tt('hr.assetInventory.hardware.section.specifications', 'Specifications')}</span>
            </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('hr.assetInventory.column.model', 'Model')}</label><input className={inputStyle} value={hardwareForm.model} onChange={(e) => setHardwareForm((prev: any) => ({ ...prev, model: e.target.value }))} /></div>
                <div><label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('hr.assetInventory.column.color', 'Color')}</label><input className={inputStyle} value={hardwareForm.color} onChange={(e) => setHardwareForm((prev: any) => ({ ...prev, color: e.target.value }))} /></div>
                <div><label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('hr.assetInventory.hardware.column.screenSize', 'Screen Size')}</label><input className={inputStyle} value={hardwareForm.screenSize} onChange={(e) => setHardwareForm((prev: any) => ({ ...prev, screenSize: e.target.value }))} /></div>
                {!isDisplayerCategory && <div><label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('hr.assetInventory.hardware.column.operationSystem', 'Operation System')}</label><select className={inputStyle} value={hardwareForm.operationSystem} onChange={(e) => setHardwareForm((prev: any) => ({ ...prev, operationSystem: e.target.value }))}>{hardwareOperationSystemOptions.map((option) => <option key={option.id} value={option.id}>{tt(option.key, option.fallback)}</option>)}</select></div>}
                {!isDisplayerCategory && <div><label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('hr.assetInventory.hardware.column.chipType', 'Chip Type')}</label><select className={inputStyle} value={hardwareForm.chipType} onChange={(e) => setHardwareForm((prev: any) => ({ ...prev, chipType: e.target.value }))}><option value="">{tt('common.none', 'None')}</option>{hardwareChipTypeOptions.map((option) => <option key={option.id} value={option.id}>{tt(option.key, option.fallback)}</option>)}</select></div>}
              </div>
            </div>

            {/* Purchase Info Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <CreditCard size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>{tt('hr.assetInventory.hardware.section.purchaseInfo', 'Purchase Information')}</span>
            </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <DatePicker label={tt('hr.assetInventory.hardware.column.purchaseDate', 'Purchase Date')} value={hardwareForm.purchaseDate} onChange={(value) => setHardwareForm((prev: any) => ({ ...prev, purchaseDate: value }))} className="w-full" />
                <div>
                  <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('hr.assetInventory.hardware.column.cost', 'Cost')}</label>
                  <div className="flex items-center gap-2">
                    <select className={`${inputStyle} max-w-[140px]`} value={hardwareForm.costCurrency} onChange={(e) => setHardwareForm((prev: any) => ({ ...prev, costCurrency: normalizeCurrency(e.target.value) }))}>
                      {hardwareCurrencyOptions.map((option) => <option key={option.id} value={option.id}>{tt(option.key, option.fallback)}</option>)}
                    </select>
                    <div className="relative flex-1">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm">{currencySymbolMap[hardwareForm.costCurrency]}</span>
                      <input className={`${inputStyle} pl-8`} value={hardwareForm.cost} onChange={(e) => setHardwareForm((prev: any) => ({ ...prev, cost: e.target.value.replace(/[^\d.,-]/g, '') }))} onBlur={() => setHardwareForm((prev: any) => ({ ...prev, cost: toCurrencyInputValue(prev.cost) }))} placeholder={costInputPlaceholder} />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Assignment Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <Users size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>{tt('hr.assetInventory.hardware.section.assignment', 'Assignment')}</span>
            </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('hr.field.owner', 'Owner')}</label>
                  <StandardCombox
                    options={memberOptions}
                    value={String(selectedOwnerId || '')}
                    onChange={(selectedId) => {
                      const selectedMemberName = resolveMemberNameById(String(selectedId || ''));
                      setHardwareForm((prev: any) => ({ ...prev, owner: selectedMemberName }));
                    }}
                    placeholder={tt('common.search.members', 'Search members')}
                    className="w-full"
                  />
                </div>
                <div><label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('hr.field.location', 'Location')}</label><input className={inputStyle} value={hardwareForm.location} onChange={(e) => setHardwareForm((prev: any) => ({ ...prev, location: e.target.value }))} /></div>
              </div>
            </div>

            {/* Account Info Card - Conditional */}
            {showAccountPasswordFields && (
              <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <Key size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>{tt('hr.assetInventory.hardware.section.accountInfo', 'Account Information')}</span>
            </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div><label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('hr.assetInventory.hardware.column.account', 'Account')}</label><input className={inputStyle} value={hardwareForm.account} onChange={(e) => setHardwareForm((prev: any) => ({ ...prev, account: e.target.value }))} /></div>
                  <div><label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{tt('hr.assetInventory.hardware.column.password', 'Password')}</label><input className={inputStyle} value={hardwareForm.password} onChange={(e) => setHardwareForm((prev: any) => ({ ...prev, password: e.target.value }))} /></div>
                </div>
              </div>
            )}

            {/* Notes Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <FileBox size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>{tt('table.notes', 'Notes')}</span>
            </h3>
              <RichTextEditor value={hardwareForm.notes} onChange={(value) => setHardwareForm((prev: any) => ({ ...prev, notes: value }))} placeholder={tt('table.notes', 'Notes')} className="min-h-[120px]" />
            </div>
          </div>
        )}
      </StandardDrawer>

      {/* Software drawer */}
      <StandardDrawer
        isOpen={isSoftwareDrawerOpen}
        onClose={() => { setIsSoftwareDrawerReadOnly(true); setIsSoftwareDrawerOpen(false); }}
        title={tt('hr.assetInventory.software.drawer.title', 'Software Record')}
        subtitle={tt('hr.assetInventory.tab.software', 'Software')}
        headerIcon={<div className="bg-white/20 p-2 rounded-lg"><Monitor size={20} className="text-white" /></div>}
        widthClass="w-full md:w-[880px]"
        readOnly={isSoftwareDrawerReadOnly}
        readOnlyStyleMode="overview-form"
        onEdit={() => setIsSoftwareDrawerReadOnly(false)}
        editLabel={tt('common.edit', 'Edit')}
        footerRightActions={[
          { id: 'software-cancel', label: isSoftwareDrawerReadOnly ? tt('common.close', 'Close') : tt('common.cancel', 'Cancel'), onClick: () => { setIsSoftwareDrawerReadOnly(true); setIsSoftwareDrawerOpen(false); }, variant: 'secondary' },
          ...(!isSoftwareDrawerReadOnly ? [{ id: 'software-save', label: tt('common.save', 'Save'), icon: <Save size={16} />, onClick: handleSaveSoftware, variant: 'primary' as const }] : [])
        ]}
      >
        {isSoftwareDrawerReadOnly ? (
          <div className="space-y-6">
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                  <AppWindow size={14} />
                </span>
                <span>{tt('hr.assetInventory.tab.software', 'Software')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.column.name', 'Name')}</div><div className="text-sm text-gray-900 mt-1">{softwareForm.name || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.field.type', 'Type')}</div><div className="text-sm text-gray-900 mt-1">{softwareTypeText(softwareForm.type)}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.column.website', 'Website')}</div><div className="text-sm text-gray-900 mt-1">{softwareForm.website || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.software.column.purchaseDate', 'Purchase Date')}</div><div className="text-sm text-gray-900 mt-1">{softwareForm.purchaseDate || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.software.column.cost', 'Cost')}</div><div className="text-sm text-gray-900 mt-1">{formatCurrencyText(softwareForm.cost, softwareForm.costCurrency)}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.software.column.expirationDate', 'Expiration Date')}</div><div className="text-sm text-gray-900 mt-1">{softwareForm.expirationDate || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.software.column.account', 'Account')}</div><div className="text-sm text-gray-900 mt-1">{softwareForm.account || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.software.column.password', 'Password')}</div><div className="text-sm text-gray-900 mt-1">{softwareForm.password || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.field.owner', 'Owner')}</div><div className="text-sm text-gray-900 mt-1">{softwareForm.owner || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.software.column.accessHolders', 'Access Holders')}</div><div className="text-sm text-gray-900 mt-1">{accessHolderNames(softwareForm.accessHolderIds).join(', ') || '-'}</div></div>
                <div className="md:col-span-2"><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.software.column.usageDescription', 'Usage Description')}</div><div className="text-sm text-gray-900 mt-1 prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: toDisplayHtml(softwareForm.usageDescription) }} /></div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Basic Info Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <Info size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>Basic Information</span>
            </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className="text-xs font-medium text-gray-500">{tt('hr.assetInventory.column.name', 'Name')}</label><input className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" value={softwareForm.name} onChange={(e) => setSoftwareForm((prev: any) => ({ ...prev, name: e.target.value }))} /></div>
                <div><label className="text-xs font-medium text-gray-500">{tt('hr.field.type', 'Type')}</label><select className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none" value={softwareForm.type} onChange={(e) => setSoftwareForm((prev: any) => ({ ...prev, type: e.target.value }))}>{softwareTypeOptions.map((option) => <option key={option.id} value={option.id}>{tt(option.key, option.fallback)}</option>)}</select></div>
                <div className="md:col-span-2"><label className="text-xs font-medium text-gray-500">{tt('hr.assetInventory.column.website', 'Website')}</label><input className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" value={softwareForm.website} onChange={(e) => setSoftwareForm((prev: any) => ({ ...prev, website: e.target.value }))} /></div>
              </div>
            </div>

            {/* Purchase Info Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <CreditCard size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>Purchase Information</span>
            </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <DatePicker label={tt('hr.assetInventory.software.column.purchaseDate', 'Purchase Date')} value={softwareForm.purchaseDate} onChange={(value) => setSoftwareForm((prev: any) => ({ ...prev, purchaseDate: value }))} className="w-full" />
                <DatePicker label={tt('hr.assetInventory.software.column.expirationDate', 'Expiration Date')} value={softwareForm.expirationDate} onChange={(value) => setSoftwareForm((prev: any) => ({ ...prev, expirationDate: value }))} className="w-full" />
                <div className="md:col-span-2">
                  <label className="text-xs font-medium text-gray-500">{tt('hr.assetInventory.software.column.cost', 'Cost')}</label>
                  <div className="flex items-center gap-2 mt-1">
                    <select className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none max-w-[140px]" value={softwareForm.costCurrency} onChange={(e) => setSoftwareForm((prev: any) => ({ ...prev, costCurrency: normalizeCurrency(e.target.value) }))}>{hardwareCurrencyOptions.map((option) => <option key={option.id} value={option.id}>{tt(option.key, option.fallback)}</option>)}</select>
                    <div className="relative flex-1"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm">{currencySymbolMap[softwareForm.costCurrency]}</span><input className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none pl-8" value={softwareForm.cost} onChange={(e) => setSoftwareForm((prev: any) => ({ ...prev, cost: e.target.value.replace(/[^\d.,-]/g, '') }))} onBlur={() => setSoftwareForm((prev: any) => ({ ...prev, cost: toCurrencyInputValue(prev.cost) }))} placeholder={costInputPlaceholder} /></div>
                  </div>
                </div>
              </div>
            </div>

            {/* Account Credentials Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <Key size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>Account Credentials</span>
            </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className="text-xs font-medium text-gray-500">{tt('hr.assetInventory.software.column.account', 'Account')}</label><input className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" value={softwareForm.account} onChange={(e) => setSoftwareForm((prev: any) => ({ ...prev, account: e.target.value }))} /></div>
                <div><label className="text-xs font-medium text-gray-500">{tt('hr.assetInventory.software.column.password', 'Password')}</label><input className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" value={softwareForm.password} onChange={(e) => setSoftwareForm((prev: any) => ({ ...prev, password: e.target.value }))} /></div>
              </div>
            </div>

            {/* Access Control Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <Users size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>Access Control</span>
            </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className="text-xs font-medium text-gray-500">{tt('hr.field.owner', 'Owner')}</label><StandardCombox options={memberOptions} value={String(selectedSoftwareOwnerId || '')} onChange={(selectedId) => { const selectedMemberName = resolveMemberNameById(String(selectedId || '')); setSoftwareForm((prev: any) => ({ ...prev, owner: selectedMemberName })); }} placeholder={tt('common.search.members', 'Search members')} className="mt-1 w-full" /></div>
                <div className="md:col-span-2"><label className="text-xs font-medium text-gray-500">{tt('hr.assetInventory.software.column.accessHolders', 'Access Holders')}</label><MemberMultiSelect members={members as any} selectedIds={softwareForm.accessHolderIds} onChange={(ids) => setSoftwareForm((prev: any) => ({ ...prev, accessHolderIds: ids.map((item) => String(item)) }))} placeholder={tt('hr.assetInventory.software.accessHolder.placeholder', 'Select access holders')} className="mt-1 w-full" /></div>
              </div>
            </div>

            {/* Usage Description Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <FileBox size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>{tt('hr.assetInventory.software.column.usageDescription', 'Usage Description')}</span>
            </h3>
              <RichTextEditor value={softwareForm.usageDescription} onChange={(value) => setSoftwareForm((prev: any) => ({ ...prev, usageDescription: value }))} placeholder={tt('hr.assetInventory.software.column.usageDescription', 'Usage Description')} className="min-h-[120px]" />
            </div>
          </div>
        )}
      </StandardDrawer>

      <StandardDrawer
        isOpen={isCertificateDrawerOpen}
        onClose={() => { setIsCertificateDrawerReadOnly(true); setIsCertificateDrawerOpen(false); }}
        title={tt('hr.assetInventory.certificate.drawer.title', 'Certificate Record')}
        subtitle={tt('hr.assetInventory.tab.certificate', 'Certificate')}
        headerIcon={<div className="bg-white/20 p-2 rounded-lg"><Award size={20} className="text-white" /></div>}
        widthClass="w-full md:w-[880px]"
        readOnly={isCertificateDrawerReadOnly}
        readOnlyStyleMode="overview-form"
        onEdit={() => setIsCertificateDrawerReadOnly(false)}
        editLabel={tt('common.edit', 'Edit')}
        footerRightActions={[
          { id: 'certificate-cancel', label: isCertificateDrawerReadOnly ? tt('common.close', 'Close') : tt('common.cancel', 'Cancel'), onClick: () => { setIsCertificateDrawerReadOnly(true); setIsCertificateDrawerOpen(false); }, variant: 'secondary' },
          ...(!isCertificateDrawerReadOnly ? [{ id: 'certificate-save', label: tt('common.save', 'Save'), icon: <Save size={16} />, onClick: handleSaveCertificate, variant: 'primary' as const }] : [])
        ]}
      >
        {isCertificateDrawerReadOnly ? (
          <div className="space-y-6">
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                  <Award size={14} />
                </span>
                <span>{tt('hr.assetInventory.tab.certificate', 'Certificate')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.column.name', 'Name')}</div><div className="text-sm text-gray-900 mt-1">{certificateForm.name || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.field.type', 'Type')}</div><div className="text-sm text-gray-900 mt-1">{renderCertificateTypeLabel(certificateForm.type)}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.certificate.column.ownerEntity', 'Owner Entity')}</div><div className="text-sm text-gray-900 mt-1">{certificateOwnerEntityText(certificateForm.ownerEntity)}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.certificate.column.certifiedDate', 'Certified Date')}</div><div className="text-sm text-gray-900 mt-1">{certificateForm.certifiedDate || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.certificate.column.effectiveDate', 'Effective Date')}</div><div className="text-sm text-gray-900 mt-1">{certificateForm.effectiveDate || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.certificate.column.certificateNo', 'Certificate Number')}</div><div className="text-sm text-gray-900 mt-1">{certificateForm.certificateNo || '-'}</div></div>
                {isSoftwareCopyrightCertificate && (
                  <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.certificate.column.registerNumber', 'Register Number')}</div><div className="text-sm text-gray-900 mt-1">{certificateForm.registerNumber || '-'}</div></div>
                )}
                <div className="md:col-span-2">
                  <StandardFileUploadCard
                    label={tt('hr.assetInventory.certificate.column.originalFile', 'Original File')}
                    promptText={tt('common.selectFile', 'Select File')}
                    helperText={tt('hr.assetInventory.certificate.file.description', 'Upload and preview the original certificate file from OSS')}
                    selectedFile={null}
                    disabled
                    persistedFiles={certificateForm.originalFileUrl || certificateForm.originalFilePath ? [{
                      id: 'certificate-original-file',
                      name: decodeDisplayFileName(certificateForm.originalFileName) || getFileName(certificateForm.originalFilePath || certificateForm.originalFileUrl) || fileFallbackName,
                      onPreview: () => {
                        const previewUrl = resolvePrivateOssPreviewUrl({ fileUrl: certificateForm.originalFileUrl, filePath: certificateForm.originalFilePath }, String(userId || ''));
                        if (!previewUrl) return;
                        setCertificatePreviewFile({ url: previewUrl, name: decodeDisplayFileName(certificateForm.originalFileName) || getFileName(certificateForm.originalFilePath || certificateForm.originalFileUrl) || fileFallbackName, type: '' });
                      },
                      hint: tt('common.current', 'Current')
                    }] : []}
                    previewButtonLabel={tt('common.preview', 'Preview')}
                    selectedHintLabel={tt('common.selected', 'Selected')}
                    emptyStateLabel={tt('hr.assetInventory.certificate.file.empty', 'No file uploaded')}
                    listTitle={tt('hr.assetInventory.certificate.column.originalFile', 'Original File')}
                  />
                </div>
                <div className="md:col-span-2"><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('table.notes', 'Notes')}</div><div className="text-sm text-gray-900 mt-1 prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: toDisplayHtml(certificateForm.notes) }} /></div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Certificate Details Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <Info size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>Certificate Details</span>
            </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className="text-xs font-medium text-gray-500">{tt('hr.assetInventory.column.name', 'Name')}</label><input className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" value={certificateForm.name} onChange={(e) => setCertificateForm((prev: any) => ({ ...prev, name: e.target.value }))} /></div>
                <div><label className="text-xs font-medium text-gray-500">{tt('hr.field.type', 'Type')}</label><select className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none" value={certificateForm.type} onChange={(e) => setCertificateForm((prev: any) => ({ ...prev, type: e.target.value, registerNumber: e.target.value === 'SOFTWARE_COPYRIGHT' ? prev.registerNumber : '' }))}>{certificateTypeOptions.map((option) => <option key={option.id} value={option.id}>{renderCertificateTypeLabel(option.id)}</option>)}</select></div>
                <div><label className="text-xs font-medium text-gray-500">{tt('hr.assetInventory.certificate.column.ownerEntity', 'Owner Entity')}</label><select className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none" value={certificateForm.ownerEntity} onChange={(e) => setCertificateForm((prev: any) => ({ ...prev, ownerEntity: e.target.value }))}>{certificateOwnerEntityOptions.map((option) => <option key={option.id} value={option.id}>{tt(option.key, option.fallback)}</option>)}</select></div>
                <div><label className="text-xs font-medium text-gray-500">{tt('hr.assetInventory.certificate.column.certificateNo', 'Certificate Number')}</label><input className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" value={certificateForm.certificateNo} onChange={(e) => setCertificateForm((prev: any) => ({ ...prev, certificateNo: e.target.value }))} /></div>
                {isSoftwareCopyrightCertificate && (
                  <div className="md:col-span-2"><label className="text-xs font-medium text-gray-500">{tt('hr.assetInventory.certificate.column.registerNumber', 'Register Number')}</label><input className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" value={certificateForm.registerNumber || ''} onChange={(e) => setCertificateForm((prev: any) => ({ ...prev, registerNumber: e.target.value }))} /></div>
                )}
              </div>
            </div>

            {/* Certificate Dates Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <CalendarDays size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>Certificate Dates</span>
            </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <DatePicker label={tt('hr.assetInventory.certificate.column.certifiedDate', 'Certified Date')} value={certificateForm.certifiedDate} onChange={(value) => setCertificateForm((prev: any) => ({ ...prev, certifiedDate: value }))} className="w-full" />
                <DatePicker label={tt('hr.assetInventory.certificate.column.effectiveDate', 'Effective Date')} value={certificateForm.effectiveDate} onChange={(value) => setCertificateForm((prev: any) => ({ ...prev, effectiveDate: value }))} className="w-full" />
              </div>
            </div>

            {/* Certificate File Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <FileBox size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>{tt('hr.assetInventory.certificate.column.originalFile', 'Certificate File')}</span>
            </h3>
              <StandardFileUploadCard
                label=""
                promptText={tt('common.selectFile', 'Select File')}
                helperText={isAiParsableCertificateType && isParsingCertificateByAi
                  ? tt('hr.assetInventory.certificate.ai.parsing', 'Parsing...')
                  : tt('hr.assetInventory.certificate.file.description', 'Upload and preview the original certificate file from OSS')}
                statusBadgeText={isAiParsableCertificateType && isParsingCertificateByAi
                  ? tt('hr.assetInventory.certificate.ai.badge', 'AI Parsing')
                  : ''}
                selectedFile={certificateUploadFile}
                onFileChange={setCertificateUploadFile}
                disabled={isAiParsableCertificateType && isParsingCertificateByAi}
                persistedFiles={certificateForm.originalFileUrl || certificateForm.originalFilePath ? [{
                  id: 'certificate-original-file-edit',
                  name: decodeDisplayFileName(certificateForm.originalFileName) || getFileName(certificateForm.originalFilePath || certificateForm.originalFileUrl) || fileFallbackName,
                  onPreview: () => {
                    const previewUrl = resolvePrivateOssPreviewUrl({ fileUrl: certificateForm.originalFileUrl, filePath: certificateForm.originalFilePath }, String(userId || ''));
                    if (!previewUrl) return;
                    setCertificatePreviewFile({ url: previewUrl, name: decodeDisplayFileName(certificateForm.originalFileName) || getFileName(certificateForm.originalFilePath || certificateForm.originalFileUrl) || fileFallbackName, type: '' });
                  },
                  hint: tt('common.current', 'Current')
                }] : []}
                previewButtonLabel={tt('common.preview', 'Preview')}
                selectedHintLabel={tt('common.selected', 'Selected')}
                emptyStateLabel={tt('hr.assetInventory.certificate.file.empty', 'No file uploaded')}
                listTitle={tt('hr.assetInventory.certificate.column.originalFile', 'Original File')}
              />
            </div>

            {/* Notes Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                <FileBox size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
                <span>{tt('table.notes', 'Notes')}</span>
              </h3>
              <RichTextEditor value={certificateForm.notes} onChange={(value) => setCertificateForm((prev: any) => ({ ...prev, notes: value }))} placeholder={tt('table.notes', 'Notes')} className="min-h-[120px]" />
            </div>
          </div>
        )}
      </StandardDrawer>

      <StandardDrawer
        isOpen={isPurchaseContractDrawerOpen}
        onClose={() => { setIsPurchaseContractDrawerReadOnly(true); setIsPurchaseContractDrawerOpen(false); }}
        title={tt('hr.assetInventory.purchaseContract.drawer.title', 'Purchase Contract Record')}
        subtitle={tt('hr.assetInventory.tab.purchaseContract', 'Purchase Contract')}
        headerIcon={<div className="bg-white/20 p-2 rounded-lg"><ShoppingCart size={20} className="text-white" /></div>}
        widthClass="w-full md:w-[880px]"
        readOnly={isPurchaseContractDrawerReadOnly}
        readOnlyStyleMode="overview-form"
        onEdit={() => setIsPurchaseContractDrawerReadOnly(false)}
        editLabel={tt('common.edit', 'Edit')}
        footerRightActions={[
          { id: 'purchase-contract-cancel', label: isPurchaseContractDrawerReadOnly ? tt('common.close', 'Close') : tt('common.cancel', 'Cancel'), onClick: () => { setIsPurchaseContractDrawerReadOnly(true); setIsPurchaseContractDrawerOpen(false); }, variant: 'secondary' },
          ...(!isPurchaseContractDrawerReadOnly ? [{ id: 'purchase-contract-save', label: tt('common.save', 'Save'), icon: <Save size={16} />, onClick: handleSavePurchaseContract, variant: 'primary' as const }] : [])
        ]}
      >
        {isPurchaseContractDrawerReadOnly ? (
          <div className="space-y-6">
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                  <ShoppingCart size={14} />
                </span>
                <span>{tt('hr.assetInventory.tab.purchaseContract', 'Purchase Contract')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.purchaseContract.column.sellerName', 'Seller Name')}</div><div className="text-sm text-gray-900 mt-1">{purchaseContractForm.sellerName || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.field.type', 'Type')}</div><div className="text-sm text-gray-900 mt-1">{purchaseContractTypeText(purchaseContractForm.type)}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.purchaseContract.column.startDate', 'Start Date')}</div><div className="text-sm text-gray-900 mt-1">{purchaseContractForm.startDate || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.purchaseContract.column.endDate', 'End Date')}</div><div className="text-sm text-gray-900 mt-1">{purchaseContractForm.endDate || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.purchaseContract.column.cost', 'Cost')}</div><div className="text-sm text-gray-900 mt-1">{formatCurrencyText(purchaseContractForm.cost, purchaseContractForm.costCurrency)}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.purchaseContract.column.requirementFulfilled', 'Requirement Fulfilled')}</div><div className="text-sm text-gray-900 mt-1">{purchaseContractForm.requirementFulfilled ? tt('common.yes', 'Yes') : tt('common.no', 'No')}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.purchaseContract.column.followingMember', 'Following Member')}</div><div className="text-sm text-gray-900 mt-1">{purchaseContractForm.followingMember || '-'}</div></div>
                <div className="md:col-span-2">
                  <FileSelectPreviewCard
                    title={tt('hr.assetInventory.purchaseContract.column.contractFile', 'Contract File')}
                    description={tt('hr.assetInventory.purchaseContract.file.description', 'Upload and preview the purchase contract file from OSS')}
                    selectedFiles={[]}
                    persistedFiles={purchaseContractForm.contractFileUrl || purchaseContractForm.contractFilePath ? [{
                      id: 'purchase-contract-file',
                      name: purchaseContractForm.contractFileName || getFileName(purchaseContractForm.contractFilePath || purchaseContractForm.contractFileUrl) || fileFallbackName,
                      onPreview: () => {
                        const previewUrl = resolvePrivateOssPreviewUrl({ fileUrl: purchaseContractForm.contractFileUrl, filePath: purchaseContractForm.contractFilePath }, String(userId || ''));
                        if (!previewUrl) return;
                        setPurchaseContractPreviewFile({ url: previewUrl, name: purchaseContractForm.contractFileName || getFileName(purchaseContractForm.contractFilePath || purchaseContractForm.contractFileUrl) || fileFallbackName, type: '' });
                      },
                      hint: tt('common.current', 'Current')
                    }] : []}
                    multiple={false}
                    disabled
                    selectButtonLabel={tt('common.selectFile', 'Select File')}
                    previewButtonLabel={tt('common.preview', 'Preview')}
                    selectedHintLabel={tt('common.selected', 'Selected')}
                    emptyStateLabel={tt('hr.assetInventory.purchaseContract.file.empty', 'No file uploaded')}
                    onSelectFiles={() => {}}
                  />
                </div>
                <div className="md:col-span-2"><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('table.notes', 'Notes')}</div><div className="text-sm text-gray-900 mt-1 prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: toDisplayHtml(purchaseContractForm.notes) }} /></div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Contract Details Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <Info size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>Contract Details</span>
            </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className="text-xs font-medium text-gray-500">{tt('hr.assetInventory.purchaseContract.column.sellerName', 'Seller Name')}</label><input className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" value={purchaseContractForm.sellerName} onChange={(e) => setPurchaseContractForm((prev: any) => ({ ...prev, sellerName: e.target.value }))} /></div>
                <div><label className="text-xs font-medium text-gray-500">{tt('hr.field.type', 'Type')}</label><select className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none" value={purchaseContractForm.type} onChange={(e) => setPurchaseContractForm((prev: any) => ({ ...prev, type: e.target.value }))}>{purchaseContractTypeOptions.map((option) => <option key={option.id} value={option.id}>{tt(option.key, option.fallback)}</option>)}</select></div>
                <div><label className="text-xs font-medium text-gray-500">{tt('hr.assetInventory.purchaseContract.column.requirementFulfilled', 'Requirement Fulfilled')}</label><select className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none" value={purchaseContractForm.requirementFulfilled ? 'YES' : 'NO'} onChange={(e) => setPurchaseContractForm((prev: any) => ({ ...prev, requirementFulfilled: e.target.value === 'YES' }))}><option value="YES">{tt('common.yes', 'Yes')}</option><option value="NO">{tt('common.no', 'No')}</option></select></div>
                <div><label className="text-xs font-medium text-gray-500">{tt('hr.assetInventory.purchaseContract.column.followingMember', 'Following Member')}</label><StandardCombox options={memberOptions} value={String(selectedFollowingMemberId || '')} onChange={(selectedId) => { const selectedMemberName = resolveMemberNameById(String(selectedId || '')); setPurchaseContractForm((prev: any) => ({ ...prev, followingMember: selectedMemberName })); }} placeholder={tt('common.search.members', 'Search members')} className="mt-1 w-full" /></div>
              </div>
            </div>

            {/* Contract Dates & Cost Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <CreditCard size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>Dates & Cost</span>
            </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <DatePicker label={tt('hr.assetInventory.purchaseContract.column.startDate', 'Start Date')} value={purchaseContractForm.startDate} onChange={(value) => setPurchaseContractForm((prev: any) => ({ ...prev, startDate: value }))} className="w-full" />
                <DatePicker label={tt('hr.assetInventory.purchaseContract.column.endDate', 'End Date')} value={purchaseContractForm.endDate} onChange={(value) => setPurchaseContractForm((prev: any) => ({ ...prev, endDate: value }))} className="w-full" />
                <div className="md:col-span-2">
                  <label className="text-xs font-medium text-gray-500">{tt('hr.assetInventory.purchaseContract.column.cost', 'Cost')}</label>
                  <div className="flex items-center gap-2 mt-1">
                    <select className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none max-w-[140px]" value={purchaseContractForm.costCurrency} onChange={(e) => setPurchaseContractForm((prev: any) => ({ ...prev, costCurrency: normalizeCurrency(e.target.value) }))}>
                      {hardwareCurrencyOptions.map((option) => <option key={option.id} value={option.id}>{tt(option.key, option.fallback)}</option>)}
                    </select>
                    <div className="relative flex-1"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm">{currencySymbolMap[purchaseContractForm.costCurrency]}</span><input className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none pl-8" value={purchaseContractForm.cost} onChange={(e) => setPurchaseContractForm((prev: any) => ({ ...prev, cost: e.target.value.replace(/[^\d.,-]/g, '') }))} onBlur={() => setPurchaseContractForm((prev: any) => ({ ...prev, cost: toCurrencyInputValue(prev.cost) }))} placeholder={costInputPlaceholder} /></div>
                  </div>
                </div>
              </div>
            </div>

            {/* Contract File Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <ScrollText size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>{tt('hr.assetInventory.purchaseContract.column.contractFile', 'Contract File')}</span>
            </h3>
              <FileSelectPreviewCard
                title=""
                description={tt('hr.assetInventory.purchaseContract.file.description', 'Upload and preview the purchase contract file from OSS')}
                selectedFiles={purchaseContractUploadFile ? [purchaseContractUploadFile] : []}
                persistedFiles={purchaseContractForm.contractFileUrl || purchaseContractForm.contractFilePath ? [{
                  id: 'purchase-contract-file-edit',
                  name: purchaseContractForm.contractFileName || getFileName(purchaseContractForm.contractFilePath || purchaseContractForm.contractFileUrl) || fileFallbackName,
                  onPreview: () => {
                    const previewUrl = resolvePrivateOssPreviewUrl({ fileUrl: purchaseContractForm.contractFileUrl, filePath: purchaseContractForm.contractFilePath }, String(userId || ''));
                    if (!previewUrl) return;
                    setPurchaseContractPreviewFile({ url: previewUrl, name: purchaseContractForm.contractFileName || getFileName(purchaseContractForm.contractFilePath || purchaseContractForm.contractFileUrl) || fileFallbackName, type: '' });
                  },
                  hint: tt('common.current', 'Current')
                }] : []}
                multiple={false}
                selectButtonLabel={tt('common.selectFile', 'Select File')}
                previewButtonLabel={tt('common.preview', 'Preview')}
                selectedHintLabel={tt('common.selected', 'Selected')}
                emptyStateLabel={tt('hr.assetInventory.purchaseContract.file.empty', 'No file uploaded')}
                onSelectFiles={(files) => setPurchaseContractUploadFile(files[0] || null)}
              />
            </div>

            {/* Notes Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                <FileBox size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
                <span>{tt('table.notes', 'Notes')}</span>
              </h3>
              <RichTextEditor value={purchaseContractForm.notes} onChange={(value) => setPurchaseContractForm((prev: any) => ({ ...prev, notes: value }))} placeholder={tt('table.notes', 'Notes')} className="min-h-[120px]" />
            </div>
          </div>
        )}
      </StandardDrawer>

      <StandardDrawer
        isOpen={isReportDrawerOpen}
        onClose={() => { setIsReportDrawerReadOnly(true); setIsReportDrawerOpen(false); }}
        title={tt('hr.assetInventory.report.drawer.title', 'Report Record')}
        subtitle={tt('hr.assetInventory.tab.reports', 'Reports')}
        headerIcon={<div className="bg-white/20 p-2 rounded-lg"><BarChart3 size={20} className="text-white" /></div>}
        widthClass="w-full md:w-[880px]"
        readOnly={isReportDrawerReadOnly}
        readOnlyStyleMode="overview-form"
        onEdit={() => setIsReportDrawerReadOnly(false)}
        editLabel={tt('common.edit', 'Edit')}
        footerRightActions={[
          { id: 'report-cancel', label: isReportDrawerReadOnly ? tt('common.close', 'Close') : tt('common.cancel', 'Cancel'), onClick: () => { setIsReportDrawerReadOnly(true); setIsReportDrawerOpen(false); }, variant: 'secondary' },
          ...(!isReportDrawerReadOnly ? [{ id: 'report-save', label: tt('common.save', 'Save'), icon: <Save size={16} />, onClick: handleSaveReport, variant: 'primary' as const }] : [])
        ]}
      >
        {isReportDrawerReadOnly ? (
          <div className="space-y-6">
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                  <BarChart size={14} />
                </span>
                <span>{tt('hr.assetInventory.tab.reports', 'Reports')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.column.name', 'Name')}</div><div className="text-sm text-gray-900 mt-1">{reportForm.name || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.field.type', 'Type')}</div><div className="text-sm text-gray-900 mt-1">{reportTypeText(reportForm.type)}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.report.column.fileName', 'File Name')}</div><div className="text-sm text-gray-900 mt-1">{reportForm.fileName || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('table.date', 'Date')}</div><div className="text-sm text-gray-900 mt-1">{reportForm.date || '-'}</div></div>
                <div><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('hr.assetInventory.report.column.followingMember', 'Following Member')}</div><div className="text-sm text-gray-900 mt-1">{reportForm.followingMember || '-'}</div></div>
                <div className="md:col-span-2">
                  <FileSelectPreviewCard
                    title={tt('hr.assetInventory.report.column.file', 'File')}
                    description={tt('hr.assetInventory.report.file.description', 'Upload and preview report file from OSS')}
                    selectedFiles={[]}
                    persistedFiles={reportForm.fileUrl || reportForm.filePath ? [{
                      id: 'report-file',
                      name: reportForm.fileName || getFileName(reportForm.filePath || reportForm.fileUrl) || fileFallbackName,
                      onPreview: () => {
                        const previewUrl = resolvePrivateOssPreviewUrl({ fileUrl: reportForm.fileUrl, filePath: reportForm.filePath }, String(userId || ''));
                        if (!previewUrl) return;
                        setReportPreviewFile({ url: previewUrl, name: reportForm.fileName || getFileName(reportForm.filePath || reportForm.fileUrl) || fileFallbackName, type: '' });
                      },
                      hint: tt('common.current', 'Current')
                    }] : []}
                    multiple={false}
                    disabled
                    selectButtonLabel={tt('common.selectFile', 'Select File')}
                    previewButtonLabel={tt('common.preview', 'Preview')}
                    selectedHintLabel={tt('common.selected', 'Selected')}
                    emptyStateLabel={tt('hr.assetInventory.report.file.empty', 'No file uploaded')}
                    onSelectFiles={() => {}}
                  />
                </div>
                <div className="md:col-span-2"><div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{tt('table.description', 'Description')}</div><div className="text-sm text-gray-900 mt-1 prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: toDisplayHtml(reportForm.description) }} /></div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Report Details Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <Info size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>Report Details</span>
            </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className="text-xs font-medium text-gray-500">{tt('hr.assetInventory.column.name', 'Name')}</label><input className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" value={reportForm.name} onChange={(e) => setReportForm((prev: any) => ({ ...prev, name: e.target.value }))} /></div>
                <div><label className="text-xs font-medium text-gray-500">{tt('hr.field.type', 'Type')}</label><select className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none" value={reportForm.type} onChange={(e) => setReportForm((prev: any) => ({ ...prev, type: e.target.value }))}>{reportTypeOptions.map((option) => <option key={option.id} value={option.id}>{tt(option.key, option.fallback)}</option>)}</select></div>
                <div><label className="text-xs font-medium text-gray-500">{tt('hr.assetInventory.report.column.fileName', 'File Name')}</label><input className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none" value={reportForm.fileName} onChange={(e) => setReportForm((prev: any) => ({ ...prev, fileName: e.target.value }))} /></div>
                <DatePicker label={tt('table.date', 'Date')} value={reportForm.date} onChange={(value) => setReportForm((prev: any) => ({ ...prev, date: value }))} className="w-full" />
                <div className="md:col-span-2"><label className="text-xs font-medium text-gray-500">{tt('hr.assetInventory.report.column.followingMember', 'Following Member')}</label><StandardCombox options={memberOptions} value={String(selectedReportFollowingMemberId || '')} onChange={(selectedId) => { const selectedMemberName = resolveMemberNameById(String(selectedId || '')); setReportForm((prev: any) => ({ ...prev, followingMember: selectedMemberName })); }} placeholder={tt('common.search.members', 'Search members')} className="mt-1 w-full" /></div>
              </div>
            </div>

            {/* Report File Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <FileBox size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>{tt('hr.assetInventory.report.column.file', 'Report File')}</span>
            </h3>
              <FileSelectPreviewCard
                title=""
                description={tt('hr.assetInventory.report.file.description', 'Upload and preview report file from OSS')}
                selectedFiles={reportUploadFile ? [reportUploadFile] : []}
                persistedFiles={reportForm.fileUrl || reportForm.filePath ? [{
                  id: 'report-file-edit',
                  name: reportForm.fileName || getFileName(reportForm.filePath || reportForm.fileUrl) || fileFallbackName,
                  onPreview: () => {
                    const previewUrl = resolvePrivateOssPreviewUrl({ fileUrl: reportForm.fileUrl, filePath: reportForm.filePath }, String(userId || ''));
                    if (!previewUrl) return;
                    setReportPreviewFile({ url: previewUrl, name: reportForm.fileName || getFileName(reportForm.filePath || reportForm.fileUrl) || fileFallbackName, type: '' });
                  },
                  hint: tt('common.current', 'Current')
                }] : []}
                multiple={false}
                selectButtonLabel={tt('common.selectFile', 'Select File')}
                previewButtonLabel={tt('common.preview', 'Preview')}
                selectedHintLabel={tt('common.selected', 'Selected')}
                emptyStateLabel={tt('hr.assetInventory.report.file.empty', 'No file uploaded')}
                onSelectFiles={(files) => setReportUploadFile(files[0] || null)}
              />
            </div>

            {/* Description Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <BarChart size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>{tt('table.description', 'Description')}</span>
            </h3>
              <RichTextEditor value={reportForm.description} onChange={(value) => setReportForm((prev: any) => ({ ...prev, description: value }))} placeholder={tt('table.description', 'Description')} className="min-h-[120px]" />
            </div>
          </div>
        )}
      </StandardDrawer>

      <PrivateOssFilePreview file={certificatePreviewFile} onClose={() => setCertificatePreviewFile(null)} />
      <PrivateOssFilePreview file={purchaseContractPreviewFile} onClose={() => setPurchaseContractPreviewFile(null)} />
      <PrivateOssFilePreview file={reportPreviewFile} onClose={() => setReportPreviewFile(null)} />
    </>
  );
};

export default AssetInventoryDrawers;
