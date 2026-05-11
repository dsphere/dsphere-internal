import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileCheck, FileSpreadsheet, FileText, Laptop, Plus, ShieldCheck, Sparkles } from 'lucide-react';
import StandardCardList from '../../uicontrols/StandardCardList';
import { api } from '../../../services/api';
import { reportUsage } from '../../../utils/reportUsage';
import { formatCurrency } from '../../../utils/formatters';
import { MemberSimpleDirectoryMember } from '../../../types';
import { useAuth } from '../../../contexts/useAuth';
import { getAuthHeaders } from '../../../utils/auth';
import { resolvePrivateOssPreviewUrl } from '../../uicontrols/PrivateOssFilePreview';
import AssetInventoryTabContent from './asset-inventory/AssetInventoryTabContent';
import AssetInventoryDrawers from './asset-inventory/AssetInventoryDrawers';
import AiCertificateUploadModal, { AiParsedCertificateItem } from './asset-inventory/AiCertificateUploadModal';
import HardwareExcelUploadModal, { HardwareExcelImportPayload } from './asset-inventory/HardwareExcelUploadModal';

type AssetInventoryTab = 'HARDWARE' | 'SOFTWARE' | 'CERTIFICATE' | 'PURCHASE_CONTRACT' | 'REPORTS';
type HardwareStatus = 'IN_USE' | 'SOLD' | 'UNUSED' | 'FOR_SALE' | 'SCRAP';
type HardwareAssetType = 'FIXED_ASSET' | 'CONSUMABLE';
type HardwareCurrency = 'CNY' | 'USD' | 'EUR';
type SoftwareType = 'SERVICE' | 'SOFTWARE';
type CertificateType = 'IDENTITY' | 'PATENT' | 'SOFTWARE_COPYRIGHT' | 'AUTHENTICATION' | 'GOVERNMENT';
type CertificateOwnerEntity = 'DSPHERE' | 'WEBSPHERE' | 'DSPHERE_LIMITED_PARTNERSHIP';
type PurchaseContractType =
  | 'RENT'
  | 'AGENCY_ACCOUNTING'
  | 'FINANCIAL_SUBSIDY'
  | 'LEGAL'
  | 'COUNSEL'
  | 'PRODUCT_DESIGN'
  | 'TRADEMARK_SERVICE'
  | 'PATENT_SERVICE'
  | 'SECURITY_CERTIFICATE_APPLICATION_SERVICE';
type ReportType = 'RECEIVED' | 'SEND_OUT';
type HardwareOperationSystem = 'WINDOWS' | 'MAC' | 'LINUX' | 'ANDROID' | 'IOS';
type HardwareChipType =
  | 'INTEL'
  | 'ARMS'
  | 'APPLE_M1'
  | 'APPLE_M2'
  | 'APPLE_M3'
  | 'APPLE_M4'
  | 'APPLE_M5'
  | 'APPLE_M6'
  | 'APPLE_M7';
type HardwareCategory =
  | 'LAPTOP'
  | 'DISPLAYER'
  | 'MAINFRAME_BOX'
  | 'MOUSE'
  | 'MOBILE_PHONE'
  | 'DOCKING_STATION'
  | 'HARDDISK'
  | 'PRINTER'
  | 'PAPER_SHREDDER'
  | 'TV_SET'
  | 'SERVER'
  | 'ROUTER'
  | 'BALER';

interface AssetInventorySectionProps {
  tt: (key: string, fallback: string) => string;
  showNotification: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

interface HardwareRecord {
  id: string;
  name: string;
  no: string;
  status: HardwareStatus;
  assetType: HardwareAssetType;
  category: HardwareCategory;
  model: string;
  color: string;
  screenSize: string;
  operationSystem: HardwareOperationSystem | '';
  chipType: HardwareChipType | '';
  costCurrency: HardwareCurrency;
  purchaseDate: string;
  cost: string;
  owner: string;
  location: string;
  account: string;
  password: string;
  notes: string;
}

interface SoftwareRecord {
  id: string;
  name: string;
  type: SoftwareType;
  website: string;
  purchaseDate: string;
  costCurrency: HardwareCurrency;
  cost: string;
  expirationDate: string;
  account: string;
  password: string;
  usageDescription: string;
  owner: string;
  accessHolderIds: string[];
}

interface CertificateRecord {
  id: string;
  name: string;
  type: CertificateType;
  ownerEntity: CertificateOwnerEntity;
  certifiedDate: string;
  effectiveDate: string;
  certificateNo: string;
  registerNumber: string;
  originalFileName: string;
  originalFileUrl: string;
  originalFilePath: string;
  notes: string;
}

interface PurchaseContractRecord {
  id: string;
  sellerName: string;
  type: PurchaseContractType;
  startDate: string;
  endDate: string;
  costCurrency: HardwareCurrency;
  cost: string;
  requirementFulfilled: boolean;
  contractFileName: string;
  contractFileUrl: string;
  contractFilePath: string;
  followingMember: string;
  notes: string;
}

interface ReportRecord {
  id: string;
  name: string;
  type: ReportType;
  fileName: string;
  date: string;
  fileUrl: string;
  filePath: string;
  followingMember: string;
  description: string;
}

const tabOptions: Array<{ id: AssetInventoryTab; key: string; fallback: string }> = [
  { id: 'HARDWARE', key: 'hr.assetInventory.tab.hardware', fallback: 'Hardware' },
  { id: 'SOFTWARE', key: 'hr.assetInventory.tab.software', fallback: 'Software' },
  { id: 'CERTIFICATE', key: 'hr.assetInventory.tab.certificate', fallback: 'Certificate' },
  { id: 'PURCHASE_CONTRACT', key: 'hr.assetInventory.tab.purchaseContract', fallback: 'Purchase Contract' },
  { id: 'REPORTS', key: 'hr.assetInventory.tab.reports', fallback: 'Reports' }
];

const tabIconMap: Record<AssetInventoryTab, React.ReactNode> = {
  HARDWARE: <Laptop size={16} />,
  SOFTWARE: <FileSpreadsheet size={16} />,
  CERTIFICATE: <ShieldCheck size={16} />,
  PURCHASE_CONTRACT: <FileText size={16} />,
  REPORTS: <FileCheck size={16} />
};

const hardwareStatusOptions: Array<{ id: HardwareStatus; key: string; fallback: string }> = [
  { id: 'IN_USE', key: 'hr.assetInventory.hardware.status.inUse', fallback: 'In Use' },
  { id: 'SOLD', key: 'hr.assetInventory.hardware.status.sold', fallback: 'Sold' },
  { id: 'UNUSED', key: 'hr.assetInventory.hardware.status.unused', fallback: 'Unused' },
  { id: 'FOR_SALE', key: 'hr.assetInventory.hardware.status.forSale', fallback: 'For Sale' },
  { id: 'SCRAP', key: 'hr.assetInventory.hardware.status.scrap', fallback: 'Scrap' }
];

const hardwareAssetTypeOptions: Array<{ id: HardwareAssetType; key: string; fallback: string }> = [
  { id: 'FIXED_ASSET', key: 'hr.assetInventory.hardware.assetType.fixedAsset', fallback: 'Fixed Asset' },
  { id: 'CONSUMABLE', key: 'hr.assetInventory.hardware.assetType.consumable', fallback: 'Consumable' }
];

const hardwareCategoryOptions: Array<{ id: HardwareCategory; key: string; fallback: string }> = [
  { id: 'LAPTOP', key: 'hr.assetInventory.hardware.category.laptop', fallback: 'Laptop' },
  { id: 'DISPLAYER', key: 'hr.assetInventory.hardware.category.displayer', fallback: 'Displayer' },
  { id: 'MAINFRAME_BOX', key: 'hr.assetInventory.hardware.category.mainframeBox', fallback: 'Mainframe Box' },
  { id: 'MOUSE', key: 'hr.assetInventory.hardware.category.mouse', fallback: 'Mouse' },
  { id: 'MOBILE_PHONE', key: 'hr.assetInventory.hardware.category.mobilePhone', fallback: 'Mobile Phone' },
  { id: 'DOCKING_STATION', key: 'hr.assetInventory.hardware.category.dockingStation', fallback: 'Docking Station' },
  { id: 'HARDDISK', key: 'hr.assetInventory.hardware.category.harddisk', fallback: 'Harddisk' },
  { id: 'PRINTER', key: 'hr.assetInventory.hardware.category.printer', fallback: 'Printer' },
  { id: 'PAPER_SHREDDER', key: 'hr.assetInventory.hardware.category.paperShredder', fallback: 'Paper Shredder' },
  { id: 'TV_SET', key: 'hr.assetInventory.hardware.category.tvSet', fallback: 'TV Set' },
  { id: 'SERVER', key: 'hr.assetInventory.hardware.category.server', fallback: 'Server' },
  { id: 'ROUTER', key: 'hr.assetInventory.hardware.category.router', fallback: 'Router' },
  { id: 'BALER', key: 'hr.assetInventory.hardware.category.baler', fallback: 'Baler' }
];

const hardwareOperationSystemOptions: Array<{ id: HardwareOperationSystem; key: string; fallback: string }> = [
  { id: 'WINDOWS', key: 'hr.assetInventory.hardware.os.windows', fallback: 'Windows' },
  { id: 'MAC', key: 'hr.assetInventory.hardware.os.mac', fallback: 'Mac' },
  { id: 'LINUX', key: 'hr.assetInventory.hardware.os.linux', fallback: 'Linux' },
  { id: 'ANDROID', key: 'hr.assetInventory.hardware.os.android', fallback: 'Android' },
  { id: 'IOS', key: 'hr.assetInventory.hardware.os.ios', fallback: 'iOS' }
];

const hardwareChipTypeOptions: Array<{ id: HardwareChipType; key: string; fallback: string }> = [
  { id: 'INTEL', key: 'hr.assetInventory.hardware.chipType.intel', fallback: 'Intel' },
  { id: 'ARMS', key: 'hr.assetInventory.hardware.chipType.arms', fallback: 'Arms' },
  { id: 'APPLE_M1', key: 'hr.assetInventory.hardware.chipType.appleM1', fallback: 'APPLE M1' },
  { id: 'APPLE_M2', key: 'hr.assetInventory.hardware.chipType.appleM2', fallback: 'APPLE M2' },
  { id: 'APPLE_M3', key: 'hr.assetInventory.hardware.chipType.appleM3', fallback: 'APPLE M3' },
  { id: 'APPLE_M4', key: 'hr.assetInventory.hardware.chipType.appleM4', fallback: 'APPLE M4' },
  { id: 'APPLE_M5', key: 'hr.assetInventory.hardware.chipType.appleM5', fallback: 'APPLE M5' },
  { id: 'APPLE_M6', key: 'hr.assetInventory.hardware.chipType.appleM6', fallback: 'APPLE M6' },
  { id: 'APPLE_M7', key: 'hr.assetInventory.hardware.chipType.appleM7', fallback: 'APPLE M7' }
];

const hardwareCurrencyOptions: Array<{ id: HardwareCurrency; key: string; fallback: string }> = [
  { id: 'CNY', key: 'hr.assetInventory.hardware.currency.cny', fallback: 'RMB (CNY)' },
  { id: 'USD', key: 'hr.assetInventory.hardware.currency.usd', fallback: 'USD' },
  { id: 'EUR', key: 'hr.assetInventory.hardware.currency.eur', fallback: 'EUR' }
];

const softwareTypeOptions: Array<{ id: SoftwareType; key: string; fallback: string }> = [
  { id: 'SERVICE', key: 'hr.assetInventory.software.type.service', fallback: 'Service' },
  { id: 'SOFTWARE', key: 'hr.assetInventory.software.type.software', fallback: 'Software' }
];

const certificateTypeOptions: Array<{ id: CertificateType; key: string; fallback: string }> = [
  { id: 'IDENTITY', key: 'hr.assetInventory.certificate.type.identity', fallback: 'Identity' },
  { id: 'PATENT', key: 'hr.assetInventory.certificate.type.patent', fallback: 'Patent' },
  { id: 'SOFTWARE_COPYRIGHT', key: 'hr.assetInventory.certificate.type.softwareCopyright', fallback: 'Software Copyright' },
  { id: 'AUTHENTICATION', key: 'hr.assetInventory.certificate.type.authentication', fallback: 'Authentication' },
  { id: 'GOVERNMENT', key: 'hr.assetInventory.certificate.type.government', fallback: 'Government' }
];

const certificateOwnerEntityOptions: Array<{ id: CertificateOwnerEntity; key: string; fallback: string }> = [
  { id: 'DSPHERE', key: 'hr.assetInventory.certificate.ownerEntity.dsphere', fallback: 'DSPHERE' },
  { id: 'WEBSPHERE', key: 'hr.assetInventory.certificate.ownerEntity.websphere', fallback: 'websphere' },
  { id: 'DSPHERE_LIMITED_PARTNERSHIP', key: 'hr.assetInventory.certificate.ownerEntity.dsphereLimitedPartnership', fallback: 'dsphere limited partnership' }
];

const purchaseContractTypeOptions: Array<{ id: PurchaseContractType; key: string; fallback: string }> = [
  { id: 'RENT', key: 'hr.assetInventory.purchaseContract.type.rent', fallback: 'Rent' },
  { id: 'AGENCY_ACCOUNTING', key: 'hr.assetInventory.purchaseContract.type.agencyAccounting', fallback: 'Agency Accounting' },
  { id: 'FINANCIAL_SUBSIDY', key: 'hr.assetInventory.purchaseContract.type.financialSubsidy', fallback: 'Financial Subsidy' },
  { id: 'LEGAL', key: 'hr.assetInventory.purchaseContract.type.legal', fallback: 'Legal' },
  { id: 'COUNSEL', key: 'hr.assetInventory.purchaseContract.type.counsel', fallback: 'Counsel' },
  { id: 'PRODUCT_DESIGN', key: 'hr.assetInventory.purchaseContract.type.productDesign', fallback: 'Product Design' },
  { id: 'TRADEMARK_SERVICE', key: 'hr.assetInventory.purchaseContract.type.trademarkService', fallback: 'Trademark Service' },
  { id: 'PATENT_SERVICE', key: 'hr.assetInventory.purchaseContract.type.patentService', fallback: 'Patent Service' },
  { id: 'SECURITY_CERTIFICATE_APPLICATION_SERVICE', key: 'hr.assetInventory.purchaseContract.type.securityCertificateApplicationService', fallback: 'Security Certificate Application Service' }
];

const reportTypeOptions: Array<{ id: ReportType; key: string; fallback: string }> = [
  { id: 'RECEIVED', key: 'hr.assetInventory.report.type.received', fallback: 'Received' },
  { id: 'SEND_OUT', key: 'hr.assetInventory.report.type.sendOut', fallback: 'Send Out' }
];

const defaultHardwareData: HardwareRecord[] = [
  {
    id: 'hw-1',
    name: 'ThinkPad X1 Carbon',
    no: 'HW-2026-001',
    status: 'IN_USE',
    assetType: 'FIXED_ASSET',
    category: 'LAPTOP',
    model: 'Gen 12',
    color: 'Black',
    screenSize: '14"',
    operationSystem: 'WINDOWS',
    chipType: 'INTEL',
    costCurrency: 'CNY',
    purchaseDate: '2026-01-09',
    cost: '12999',
    owner: 'Demo User',
    location: 'Shanghai Office',
    account: 'demo.user',
    password: 'Pass@123',
    notes: 'Assigned to engineering'
  }
];

const createEmptyHardwareForm = (): HardwareRecord => ({
  id: '',
  name: '',
  no: '',
  status: 'IN_USE',
  assetType: 'FIXED_ASSET',
  category: 'LAPTOP',
  model: '',
  color: '',
  screenSize: '',
  operationSystem: 'WINDOWS',
  chipType: '',
  costCurrency: 'CNY',
  purchaseDate: '',
  cost: '',
  owner: '',
  location: '',
  account: '',
  password: '',
  notes: ''
});

const createEmptySoftwareForm = (): SoftwareRecord => ({
  id: '',
  name: '',
  type: 'SOFTWARE',
  website: '',
  purchaseDate: '',
  costCurrency: 'CNY',
  cost: '',
  expirationDate: '',
  account: '',
  password: '',
  usageDescription: '',
  owner: '',
  accessHolderIds: []
});

const createEmptyCertificateForm = (): CertificateRecord => ({
  id: '',
  name: '',
  type: 'IDENTITY',
  ownerEntity: 'DSPHERE',
  certifiedDate: '',
  effectiveDate: '',
  certificateNo: '',
  registerNumber: '',
  originalFileName: '',
  originalFileUrl: '',
  originalFilePath: '',
  notes: ''
});

const createEmptyPurchaseContractForm = (): PurchaseContractRecord => ({
  id: '',
  sellerName: '',
  type: 'RENT',
  startDate: '',
  endDate: '',
  costCurrency: 'CNY',
  cost: '',
  requirementFulfilled: false,
  contractFileName: '',
  contractFileUrl: '',
  contractFilePath: '',
  followingMember: '',
  notes: ''
});

const createEmptyReportForm = (): ReportRecord => ({
  id: '',
  name: '',
  type: 'RECEIVED',
  fileName: '',
  date: '',
  fileUrl: '',
  filePath: '',
  followingMember: '',
  description: ''
});

const parseCurrencyInput = (value: string | number | null | undefined): number | null => {
  if (value == null) return null;
  const normalized = String(value).replace(/,/g, '').trim();
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};

const toCurrencyInputValue = (value: string | number | null | undefined): string => {
  const parsed = parseCurrencyInput(value);
  return parsed == null ? '' : formatCurrency(parsed);
};

const currencySymbolMap: Record<HardwareCurrency, string> = {
  CNY: '¥',
  USD: '$',
  EUR: '€'
};

const formatCurrencyText = (value: string | number | null | undefined, currency: HardwareCurrency = 'CNY'): string => {
  const parsed = parseCurrencyInput(value);
  const symbol = currencySymbolMap[currency] || '¥';
  return parsed == null ? '-' : `${symbol}${formatCurrency(parsed)}`;
};

const stripHtml = (value: string): string => value.replace(/<[^>]*>/g, '').trim();

const escapeHtml = (value: string): string => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const toDisplayHtml = (value: string): string => {
  const raw = String(value || '').trim();
  if (!raw) return '<p>-</p>';
  if (/<[a-z][\s\S]*>/i.test(raw)) return raw;
  return `<p>${escapeHtml(raw).replace(/\n/g, '<br/>')}</p>`;
};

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

const toDefaultName = (fileName: string): string => String(fileName || '').replace(/\.[^/.]+$/, '').trim();
const isAiParsableCertificateType = (type: CertificateType) => type === 'SOFTWARE_COPYRIGHT' || type === 'PATENT';

const normalizeOperationSystem = (value: unknown): HardwareOperationSystem | '' => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const upper = raw.toUpperCase();
  if (hardwareOperationSystemOptions.some((item) => item.id === upper)) return upper as HardwareOperationSystem;
  if (upper.includes('WINDOWS')) return 'WINDOWS';
  if (upper.includes('MAC')) return 'MAC';
  if (upper.includes('LINUX')) return 'LINUX';
  if (upper.includes('ANDROID')) return 'ANDROID';
  if (upper.includes('IOS')) return 'IOS';
  return '';
};

const normalizeChipType = (value: unknown): HardwareChipType | '' => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const normalized = raw.toUpperCase().replace(/\s+/g, '_');
  return hardwareChipTypeOptions.some((item) => item.id === normalized)
    ? (normalized as HardwareChipType)
    : '';
};

const normalizeCurrency = (value: unknown): HardwareCurrency => {
  const raw = String(value || 'CNY').trim().toUpperCase();
  return raw === 'USD' || raw === 'EUR' ? raw : 'CNY';
};

const AssetInventorySection: React.FC<AssetInventorySectionProps> = ({ tt, showNotification }) => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<AssetInventoryTab>('HARDWARE');
  const [searchValue, setSearchValue] = useState('');
  const [hardwareStatusFilter, setHardwareStatusFilter] = useState<string[]>([]);
  const [hardwareAssetTypeFilter, setHardwareAssetTypeFilter] = useState<string[]>([]);
  const [hardwareCategoryFilter, setHardwareCategoryFilter] = useState<string[]>([]);
  const [hardwareOwnerFilter, setHardwareOwnerFilter] = useState<string[]>([]);
  const [hardwareRows, setHardwareRows] = useState<HardwareRecord[]>(defaultHardwareData);
  const [softwareRows, setSoftwareRows] = useState<SoftwareRecord[]>([]);
  const [certificateRows, setCertificateRows] = useState<CertificateRecord[]>([]);
  const [purchaseContractRows, setPurchaseContractRows] = useState<PurchaseContractRecord[]>([]);
  const [reportRows, setReportRows] = useState<ReportRecord[]>([]);
  const [members, setMembers] = useState<MemberSimpleDirectoryMember[]>([]);
  const [hardwareLoading, setHardwareLoading] = useState(false);
  const [softwareLoading, setSoftwareLoading] = useState(false);
  const [certificateLoading, setCertificateLoading] = useState(false);
  const [purchaseContractLoading, setPurchaseContractLoading] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [isHardwareDrawerOpen, setIsHardwareDrawerOpen] = useState(false);
  const [isHardwareDrawerReadOnly, setIsHardwareDrawerReadOnly] = useState(true);
  const [isSoftwareDrawerOpen, setIsSoftwareDrawerOpen] = useState(false);
  const [isSoftwareDrawerReadOnly, setIsSoftwareDrawerReadOnly] = useState(true);
  const [isCertificateDrawerOpen, setIsCertificateDrawerOpen] = useState(false);
  const [isCertificateDrawerReadOnly, setIsCertificateDrawerReadOnly] = useState(true);
  const [isPurchaseContractDrawerOpen, setIsPurchaseContractDrawerOpen] = useState(false);
  const [isPurchaseContractDrawerReadOnly, setIsPurchaseContractDrawerReadOnly] = useState(true);
  const [isReportDrawerOpen, setIsReportDrawerOpen] = useState(false);
  const [isReportDrawerReadOnly, setIsReportDrawerReadOnly] = useState(true);
  const [editingHardwareId, setEditingHardwareId] = useState<string>('');
  const [editingSoftwareId, setEditingSoftwareId] = useState<string>('');
  const [editingCertificateId, setEditingCertificateId] = useState<string>('');
  const [editingPurchaseContractId, setEditingPurchaseContractId] = useState<string>('');
  const [editingReportId, setEditingReportId] = useState<string>('');
  const [hardwareForm, setHardwareForm] = useState<HardwareRecord>(createEmptyHardwareForm());
  const [softwareForm, setSoftwareForm] = useState<SoftwareRecord>(createEmptySoftwareForm());
  const [certificateForm, setCertificateForm] = useState<CertificateRecord>(createEmptyCertificateForm());
  const [purchaseContractForm, setPurchaseContractForm] = useState<PurchaseContractRecord>(createEmptyPurchaseContractForm());
  const [reportForm, setReportForm] = useState<ReportRecord>(createEmptyReportForm());
  const [certificateUploadFile, setCertificateUploadFile] = useState<File | null>(null);
  const [certificatePreviewFile, setCertificatePreviewFile] = useState<{ url: string; name: string; type?: string } | null>(null);
  const [isParsingCertificateByAi, setIsParsingCertificateByAi] = useState(false);
  const [lastAutoParsedCertificateFileKey, setLastAutoParsedCertificateFileKey] = useState('');
  const [isAiCertificateUploadModalOpen, setIsAiCertificateUploadModalOpen] = useState(false);
  const [selectedCertificateIds, setSelectedCertificateIds] = useState<string[]>([]);
  const [purchaseContractUploadFile, setPurchaseContractUploadFile] = useState<File | null>(null);
  const [purchaseContractPreviewFile, setPurchaseContractPreviewFile] = useState<{ url: string; name: string; type?: string } | null>(null);
  const [reportUploadFile, setReportUploadFile] = useState<File | null>(null);
  const [reportPreviewFile, setReportPreviewFile] = useState<{ url: string; name: string; type?: string } | null>(null);
  const [isHardwareExcelUploadModalOpen, setIsHardwareExcelUploadModalOpen] = useState(false);

  const activeLabel = useMemo(() => {
    const matched = tabOptions.find((tab) => tab.id === activeTab);
    if (!matched) return '';
    return tt(matched.key, matched.fallback);
  }, [activeTab, tt]);

  const cardTabs = useMemo(
    () => tabOptions.map((tab) => ({
      id: tab.id,
      label: tt(tab.key, tab.fallback),
      icon: tabIconMap[tab.id]
    })),
    [tt]
  );

  const inputStyle = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500';
  const openHardwareDrawer = (row: HardwareRecord) => {
    setEditingHardwareId(row.id);
    setHardwareForm(row);
    setIsHardwareDrawerReadOnly(true);
    setIsHardwareDrawerOpen(true);
  };
  const openCreateHardwareDrawer = () => {
    setEditingHardwareId('');
    setHardwareForm(createEmptyHardwareForm());
    setIsHardwareDrawerReadOnly(false);
    setIsHardwareDrawerOpen(true);
  };
  const handleSaveHardware = async () => {
    const payload = {
      name: hardwareForm.name,
      no: hardwareForm.no,
      status: hardwareForm.status,
      assetType: hardwareForm.assetType,
      category: hardwareForm.category,
      model: hardwareForm.model,
      color: hardwareForm.color,
      screenSize: hardwareForm.screenSize,
      operationSystem: hardwareForm.operationSystem || null,
      chipType: hardwareForm.chipType || null,
      costCurrency: hardwareForm.costCurrency,
      purchaseDate: hardwareForm.purchaseDate,
      cost: parseCurrencyInput(hardwareForm.cost),
      owner: hardwareForm.owner,
      location: hardwareForm.location,
      account: hardwareForm.account,
      password: hardwareForm.password,
      notes: hardwareForm.notes
    };
    if (editingHardwareId) {
      const updated = await api.updateHRAssetHardware(editingHardwareId, payload);
      reportUsage('HR', 'edit');
      setHardwareRows((prev) => prev.map((row) => (row.id === editingHardwareId ? {
        ...row,
        ...updated
      } : row)));
    } else {
      const created = await api.createHRAssetHardware(payload);
      reportUsage('HR', 'create');
      setHardwareRows((prev) => [{ ...created }, ...prev]);
    }
    setIsHardwareDrawerReadOnly(true);
    setIsHardwareDrawerOpen(false);
  };
  const handleImportHardwareByExcel = async (rows: HardwareExcelImportPayload[]) => {
    const createdRows: HardwareRecord[] = [];
    let failedCount = 0;

    for (const item of rows) {
      try {
        const created = await api.createHRAssetHardware(item);
        reportUsage('HR', 'create');
        createdRows.push({
          ...created,
          cost: toCurrencyInputValue(created.cost)
        });
      } catch {
        failedCount += 1;
      }
    }

    if (createdRows.length > 0) {
      setHardwareRows((prev) => [...createdRows, ...prev]);
    }

    if (createdRows.length > 0 && failedCount === 0) {
      showNotification(
        tt('hr.assetInventory.hardware.import.saveSuccess', 'Imported {count} hardware records')
          .replace('{count}', String(createdRows.length)),
        'success'
      );
      return;
    }

    if (createdRows.length > 0 && failedCount > 0) {
      showNotification(
        tt('hr.assetInventory.hardware.import.savePartial', 'Imported {success} records, {failed} failed')
          .replace('{success}', String(createdRows.length))
          .replace('{failed}', String(failedCount)),
        'warning'
      );
      return;
    }

    throw new Error(tt('hr.assetInventory.hardware.import.saveFailed', 'Failed to import hardware records'));
  };
  const openSoftwareDrawer = (row: SoftwareRecord) => {
    setEditingSoftwareId(row.id);
    setSoftwareForm(row);
    setIsSoftwareDrawerReadOnly(true);
    setIsSoftwareDrawerOpen(true);
  };
  const openCreateSoftwareDrawer = () => {
    setEditingSoftwareId('');
    setSoftwareForm(createEmptySoftwareForm());
    setIsSoftwareDrawerReadOnly(false);
    setIsSoftwareDrawerOpen(true);
  };
  const handleSaveSoftware = async () => {
    const payload = {
      name: softwareForm.name,
      type: softwareForm.type,
      website: softwareForm.website || null,
      purchaseDate: softwareForm.purchaseDate || null,
      costCurrency: softwareForm.costCurrency,
      cost: parseCurrencyInput(softwareForm.cost),
      expirationDate: softwareForm.expirationDate || null,
      account: softwareForm.account || null,
      password: softwareForm.password || '',
      usageDescription: softwareForm.usageDescription || '',
      owner: softwareForm.owner || '',
      accessHolderIds: softwareForm.accessHolderIds
    };
    if (editingSoftwareId) {
      const updated = await api.updateHRAssetSoftware(editingSoftwareId, payload);
      reportUsage('HR', 'edit');
      setSoftwareRows((prev) => prev.map((row) => (row.id === editingSoftwareId ? {
        ...row,
        ...updated,
        cost: toCurrencyInputValue(updated.cost),
        accessHolderIds: Array.isArray(updated.accessHolderIds) ? updated.accessHolderIds.map((item: any) => String(item)) : []
      } : row)));
    } else {
      const created = await api.createHRAssetSoftware(payload);
      reportUsage('HR', 'create');
      setSoftwareRows((prev) => [{
        ...created,
        cost: toCurrencyInputValue(created.cost),
        accessHolderIds: Array.isArray(created.accessHolderIds) ? created.accessHolderIds.map((item: any) => String(item)) : []
      }, ...prev]);
    }
    setIsSoftwareDrawerReadOnly(true);
    setIsSoftwareDrawerOpen(false);
  };
  const openCertificateDrawer = (row: CertificateRecord) => {
    setEditingCertificateId(row.id);
    setCertificateForm(row);
    setCertificateUploadFile(null);
    setLastAutoParsedCertificateFileKey('');
    setIsCertificateDrawerReadOnly(true);
    setIsCertificateDrawerOpen(true);
  };
  const openCreateCertificateDrawer = () => {
    setEditingCertificateId('');
    setCertificateForm(createEmptyCertificateForm());
    setCertificateUploadFile(null);
    setLastAutoParsedCertificateFileKey('');
    setIsCertificateDrawerReadOnly(false);
    setIsCertificateDrawerOpen(true);
  };
  const handleSaveCertificate = async () => {
    let filePayload = {
      originalFileName: certificateForm.originalFileName || '',
      originalFileUrl: certificateForm.originalFileUrl || '',
      originalFilePath: certificateForm.originalFilePath || ''
    };
    if (certificateUploadFile) {
      const uploaded = await api.uploadFile(certificateUploadFile, 'hr-asset-certificates');
      filePayload = {
        // Keep user-facing display name stable (avoid encoded OSS response names)
        originalFileName: String(certificateUploadFile.name || uploaded?.fileName || ''),
        originalFileUrl: String(uploaded?.ossUrl || uploaded?.url || ''),
        originalFilePath: String(uploaded?.filePath || '')
      };
    }
    const payload = {
      name: certificateForm.name,
      type: certificateForm.type,
      ownerEntity: certificateForm.ownerEntity,
      certifiedDate: certificateForm.certifiedDate || null,
      effectiveDate: certificateForm.effectiveDate || null,
      certificateNo: certificateForm.certificateNo || null,
      registerNumber: certificateForm.type === 'SOFTWARE_COPYRIGHT'
        ? (certificateForm.registerNumber || null)
        : null,
      ...filePayload,
      notes: certificateForm.notes || ''
    };
    if (editingCertificateId) {
      const updated = await api.updateHRAssetCertificate(editingCertificateId, payload);
      reportUsage('HR', 'edit');
      setCertificateRows((prev) => prev.map((row) => (row.id === editingCertificateId ? {
        ...row,
        ...updated
      } : row)));
    } else {
      const created = await api.createHRAssetCertificate(payload);
      reportUsage('HR', 'create');
      setCertificateRows((prev) => [{ ...created }, ...prev]);
    }
    setCertificateUploadFile(null);
    setIsCertificateDrawerReadOnly(true);
    setIsCertificateDrawerOpen(false);
  };
  const handleParseCertificateByAi = async () => {
    if (!certificateUploadFile) return;
    if (!isAiParsableCertificateType(certificateForm.type)) return false;
    setIsParsingCertificateByAi(true);
    try {
      const result = await api.parseHRSoftwareCopyrightCertificateFile(certificateUploadFile, certificateForm.type);
      const parsed = result?.parsed || {};
      setCertificateForm((prev) => ({
        ...prev,
        type: (String(parsed?.type || prev.type || 'SOFTWARE_COPYRIGHT') as CertificateType),
        name: String(parsed?.name || prev.name || ''),
        ownerEntity: String(parsed?.ownerEntity || prev.ownerEntity || 'DSPHERE') as CertificateOwnerEntity,
        certifiedDate: String(parsed?.certifiedDate || prev.certifiedDate || ''),
        effectiveDate: String(parsed?.effectiveDate || prev.effectiveDate || ''),
        certificateNo: String(parsed?.certificateNo || prev.certificateNo || ''),
        registerNumber: String(parsed?.registerNumber || prev.registerNumber || '')
      }));
      showNotification(tt('hr.assetInventory.certificate.ai.parseSuccess', 'AI parsing completed successfully'), 'success');
      return true;
    } catch (error: any) {
      showNotification(
        error?.message || tt('hr.assetInventory.certificate.ai.parseFailed', 'AI parsing failed'),
        'error'
      );
      return false;
    } finally {
      setIsParsingCertificateByAi(false);
    }
  };
  const handleAiBatchCreateCertificates = async (items: AiParsedCertificateItem[]) => {
    const selectedItems = items.filter((item) => item.selected);
    if (selectedItems.length === 0) {
      showNotification(tt('hr.assetInventory.certificate.ai.batch.noSelection', 'Please select at least one parsed item to save'), 'warning');
      return;
    }

    const createdRows: CertificateRecord[] = [];
    let failedCount = 0;

    for (const item of selectedItems) {
      try {
        const uploaded = await api.uploadFile(item.file, 'hr-asset-certificates');
        const payload = {
          name: String(item.name || '').trim() || toDefaultName(item.sourceFileName),
          type: item.type,
          ownerEntity: item.ownerEntity,
          certifiedDate: item.certifiedDate || null,
          effectiveDate: item.effectiveDate || null,
          certificateNo: item.certificateNo || null,
          registerNumber: item.type === 'SOFTWARE_COPYRIGHT' ? (item.registerNumber || null) : null,
          originalFileName: String(item.file.name || uploaded?.fileName || ''),
          originalFileUrl: String(uploaded?.ossUrl || uploaded?.url || ''),
          originalFilePath: String(uploaded?.filePath || ''),
          notes: ''
        };
        const created = await api.createHRAssetCertificate(payload);
        reportUsage('HR', 'create');
        createdRows.push({
          id: String(created.id || ''),
          name: String(created.name || ''),
          type: String(created.type || 'SOFTWARE_COPYRIGHT') as CertificateType,
          ownerEntity: String(created.ownerEntity || 'DSPHERE') as CertificateOwnerEntity,
          certifiedDate: String(created.certifiedDate || ''),
          effectiveDate: String(created.effectiveDate || ''),
          certificateNo: String(created.certificateNo || ''),
          registerNumber: String(created.registerNumber || ''),
          originalFileName: decodeDisplayFileName(created.originalFileName || ''),
          originalFileUrl: String(created.originalFileUrl || ''),
          originalFilePath: String(created.originalFilePath || ''),
          notes: String(created.notes || '')
        });
      } catch {
        failedCount += 1;
      }
    }

    if (createdRows.length > 0) {
      setCertificateRows((prev) => [...createdRows, ...prev]);
    }

    if (createdRows.length > 0 && failedCount === 0) {
      showNotification(
        tt('hr.assetInventory.certificate.ai.batch.saveSuccess', 'Saved {count} certificate records')
          .replace('{count}', String(createdRows.length)),
        'success'
      );
      return;
    }

    if (createdRows.length > 0 && failedCount > 0) {
      showNotification(
        tt('hr.assetInventory.certificate.ai.batch.savePartial', 'Saved {success} records, {failed} failed')
          .replace('{success}', String(createdRows.length))
          .replace('{failed}', String(failedCount)),
        'warning'
      );
      return;
    }

    showNotification(tt('hr.assetInventory.certificate.ai.batch.saveFailed', 'Failed to save parsed certificates'), 'error');
  };
  useEffect(() => {
    if (isCertificateDrawerReadOnly) return;
    if (!isAiParsableCertificateType(certificateForm.type)) return;
    if (!certificateUploadFile) return;
    if (isParsingCertificateByAi) return;

    const fileKey = `${certificateUploadFile.name}__${certificateUploadFile.size}__${certificateUploadFile.lastModified}`;
    if (fileKey === lastAutoParsedCertificateFileKey) return;

    setLastAutoParsedCertificateFileKey(fileKey);
    void handleParseCertificateByAi();
  }, [
    certificateUploadFile,
    certificateForm.type,
    isCertificateDrawerReadOnly,
    isParsingCertificateByAi,
    lastAutoParsedCertificateFileKey
  ]);
  const openPurchaseContractDrawer = (row: PurchaseContractRecord) => {
    setEditingPurchaseContractId(row.id);
    setPurchaseContractForm(row);
    setPurchaseContractUploadFile(null);
    setIsPurchaseContractDrawerReadOnly(true);
    setIsPurchaseContractDrawerOpen(true);
  };
  const openCreatePurchaseContractDrawer = () => {
    setEditingPurchaseContractId('');
    setPurchaseContractForm(createEmptyPurchaseContractForm());
    setPurchaseContractUploadFile(null);
    setIsPurchaseContractDrawerReadOnly(false);
    setIsPurchaseContractDrawerOpen(true);
  };
  const handleSavePurchaseContract = async () => {
    let filePayload = {
      contractFileName: purchaseContractForm.contractFileName || '',
      contractFileUrl: purchaseContractForm.contractFileUrl || '',
      contractFilePath: purchaseContractForm.contractFilePath || ''
    };
    if (purchaseContractUploadFile) {
      const uploaded = await api.uploadFile(purchaseContractUploadFile, 'hr-asset-purchase-contracts');
      filePayload = {
        contractFileName: String(uploaded?.fileName || purchaseContractUploadFile.name || ''),
        contractFileUrl: String(uploaded?.ossUrl || uploaded?.url || ''),
        contractFilePath: String(uploaded?.filePath || '')
      };
    }
    const payload = {
      sellerName: purchaseContractForm.sellerName,
      type: purchaseContractForm.type,
      startDate: purchaseContractForm.startDate || null,
      endDate: purchaseContractForm.endDate || null,
      costCurrency: purchaseContractForm.costCurrency,
      cost: parseCurrencyInput(purchaseContractForm.cost),
      requirementFulfilled: purchaseContractForm.requirementFulfilled,
      ...filePayload,
      followingMember: purchaseContractForm.followingMember || '',
      notes: purchaseContractForm.notes || ''
    };
    if (editingPurchaseContractId) {
      const updated = await api.updateHRAssetPurchaseContract(editingPurchaseContractId, payload);
      reportUsage('HR', 'edit');
      setPurchaseContractRows((prev) => prev.map((row) => (row.id === editingPurchaseContractId ? {
        ...row,
        ...updated,
        cost: toCurrencyInputValue(updated.cost)
      } : row)));
    } else {
      const created = await api.createHRAssetPurchaseContract(payload);
      reportUsage('HR', 'create');
      setPurchaseContractRows((prev) => [{
        ...created,
        cost: toCurrencyInputValue(created.cost)
      }, ...prev]);
    }
    setPurchaseContractUploadFile(null);
    setIsPurchaseContractDrawerReadOnly(true);
    setIsPurchaseContractDrawerOpen(false);
  };
  const openReportDrawer = (row: ReportRecord) => {
    setEditingReportId(row.id);
    setReportForm(row);
    setReportUploadFile(null);
    setIsReportDrawerReadOnly(true);
    setIsReportDrawerOpen(true);
  };
  const openCreateReportDrawer = () => {
    setEditingReportId('');
    setReportForm(createEmptyReportForm());
    setReportUploadFile(null);
    setIsReportDrawerReadOnly(false);
    setIsReportDrawerOpen(true);
  };
  const handleSaveReport = async () => {
    let filePayload = {
      fileName: reportForm.fileName || '',
      fileUrl: reportForm.fileUrl || '',
      filePath: reportForm.filePath || ''
    };
    if (reportUploadFile) {
      const uploaded = await api.uploadFile(reportUploadFile, 'hr-asset-reports');
      filePayload = {
        fileName: String(uploaded?.fileName || reportUploadFile.name || ''),
        fileUrl: String(uploaded?.ossUrl || uploaded?.url || ''),
        filePath: String(uploaded?.filePath || '')
      };
    }
    const payload = {
      name: reportForm.name,
      type: reportForm.type,
      date: reportForm.date || null,
      ...filePayload,
      followingMember: reportForm.followingMember || '',
      description: reportForm.description || ''
    };
    if (editingReportId) {
      const updated = await api.updateHRAssetReport(editingReportId, payload);
      reportUsage('HR', 'edit');
      setReportRows((prev) => prev.map((row) => (row.id === editingReportId ? {
        ...row,
        ...updated
      } : row)));
    } else {
      const created = await api.createHRAssetReport(payload);
      reportUsage('HR', 'create');
      setReportRows((prev) => [{ ...created }, ...prev]);
    }
    setReportUploadFile(null);
    setIsReportDrawerReadOnly(true);
    setIsReportDrawerOpen(false);
  };
  const statusText = (status: HardwareStatus) => {
    const match = hardwareStatusOptions.find((item) => item.id === status);
    return match ? tt(match.key, match.fallback) : status;
  };
  const categoryText = (category: HardwareCategory) => {
    const match = hardwareCategoryOptions.find((item) => item.id === category);
    return match ? tt(match.key, match.fallback) : category;
  };
  const assetTypeText = (assetType: HardwareAssetType) => {
    const match = hardwareAssetTypeOptions.find((item) => item.id === assetType);
    return match ? tt(match.key, match.fallback) : assetType;
  };
  const operationSystemText = (operationSystem: HardwareOperationSystem | '') => {
    const match = hardwareOperationSystemOptions.find((item) => item.id === operationSystem);
    return match ? tt(match.key, match.fallback) : (operationSystem || '-');
  };
  const chipTypeText = (chipType: HardwareChipType | '') => {
    const match = hardwareChipTypeOptions.find((item) => item.id === chipType);
    return match ? tt(match.key, match.fallback) : (chipType || '-');
  };
  const softwareTypeText = (type: SoftwareType) => {
    const match = softwareTypeOptions.find((item) => item.id === type);
    return match ? tt(match.key, match.fallback) : type;
  };
  const certificateTypeText = (type: CertificateType) => {
    const match = certificateTypeOptions.find((item) => item.id === type);
    return match ? tt(match.key, match.fallback) : type;
  };
  const certificateOwnerEntityText = (ownerEntity: CertificateOwnerEntity) => {
    const match = certificateOwnerEntityOptions.find((item) => item.id === ownerEntity);
    return match ? tt(match.key, match.fallback) : ownerEntity;
  };
  const purchaseContractTypeText = (type: PurchaseContractType) => {
    const match = purchaseContractTypeOptions.find((item) => item.id === type);
    return match ? tt(match.key, match.fallback) : type;
  };
  const reportTypeText = (type: ReportType) => {
    const match = reportTypeOptions.find((item) => item.id === type);
    return match ? tt(match.key, match.fallback) : type;
  };
  const statusBadgeClass = (status: HardwareStatus) => {
    switch (status) {
      case 'IN_USE':
        return 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200';
      case 'SOLD':
        return 'bg-blue-100 text-blue-700 ring-1 ring-blue-200';
      case 'UNUSED':
        return 'bg-gray-100 text-gray-700 ring-1 ring-gray-200';
      case 'FOR_SALE':
        return 'bg-amber-100 text-amber-700 ring-1 ring-amber-200';
      case 'SCRAP':
        return 'bg-rose-100 text-rose-700 ring-1 ring-rose-200';
      default:
        return 'bg-gray-100 text-gray-700 ring-1 ring-gray-200';
    }
  };

  useEffect(() => {
    let mounted = true;
    const loadMembers = async () => {
      try {
        const rows = await api.getMemberSimpleDirectory();
        if (!mounted) return;
        setMembers(Array.isArray(rows) ? rows : []);
      } catch {
        if (!mounted) return;
        setMembers([]);
      }
    };
    loadMembers();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (activeTab !== 'HARDWARE') return;
    let mounted = true;
    const loadHardware = async () => {
      setHardwareLoading(true);
      try {
        const result = await api.getHRAssetHardware({ page: 1, limit: 200 });
        const rows = Array.isArray(result?.data) ? result.data : [];
        if (!mounted) return;
        setHardwareRows(rows.map((row: any) => ({
          id: String(row.id || ''),
          name: String(row.name || ''),
          no: String(row.no || row.assetNo || ''),
          status: String(row.status || 'UNUSED') as HardwareStatus,
          assetType: String(row.assetType || 'FIXED_ASSET') as HardwareAssetType,
          category: String(row.category || 'LAPTOP') as HardwareCategory,
          model: String(row.model || ''),
          color: String(row.color || ''),
          screenSize: String(row.screenSize || ''),
          operationSystem: normalizeOperationSystem(row.operationSystem),
          chipType: normalizeChipType(row.chipType),
          costCurrency: normalizeCurrency(row.costCurrency),
          purchaseDate: String(row.purchaseDate || ''),
          cost: toCurrencyInputValue(row.cost),
          owner: String(row.owner || ''),
          location: String(row.location || ''),
          account: String(row.account || ''),
          password: String(row.password || ''),
          notes: String(row.notes || '')
        })));
      } finally {
        if (mounted) setHardwareLoading(false);
      }
    };
    loadHardware().catch(() => {
      if (mounted) setHardwareLoading(false);
    });
    return () => { mounted = false; };
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== 'SOFTWARE') return;
    let mounted = true;
    const loadSoftware = async () => {
      setSoftwareLoading(true);
      try {
        const result = await api.getHRAssetSoftware({ page: 1, limit: 200 });
        const rows = Array.isArray(result?.data) ? result.data : [];
        if (!mounted) return;
        setSoftwareRows(rows.map((row: any) => ({
          id: String(row.id || ''),
          name: String(row.name || ''),
          type: String(row.type || 'SOFTWARE') as SoftwareType,
          website: String(row.website || ''),
          purchaseDate: String(row.purchaseDate || ''),
          costCurrency: normalizeCurrency(row.costCurrency),
          cost: toCurrencyInputValue(row.cost),
          expirationDate: String(row.expirationDate || ''),
          account: String(row.account || ''),
          password: String(row.password || ''),
          usageDescription: String(row.usageDescription || ''),
          owner: String(row.owner || ''),
          accessHolderIds: Array.isArray(row.accessHolderIds) ? row.accessHolderIds.map((item: any) => String(item)) : []
        })));
      } finally {
        if (mounted) setSoftwareLoading(false);
      }
    };
    loadSoftware().catch(() => {
      if (mounted) setSoftwareLoading(false);
    });
    return () => { mounted = false; };
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== 'CERTIFICATE') return;
    let mounted = true;
    const loadCertificates = async () => {
      setCertificateLoading(true);
      try {
        const result = await api.getHRAssetCertificate({ page: 1, limit: 200 });
        const rows = Array.isArray(result?.data) ? result.data : [];
        if (!mounted) return;
        setCertificateRows(rows.map((row: any) => ({
          id: String(row.id || ''),
          name: String(row.name || ''),
          type: String(row.type || 'IDENTITY') as CertificateType,
          ownerEntity: String(row.ownerEntity || 'DSPHERE') as CertificateOwnerEntity,
          certifiedDate: String(row.certifiedDate || ''),
          effectiveDate: String(row.effectiveDate || ''),
          certificateNo: String(row.certificateNo || ''),
          registerNumber: String(row.registerNumber || ''),
          originalFileName: decodeDisplayFileName(row.originalFileName || ''),
          originalFileUrl: String(row.originalFileUrl || ''),
          originalFilePath: String(row.originalFilePath || ''),
          notes: String(row.notes || '')
        })));
      } finally {
        if (mounted) setCertificateLoading(false);
      }
    };
    loadCertificates().catch(() => {
      if (mounted) setCertificateLoading(false);
    });
    return () => { mounted = false; };
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== 'PURCHASE_CONTRACT') return;
    let mounted = true;
    const loadPurchaseContracts = async () => {
      setPurchaseContractLoading(true);
      try {
        const result = await api.getHRAssetPurchaseContract({ page: 1, limit: 200 });
        const rows = Array.isArray(result?.data) ? result.data : [];
        if (!mounted) return;
        setPurchaseContractRows(rows.map((row: any) => ({
          id: String(row.id || ''),
          sellerName: String(row.sellerName || ''),
          type: String(row.type || 'RENT') as PurchaseContractType,
          startDate: String(row.startDate || ''),
          endDate: String(row.endDate || ''),
          costCurrency: normalizeCurrency(row.costCurrency),
          cost: toCurrencyInputValue(row.cost),
          requirementFulfilled: Boolean(row.requirementFulfilled),
          contractFileName: String(row.contractFileName || ''),
          contractFileUrl: String(row.contractFileUrl || ''),
          contractFilePath: String(row.contractFilePath || ''),
          followingMember: String(row.followingMember || ''),
          notes: String(row.notes || '')
        })));
      } finally {
        if (mounted) setPurchaseContractLoading(false);
      }
    };
    loadPurchaseContracts().catch(() => {
      if (mounted) setPurchaseContractLoading(false);
    });
    return () => { mounted = false; };
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== 'REPORTS') return;
    let mounted = true;
    const loadReports = async () => {
      setReportLoading(true);
      try {
        const result = await api.getHRAssetReport({ page: 1, limit: 200 });
        const rows = Array.isArray(result?.data) ? result.data : [];
        if (!mounted) return;
        setReportRows(rows.map((row: any) => ({
          id: String(row.id || ''),
          name: String(row.name || ''),
          type: String(row.type || 'RECEIVED') as ReportType,
          fileName: String(row.fileName || ''),
          date: String(row.date || ''),
          fileUrl: String(row.fileUrl || ''),
          filePath: String(row.filePath || ''),
          followingMember: String(row.followingMember || ''),
          description: String(row.description || '')
        })));
      } finally {
        if (mounted) setReportLoading(false);
      }
    };
    loadReports().catch(() => {
      if (mounted) setReportLoading(false);
    });
    return () => { mounted = false; };
  }, [activeTab]);

  const selectedOwnerId = useMemo(() => {
    const ownerRaw = String(hardwareForm.owner || '').trim();
    if (!ownerRaw) return null;
    const matched = members.find((member) => String(member.id) === ownerRaw || member.name === ownerRaw);
    return matched ? matched.id : null;
  }, [hardwareForm.owner, members]);
  const selectedSoftwareOwnerId = useMemo(() => {
    const ownerRaw = String(softwareForm.owner || '').trim();
    if (!ownerRaw) return null;
    const matched = members.find((member) => String(member.id) === ownerRaw || member.name === ownerRaw);
    return matched ? matched.id : null;
  }, [softwareForm.owner, members]);
  const selectedFollowingMemberId = useMemo(() => {
    const memberRaw = String(purchaseContractForm.followingMember || '').trim();
    if (!memberRaw) return null;
    const matched = members.find((member) => String(member.id) === memberRaw || member.name === memberRaw);
    return matched ? matched.id : null;
  }, [purchaseContractForm.followingMember, members]);
  const selectedReportFollowingMemberId = useMemo(() => {
    const memberRaw = String(reportForm.followingMember || '').trim();
    if (!memberRaw) return null;
    const matched = members.find((member) => String(member.id) === memberRaw || member.name === memberRaw);
    return matched ? matched.id : null;
  }, [reportForm.followingMember, members]);

  const ownerDirectory = useMemo(() => {
    const map = new Map<string, MemberSimpleDirectoryMember>();
    members.forEach((member) => {
      const byId = String(member.id || '').trim().toLowerCase();
      const byName = String(member.name || '').trim().toLowerCase();
      if (byId) map.set(byId, member);
      if (byName) map.set(byName, member);
    });
    return map;
  }, [members]);

  const resolveOwnerMember = (owner: string) => ownerDirectory.get(String(owner || '').trim().toLowerCase()) || null;
  const ownerInitials = (owner: string) => {
    const text = String(owner || '').trim();
    if (!text) return '?';
    return text.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
  };

  const filteredHardwareRows = useMemo(() => {
    const keyword = searchValue.trim().toLowerCase();
    return hardwareRows.filter((row) => {
      const matchesStatus = hardwareStatusFilter.length === 0 || hardwareStatusFilter.includes(String(row.status));
      const matchesAssetType = hardwareAssetTypeFilter.length === 0 || hardwareAssetTypeFilter.includes(String(row.assetType));
      const matchesCategory = hardwareCategoryFilter.length === 0 || hardwareCategoryFilter.includes(String(row.category));
      const ownerKey = String(row.owner || '').trim().toLowerCase();
      const matchesOwner = hardwareOwnerFilter.length === 0 || hardwareOwnerFilter.includes(ownerKey);
      if (!matchesStatus || !matchesAssetType || !matchesCategory || !matchesOwner) return false;

      if (!keyword) return true;
      return [
        row.name,
        row.no,
        statusText(row.status),
        assetTypeText(row.assetType),
        categoryText(row.category),
        row.model,
        row.color,
        row.screenSize,
        operationSystemText(row.operationSystem),
        chipTypeText(row.chipType),
        row.purchaseDate,
        formatCurrencyText(row.cost, row.costCurrency),
        row.owner,
        row.location,
        row.account,
        stripHtml(row.notes || '')
      ]
        .join(' ')
        .toLowerCase()
        .includes(keyword);
    });
  }, [
    searchValue,
    hardwareRows,
    hardwareStatusFilter,
    hardwareAssetTypeFilter,
    hardwareCategoryFilter,
    hardwareOwnerFilter
  ]);

  const hardwareStatusFilterOptions = useMemo(
    () => hardwareStatusOptions.map((item) => ({
      key: String(item.id),
      label: tt(item.key, item.fallback)
    })),
    [tt]
  );

  const hardwareAssetTypeFilterOptions = useMemo(
    () => hardwareAssetTypeOptions.map((item) => ({
      key: String(item.id),
      label: tt(item.key, item.fallback)
    })),
    [tt]
  );

  const hardwareCategoryFilterOptions = useMemo(
    () => hardwareCategoryOptions.map((item) => ({
      key: String(item.id),
      label: tt(item.key, item.fallback)
    })),
    [tt]
  );

  const hardwareOwnerFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    hardwareRows.forEach((row) => {
      const raw = String(row.owner || '').trim();
      if (!raw) return;
      map.set(raw.toLowerCase(), raw);
    });
    return Array.from(map.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [hardwareRows]);

  const accessHolderNames = (ids: string[]) => ids
    .map((id) => members.find((member) => String(member.id) === String(id))?.name || '')
    .filter(Boolean);

  const filteredSoftwareRows = useMemo(() => {
    const keyword = searchValue.trim().toLowerCase();
    if (!keyword) return softwareRows;
    return softwareRows.filter((row) => (
      [
        row.name,
        softwareTypeText(row.type),
        row.website,
        row.purchaseDate,
        formatCurrencyText(row.cost, row.costCurrency),
        row.expirationDate,
        row.account,
        row.owner,
        stripHtml(row.usageDescription || ''),
        accessHolderNames(row.accessHolderIds).join(', ')
      ].join(' ').toLowerCase().includes(keyword)
    ));
  }, [searchValue, softwareRows, members]);

  const filteredCertificateRows = useMemo(() => {
    const keyword = searchValue.trim().toLowerCase();
    if (!keyword) return certificateRows;
    return certificateRows.filter((row) => (
      [
        row.name,
        certificateTypeText(row.type),
        certificateOwnerEntityText(row.ownerEntity),
        row.certifiedDate,
        row.effectiveDate,
        row.certificateNo,
        row.registerNumber,
        row.originalFileName,
        stripHtml(row.notes || '')
      ].join(' ').toLowerCase().includes(keyword)
    ));
  }, [searchValue, certificateRows]);

  useEffect(() => {
    const validIds = new Set(certificateRows.map((row) => row.id));
    setSelectedCertificateIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [certificateRows]);

  const toggleCertificateSelection = (id: string) => {
    setSelectedCertificateIds((prev) => (
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    ));
  };

  const toggleSelectAllFilteredCertificates = (checked: boolean) => {
    if (!checked) {
      const filteredIds = new Set(filteredCertificateRows.map((row) => row.id));
      setSelectedCertificateIds((prev) => prev.filter((id) => !filteredIds.has(id)));
      return;
    }
    setSelectedCertificateIds((prev) => {
      const next = new Set(prev);
      filteredCertificateRows.forEach((row) => next.add(row.id));
      return Array.from(next);
    });
  };

  const handleDownloadSelectedCertificatesZip = async () => {
    const selectedRows = certificateRows.filter((row) => selectedCertificateIds.includes(row.id));
    if (selectedRows.length === 0) {
      showNotification(tt('hr.assetInventory.certificate.bulkDownload.noSelection', 'Please select at least one certificate record'), 'warning');
      return;
    }

    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    const nameCounter = new Map<string, number>();
    const headers = getAuthHeaders();
    let successCount = 0;
    let failedCount = 0;

    for (const row of selectedRows) {
      try {
        const previewUrl = resolvePrivateOssPreviewUrl(
          { fileUrl: row.originalFileUrl, filePath: row.originalFilePath },
          String((user as any)?.id || '')
        );
        if (!previewUrl) {
          failedCount += 1;
          continue;
        }

        const response = await fetch(previewUrl, { headers });
        if (!response.ok) {
          failedCount += 1;
          continue;
        }
        const blob = await response.blob();
        const baseName = decodeDisplayFileName(row.originalFileName || '').trim() || `${row.name || 'certificate'}-${row.id}`;
        const existed = nameCounter.get(baseName) || 0;
        nameCounter.set(baseName, existed + 1);
        const finalName = existed === 0 ? baseName : `${baseName.replace(/(\.[^.]*)$/, '')}(${existed})${(baseName.match(/(\.[^.]*)$/)?.[1] || '')}`;
        zip.file(finalName, blob);
        successCount += 1;
      } catch {
        failedCount += 1;
      }
    }

    if (successCount === 0) {
      showNotification(tt('hr.assetInventory.certificate.bulkDownload.failed', 'Failed to download selected certificate files'), 'error');
      return;
    }

    const zipBlob = await zip.generateAsync({ type: 'blob' });
    const objectUrl = window.URL.createObjectURL(zipBlob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = `certificates_${new Date().toISOString().slice(0, 10)}.zip`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(objectUrl);

    if (failedCount > 0) {
      showNotification(
        tt('hr.assetInventory.certificate.bulkDownload.partial', 'Downloaded {success} files, {failed} failed')
          .replace('{success}', String(successCount))
          .replace('{failed}', String(failedCount)),
        'warning'
      );
    } else {
      showNotification(
        tt('hr.assetInventory.certificate.bulkDownload.success', 'Downloaded {count} certificate files')
          .replace('{count}', String(successCount)),
        'success'
      );
    }
  };

  const filteredPurchaseContractRows = useMemo(() => {
    const keyword = searchValue.trim().toLowerCase();
    if (!keyword) return purchaseContractRows;
    return purchaseContractRows.filter((row) => (
      [
        row.sellerName,
        purchaseContractTypeText(row.type),
        row.startDate,
        row.endDate,
        formatCurrencyText(row.cost, row.costCurrency),
        row.requirementFulfilled ? tt('common.yes', 'Yes') : tt('common.no', 'No'),
        row.contractFileName,
        row.followingMember,
        stripHtml(row.notes || '')
      ].join(' ').toLowerCase().includes(keyword)
    ));
  }, [searchValue, purchaseContractRows, tt]);

  const filteredReportRows = useMemo(() => {
    const keyword = searchValue.trim().toLowerCase();
    if (!keyword) return reportRows;
    return reportRows.filter((row) => (
      [
        row.name,
        reportTypeText(row.type),
        row.fileName,
        row.date,
        row.followingMember,
        stripHtml(row.description || '')
      ].join(' ').toLowerCase().includes(keyword)
    ));
  }, [searchValue, reportRows]);

  return (
    <>
      <StandardCardList
        title={tt('hr.tab.assetInventory', 'Asset Inventory')}
        subtitle={tt('hr.assetInventory.subtitle', 'Asset inventory management workspace.')}
        searchPlaceholder={tt('common.search', 'Search')}
        searchValue={searchValue}
        onSearchChange={setSearchValue}
        onSearchClear={() => setSearchValue('')}
        tabs={cardTabs}
        activeTab={activeTab}
        onTabChange={(tabId) => setActiveTab(tabId as AssetInventoryTab)}
        headerActions={activeTab === 'HARDWARE' ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsHardwareExcelUploadModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors font-medium whitespace-nowrap"
            >
              <FileSpreadsheet size={16} />
              {tt('hr.assetInventory.hardware.import.title', 'Upload Hardware Excel')}
            </button>
            <button
              type="button"
              onClick={openCreateHardwareDrawer}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium whitespace-nowrap"
            >
              <Plus size={16} />
              {tt('common.add', 'Add')} {tt('hr.assetInventory.tab.hardware', 'Hardware')}
            </button>
          </div>
        ) : activeTab === 'SOFTWARE' ? (
          <button
            type="button"
            onClick={openCreateSoftwareDrawer}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium whitespace-nowrap"
          >
            <Plus size={16} />
            {tt('common.add', 'Add')} {tt('hr.assetInventory.tab.software', 'Software')}
          </button>
        ) : activeTab === 'CERTIFICATE' ? (
          <div className="flex items-center gap-2">
            {selectedCertificateIds.length > 0 ? (
              <button
                type="button"
                onClick={handleDownloadSelectedCertificatesZip}
                className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors font-medium whitespace-nowrap"
              >
                <Download size={16} />
                {tt('hr.assetInventory.certificate.bulkDownload.action', 'Download Selected ZIP')}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setIsAiCertificateUploadModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors font-medium whitespace-nowrap"
            >
              <Sparkles size={16} />
              {tt('hr.assetInventory.certificate.ai.batch.title', 'AI Uploading')}
            </button>
            <button
              type="button"
              onClick={openCreateCertificateDrawer}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium whitespace-nowrap"
            >
              <Plus size={16} />
              {tt('common.add', 'Add')} {tt('hr.assetInventory.tab.certificate', 'Certificate')}
            </button>
          </div>
        ) : activeTab === 'PURCHASE_CONTRACT' ? (
          <button
            type="button"
            onClick={openCreatePurchaseContractDrawer}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium whitespace-nowrap"
          >
            <Plus size={16} />
            {tt('common.add', 'Add')} {tt('hr.assetInventory.tab.purchaseContract', 'Purchase Contract')}
          </button>
        ) : activeTab === 'REPORTS' ? (
          <button
            type="button"
            onClick={openCreateReportDrawer}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium whitespace-nowrap"
          >
            <Plus size={16} />
            {tt('common.add', 'Add')} {tt('hr.assetInventory.tab.reports', 'Reports')}
          </button>
        ) : null}
      >
        <AssetInventoryTabContent
          activeTab={activeTab}
          activeLabel={activeLabel}
          tt={tt}
          hardwareLoading={hardwareLoading}
          filteredHardwareRows={filteredHardwareRows}
          openHardwareDrawer={openHardwareDrawer}
          statusBadgeClass={statusBadgeClass}
          statusText={statusText}
          assetTypeText={assetTypeText}
          categoryText={categoryText}
          operationSystemText={operationSystemText}
          chipTypeText={chipTypeText}
          formatCurrencyText={formatCurrencyText}
          hardwareStatusFilter={hardwareStatusFilter}
          onHardwareStatusFilterChange={setHardwareStatusFilter}
          hardwareStatusFilterOptions={hardwareStatusFilterOptions}
          hardwareAssetTypeFilter={hardwareAssetTypeFilter}
          onHardwareAssetTypeFilterChange={setHardwareAssetTypeFilter}
          hardwareAssetTypeFilterOptions={hardwareAssetTypeFilterOptions}
          hardwareCategoryFilter={hardwareCategoryFilter}
          onHardwareCategoryFilterChange={setHardwareCategoryFilter}
          hardwareCategoryFilterOptions={hardwareCategoryFilterOptions}
          hardwareOwnerFilter={hardwareOwnerFilter}
          onHardwareOwnerFilterChange={setHardwareOwnerFilter}
          hardwareOwnerFilterOptions={hardwareOwnerFilterOptions}
          resolveOwnerMember={resolveOwnerMember}
          ownerInitials={ownerInitials}
          stripHtml={stripHtml}
          softwareLoading={softwareLoading}
          filteredSoftwareRows={filteredSoftwareRows}
          openSoftwareDrawer={openSoftwareDrawer}
          softwareTypeText={softwareTypeText}
          accessHolderNames={accessHolderNames}
          certificateLoading={certificateLoading}
          filteredCertificateRows={filteredCertificateRows}
          openCertificateDrawer={openCertificateDrawer}
          certificateTypeText={certificateTypeText}
          certificateOwnerEntityText={certificateOwnerEntityText}
          selectedCertificateIds={selectedCertificateIds}
          onToggleCertificateSelection={toggleCertificateSelection}
          onToggleSelectAllFilteredCertificates={toggleSelectAllFilteredCertificates}
          purchaseContractLoading={purchaseContractLoading}
          filteredPurchaseContractRows={filteredPurchaseContractRows}
          openPurchaseContractDrawer={openPurchaseContractDrawer}
          purchaseContractTypeText={purchaseContractTypeText}
          reportLoading={reportLoading}
          filteredReportRows={filteredReportRows}
          openReportDrawer={openReportDrawer}
          reportTypeText={reportTypeText}
        />
      </StandardCardList>

      <AssetInventoryDrawers
        tt={tt}
        inputStyle={inputStyle}
        userId={String((user as any)?.id || '')}
        isHardwareDrawerOpen={isHardwareDrawerOpen}
        isHardwareDrawerReadOnly={isHardwareDrawerReadOnly}
        setIsHardwareDrawerReadOnly={setIsHardwareDrawerReadOnly}
        setIsHardwareDrawerOpen={setIsHardwareDrawerOpen}
        handleSaveHardware={handleSaveHardware}
        hardwareForm={hardwareForm}
        setHardwareForm={setHardwareForm}
        statusText={statusText}
        assetTypeText={assetTypeText}
        categoryText={categoryText}
        operationSystemText={operationSystemText}
        chipTypeText={chipTypeText}
        formatCurrencyText={formatCurrencyText}
        toDisplayHtml={toDisplayHtml}
        hardwareStatusOptions={hardwareStatusOptions}
        hardwareAssetTypeOptions={hardwareAssetTypeOptions}
        hardwareCategoryOptions={hardwareCategoryOptions}
        hardwareOperationSystemOptions={hardwareOperationSystemOptions}
        hardwareChipTypeOptions={hardwareChipTypeOptions}
        hardwareCurrencyOptions={hardwareCurrencyOptions}
        normalizeCurrency={normalizeCurrency}
        currencySymbolMap={currencySymbolMap}
        toCurrencyInputValue={toCurrencyInputValue}
        members={members}
        selectedOwnerId={selectedOwnerId}
        isSoftwareDrawerOpen={isSoftwareDrawerOpen}
        isSoftwareDrawerReadOnly={isSoftwareDrawerReadOnly}
        setIsSoftwareDrawerReadOnly={setIsSoftwareDrawerReadOnly}
        setIsSoftwareDrawerOpen={setIsSoftwareDrawerOpen}
        handleSaveSoftware={handleSaveSoftware}
        softwareForm={softwareForm}
        setSoftwareForm={setSoftwareForm}
        softwareTypeText={softwareTypeText}
        softwareTypeOptions={softwareTypeOptions}
        selectedSoftwareOwnerId={selectedSoftwareOwnerId}
        accessHolderNames={accessHolderNames}
        isCertificateDrawerOpen={isCertificateDrawerOpen}
        isCertificateDrawerReadOnly={isCertificateDrawerReadOnly}
        setIsCertificateDrawerReadOnly={setIsCertificateDrawerReadOnly}
        setIsCertificateDrawerOpen={setIsCertificateDrawerOpen}
        handleSaveCertificate={handleSaveCertificate}
        certificateForm={certificateForm}
        setCertificateForm={setCertificateForm}
        certificateTypeText={certificateTypeText}
        certificateOwnerEntityText={certificateOwnerEntityText}
        certificateTypeOptions={certificateTypeOptions}
        certificateOwnerEntityOptions={certificateOwnerEntityOptions}
        certificateUploadFile={certificateUploadFile}
        setCertificateUploadFile={setCertificateUploadFile}
        certificatePreviewFile={certificatePreviewFile}
        setCertificatePreviewFile={setCertificatePreviewFile}
        isParsingCertificateByAi={isParsingCertificateByAi}
        isPurchaseContractDrawerOpen={isPurchaseContractDrawerOpen}
        isPurchaseContractDrawerReadOnly={isPurchaseContractDrawerReadOnly}
        setIsPurchaseContractDrawerReadOnly={setIsPurchaseContractDrawerReadOnly}
        setIsPurchaseContractDrawerOpen={setIsPurchaseContractDrawerOpen}
        handleSavePurchaseContract={handleSavePurchaseContract}
        purchaseContractForm={purchaseContractForm}
        setPurchaseContractForm={setPurchaseContractForm}
        purchaseContractTypeText={purchaseContractTypeText}
        purchaseContractTypeOptions={purchaseContractTypeOptions}
        selectedFollowingMemberId={selectedFollowingMemberId}
        purchaseContractUploadFile={purchaseContractUploadFile}
        setPurchaseContractUploadFile={setPurchaseContractUploadFile}
        purchaseContractPreviewFile={purchaseContractPreviewFile}
        setPurchaseContractPreviewFile={setPurchaseContractPreviewFile}
        isReportDrawerOpen={isReportDrawerOpen}
        isReportDrawerReadOnly={isReportDrawerReadOnly}
        setIsReportDrawerReadOnly={setIsReportDrawerReadOnly}
        setIsReportDrawerOpen={setIsReportDrawerOpen}
        handleSaveReport={handleSaveReport}
        reportForm={reportForm}
        setReportForm={setReportForm}
        reportTypeText={reportTypeText}
        reportTypeOptions={reportTypeOptions}
        selectedReportFollowingMemberId={selectedReportFollowingMemberId}
        reportUploadFile={reportUploadFile}
        setReportUploadFile={setReportUploadFile}
        reportPreviewFile={reportPreviewFile}
        setReportPreviewFile={setReportPreviewFile}
      />
      <AiCertificateUploadModal
        isOpen={isAiCertificateUploadModalOpen}
        onClose={() => setIsAiCertificateUploadModalOpen(false)}
        tt={tt}
        ownerEntityOptions={certificateOwnerEntityOptions}
        onConfirm={handleAiBatchCreateCertificates}
      />
      <HardwareExcelUploadModal
        isOpen={isHardwareExcelUploadModalOpen}
        onClose={() => setIsHardwareExcelUploadModalOpen(false)}
        tt={tt}
        onConfirm={handleImportHardwareByExcel}
      />
    </>
  );
};

export default AssetInventorySection;
