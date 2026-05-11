import React, { useEffect, useMemo, useState } from 'react';
import { Save, FileJson, X } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { Customer } from '../../types';
import StandardDrawer, { StandardDrawerFormCard, StandardDrawerFormCardTitle } from '../uicontrols/StandardDrawer';
import CustomerSelect from '../uicontrols/CustomerSelect';
import DatePicker from '../uicontrols/DatePicker';
import { api } from '../../services/api';
import { getStartOfDayTimestamp, getEndOfDayTimestamp, formatDateFromTimestamp } from '../../utils/licenseDateUtils';

const STRATEGY_ENUM_ORDER = [
  { name: 'STRATEGY_APP_DOWNLOAD_CONTROL', code: 1 },
  { name: 'STRATEGY_APP_CLIPBOARD_CONTROL', code: 2 },
  { name: 'STRATEGY_APP_DATA_DESENSITIZATION', code: 3 },
  { name: 'STRATEGY_APP_WATERMARK', code: 4 },
  { name: 'STRATEGY_REMOTE_APP_CLIPBOARD_CONTROL', code: 5 },
  { name: 'STRATEGY_REMOTE_APP_ACL', code: 6 },
  { name: 'STRATEGY_APP_UPLOAD_CONTROL', code: 7 },
  { name: 'STRATEGY_APP_AUDIT', code: 8 },
  { name: 'STRATEGY_APP_SECURITY_GATEWAY', code: 9 },
  { name: 'STRATEGY_BROWSER_PAGE_PRINT_CONTROL', code: 10 },
  { name: 'STRATEGY_BROWSER_PAGE_SAVE_CONTROL', code: 11 },
  { name: 'STRATEGY_BROWSER_TRACELESS_MODE_CONTROL', code: 12 },
  { name: 'STRATEGY_BROWSER_DEBUG_CONTROL', code: 13 },
  { name: 'STRATEGY_BROWSER_EXTENSION_DEBUG_CONTROL', code: 14 },
  { name: 'STRATEGY_DOCUMENT_CLIPBOARD_CONTROL', code: 15 },
  { name: 'STRATEGY_DOCUMENT_WATERMARK', code: 16 },
  { name: 'STRATEGY_DOCUMENT_SECURITY_ENV_DETECT', code: 17 },
  { name: 'STRATEGY_APP_DATA_LEAK_PREVENTION', code: 18 },
  { name: 'STRATEGY_MULTIPLE_SESSION_MANAGER', code: 19 },
  { name: 'STRATEGY_SANDBOX_DOCUMENT_WATERMARK', code: 20 },
  { name: 'STRATEGY_CHROME_URLS_CONTROL', code: 21 },
  { name: 'STRATEGY_SSL_PINNING_CONTROL', code: 22 },
  { name: 'STRATEGY_DOCUMENT_DESTRUCTION_CONTROL', code: 23 },
  { name: 'STRATEGY_OUTBOUND_LINK_CONTROL', code: 24 },
  { name: 'STRATEGY_SYSTEM_CLIPBOARD_CONTROL', code: 25 },
];

const decodeStrategyCodesHexToNames = (encoded: string | undefined | null): string[] => {
  if (!encoded || typeof encoded !== 'string') return [];
  const cleaned = encoded.trim().toLowerCase();
  if (!cleaned) return [];
  const result: string[] = [];
  for (let i = 0; i + 1 < cleaned.length; i += 2) {
    const segment = cleaned.slice(i, i + 2);
    const code = parseInt(segment, 16);
    if (Number.isNaN(code)) continue;
    const found = STRATEGY_ENUM_ORDER.find((s) => s.code === code);
    if (found && !result.includes(found.name)) {
      result.push(found.name);
    }
  }
  return result;
};

const encodeStrategyNamesToHex = (names: string[]): string => {
  if (!names || names.length === 0) return '';
  const set = new Set(names);
  const ordered = STRATEGY_ENUM_ORDER.filter((s) => set.has(s.name));
  let result = '';
  for (const s of ordered) {
    const code = s.code & 0xff;
    const hex = code.toString(16).padStart(2, '0');
    result += hex;
  }
  return result;
};

interface LicenseFormData {
  id?: string;
  resourceVersionId?: string;
  version: string;
  customerName: string;
  contractNumber: string;
  licenseKey: string;
  type: string;
  validFrom: string;
  validUntil: string;
  maxUsers: number;
  maxOrgs: number;
  modules: string[];
  configJson?: any;
}

interface LicensePreset {
  id: string;
  name: string;
  resourceVersion: string;
  resourceVersionId?: string;
  configJson?: any;
  createdBy?: string;
  createdAt?: string | null;
}

interface LicenseEditorProps {
  isOpen: boolean;
  onClose: () => void;
  initialData?: Partial<LicenseFormData>;
  extendMode?: boolean;
  onSaved?: () => void;
  initialPresetId?: string;
}

const LicenseEditor: React.FC<LicenseEditorProps> = ({ isOpen, onClose, initialData, extendMode, onSaved, initialPresetId }) => {
  const { t } = useLanguage();
  const getDefaultFormData = useMemo(
    () => (): LicenseFormData => ({
      id: initialData?.id,
      resourceVersionId: initialData?.resourceVersionId,
      version: initialData?.version || '',
      customerName: initialData?.customerName || '',
      contractNumber: initialData?.contractNumber || '',
      licenseKey: initialData?.licenseKey || '',
      type: initialData?.type || 'Production',
      validFrom: initialData?.validFrom || '',
      validUntil: initialData?.validUntil || '',
      maxUsers: initialData?.maxUsers ?? 100,
      maxOrgs: initialData?.maxOrgs ?? 10,
      modules: initialData?.modules || [],
      configJson: initialData?.configJson,
    }),
    [initialData]
  );

  const [formData, setFormData] = useState<LicenseFormData>({
    id: undefined,
    resourceVersionId: undefined,
    version: '',
    customerName: '',
    contractNumber: '',
    licenseKey: '',
    type: 'Production',
    validFrom: '',
    validUntil: '',
    maxUsers: 100,
    maxOrgs: 10,
    modules: [] as string[],
    configJson: undefined,
  });
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [resourceDetail, setResourceDetail] = useState<any | null>(null);
  const [activeConfigTab, setActiveConfigTab] = useState<'menu' | 'feature' | 'strategy'>('menu');
  const [activeMenuRootKey, setActiveMenuRootKey] = useState<string>('');
  const [selectedMenuUids, setSelectedMenuUids] = useState<string[]>([]);
  const [selectedStrategyCodes, setSelectedStrategyCodes] = useState<string[]>([]);
  const [selectedFeatureCodes, setSelectedFeatureCodes] = useState<string[]>([]);
  const [initializedFromConfig, setInitializedFromConfig] = useState(false);
  const [activeStrategyRootIndex, setActiveStrategyRootIndex] = useState<number>(0);
  const [presets, setPresets] = useState<LicensePreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [presetNameModalOpen, setPresetNameModalOpen] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [presetSaveTargetId, setPresetSaveTargetId] = useState<string | null>(null);
  const [isSavingPreset, setIsSavingPreset] = useState(false);
  const [presetDeleteTargetId, setPresetDeleteTargetId] = useState<string | null>(null);
  const [isDeletingPreset, setIsDeletingPreset] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setFormData(getDefaultFormData());
      setSelectedMenuUids([]);
      setSelectedStrategyCodes([]);
      setSelectedFeatureCodes([]);
      setInitializedFromConfig(false);
      setActiveMenuRootKey('');
      setActiveStrategyRootIndex(0);
      setSelectedPresetId(initialPresetId || '');
    }
  }, [isOpen, getDefaultFormData, initialPresetId]);

  useEffect(() => {
    const loadCustomers = async () => {
      if (!isOpen) return;
      try {
        const data = await api.getCustomers();
        setCustomers(data || []);
      } catch (error) {
        console.error('Failed to load customers for license editor:', error);
        setCustomers([]);
      }
    };
    loadCustomers();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (!formData.customerName || customers.length === 0) {
      setSelectedCustomerId('');
      return;
    }

    const normalized = formData.customerName.trim().toLowerCase();
    const matched = customers.find((c) =>
      (c.shortName || '').trim().toLowerCase() === normalized ||
      (c.companyName || '').trim().toLowerCase() === normalized
    );
    setSelectedCustomerId(matched?.id || '');
  }, [isOpen, customers, formData.customerName]);

  const [versions, setVersions] = useState<string[]>([]);

  useEffect(() => {
    const loadPresets = async () => {
      if (!isOpen) return;
      try {
        const data = await api.getLicensePresets();
        setPresets((data || []) as LicensePreset[]);
      } catch (error) {
        console.error('Failed to load license presets:', error);
        setPresets([]);
      }
    };
    loadPresets();
  }, [isOpen]);

  useEffect(() => {
    const loadVersions = async () => {
      if (!isOpen) return;
      try {
        const data = await api.getLicenseResourceVersions();
        setVersions((data || []).map((v: any) => v.version));
      } catch (error) {
        console.error('Failed to load license resource versions:', error);
        setVersions([]);
      }
    };
    loadVersions();
  }, [isOpen]);

  useEffect(() => {
    const loadResourceDetail = async () => {
      if (!isOpen) return;
      try {
        let versionId = formData.resourceVersionId;
        if (!versionId && formData.version) {
          const list = await api.getLicenseResourceVersions();
          const found = (list || []).find((v: any) => v.version === formData.version);
          versionId = found?.id;
        }
        if (!versionId) {
          setResourceDetail(null);
          return;
        }
          const detail = await api.getLicenseResourceVersion(versionId as string);
          setResourceDetail(detail);

        if (!initializedFromConfig && detail) {
          const cfg = (initialData as any)?.configJson || formData.configJson || {};

          if (!formData.validFrom && cfg.begin) {
          setFormData((prev) => ({
            ...prev,
            validFrom: typeof cfg.begin === 'number' ? formatDateFromTimestamp(cfg.begin) : cfg.begin,
          }));
        }
        if (!formData.validUntil && cfg.end) {
          setFormData((prev) => ({
            ...prev,
            validUntil: typeof cfg.end === 'number' ? formatDateFromTimestamp(cfg.end) : cfg.end,
          }));
        }
          if ((formData.maxUsers === undefined || formData.maxUsers === 0) && typeof cfg.maxEmpAmount === 'number') {
            setFormData((prev) => ({
              ...prev,
              maxUsers: cfg.maxEmpAmount,
            }));
          }

          if (detail.all_feature_json && Array.isArray(detail.all_feature_json)) {
            const featureFromCfg =
              cfg.featureConfigCodes && Array.isArray(cfg.featureConfigCodes)
                ? cfg.featureConfigCodes
                : detail.all_feature_json.map((f: any) => f.configCode).filter(Boolean);
            setSelectedFeatureCodes(Array.from(new Set(featureFromCfg)));
          }

          if (detail.strategy_json && Array.isArray(detail.strategy_json)) {
            let strategyFromCfg: string[] = [];
            if (cfg.strategyCodes && Array.isArray(cfg.strategyCodes)) {
              strategyFromCfg = cfg.strategyCodes;
            } else if (typeof cfg.strategyCodes === 'string') {
              strategyFromCfg = decodeStrategyCodesHexToNames(cfg.strategyCodes);
            } else {
              strategyFromCfg = [];
            }
            setSelectedStrategyCodes(Array.from(new Set(strategyFromCfg)));
          }

          if (detail.menu_json && typeof detail.menu_json === 'object') {
            let menusFromCfg: string[] = [];
            if (cfg.menuUids && Array.isArray(cfg.menuUids)) {
              menusFromCfg = cfg.menuUids;
            } else {
              const menus: string[] = [];
              const collectMenuUids = (items: any[]) => {
                items.forEach((item) => {
                  const uid = item.uid;
                  if (uid) {
                    menus.push(uid);
                  }
                  if (Array.isArray(item.children)) {
                    collectMenuUids(item.children);
                  }
                });
              };
              Object.keys(detail.menu_json).forEach((key) => {
                const item = detail.menu_json[key];
                if (!item) return;
                if (item.uid) {
                  menus.push(item.uid);
                }
                if (Array.isArray(item.children)) {
                  collectMenuUids(item.children);
                }
              });
              menusFromCfg = menus;
            }
            setSelectedMenuUids(Array.from(new Set(menusFromCfg)));
          }

          setInitializedFromConfig(true);

          if (detail.menu_json && typeof detail.menu_json === 'object') {
            const keys = Object.keys(detail.menu_json);
            if (keys.length > 0) {
              setActiveMenuRootKey((prev) => (prev && keys.includes(prev) ? prev : keys[0]));
            }
          }
        }
      } catch (error) {
        console.error('Failed to load license resource detail:', error);
        setResourceDetail(null);
      }
    };
    loadResourceDetail();
  }, [isOpen, formData.resourceVersionId, formData.version, initializedFromConfig, initialData, formData.configJson]);

  const buildConfigJson = () => {
    const strategyCodesHex = encodeStrategyNamesToHex(selectedStrategyCodes);
    return {
      maxEmpAmount: formData.maxUsers,
      onlineLimitMode: 'MAX',
      onlineEmpAmount: formData.maxUsers,
      begin: getStartOfDayTimestamp(formData.validFrom),
      end: getEndOfDayTimestamp(formData.validUntil),
      featureConfigCodes: selectedFeatureCodes,
      strategyCodes: strategyCodesHex,
      menuUids: selectedMenuUids,
      apis: [],
      webhooks: [],
    };
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const payload = {
      version: formData.version,
      customerName: formData.customerName,
      contractNumber: formData.contractNumber,
      licenseKey: formData.licenseKey,
      type: formData.type,
      validFrom: formData.validFrom,
      validUntil: formData.validUntil,
      maxUsers: formData.maxUsers,
      maxOrgs: formData.maxOrgs,
      configJson: buildConfigJson(),
    };
    try {
      if (extendMode || !formData.id) {
        await api.createLicense(payload);
      } else {
        await api.updateLicense(formData.id, payload);
      }
      onSaved?.();
      onClose();
    } catch (error) {
      console.error('Failed to save license:', error);
    }
  };

  if (!isOpen) return null;

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={t('license.editor.title')}
      subtitle={formData.type}
      widthClass="ExtraWideDrawerWidth"
      headerIcon={<FileJson size={22} />}
      footer={
        <div className="flex justify-between items-center w-full">
          <button
            type="button"
            onClick={() => setFormData(getDefaultFormData())}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
          >
            {t('license.editor.reset')}
          </button>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="license-form"
              className="px-6 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors flex items-center gap-2 shadow-sm"
            >
              <Save size={16} />
              {t('license.editor.saveGenerate')}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-6">
        <form id="license-form" onSubmit={handleSubmit}>
          <StandardDrawerFormCard>
            <StandardDrawerFormCardTitle icon={<FileJson size={14} />}>
              {t('license.editor.section.baseResourceVersion')}
            </StandardDrawerFormCardTitle>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('license.editor.version.label')} <span className="text-red-500">*</span>
                </label>
                <select
                  value={formData.version}
                  onChange={(e) => setFormData({ ...formData, version: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
                >
                  <option value="">{t('license.editor.version.placeholder')}</option>
                  {versions.map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
                <p className="text-xs text-gray-500 mt-1">{t('license.editor.version.hint')}</p>
              </div>
            </div>
          </StandardDrawerFormCard>

          <StandardDrawerFormCard>
            <StandardDrawerFormCardTitle>
              {t('license.editor.section.basicInfo')}
            </StandardDrawerFormCardTitle>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('license.editor.customerName')} <span className="text-red-500">*</span>
                </label>
                <CustomerSelect
                  value={selectedCustomerId}
                  onChange={(val) => {
                    const customerId = String(val || '');
                    setSelectedCustomerId(customerId);
                    const selected = customers.find((c) => c.id === customerId);
                    setFormData({
                      ...formData,
                      customerName: selected ? (selected.shortName || selected.companyName) : ''
                    });
                  }}
                  customers={customers}
                  required
                  disabled={extendMode}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('license.editor.contractNumber')}
                </label>
                <input
                  type="text"
                  value={formData.contractNumber}
                  onChange={(e) => setFormData({ ...formData, contractNumber: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  disabled={extendMode}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('license.certificateImport.rowKey')} <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={formData.licenseKey}
                  onChange={(e) => setFormData({ ...formData, licenseKey: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  disabled={extendMode}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('license.editor.certificateType')} <span className="text-red-500">*</span>
                </label>
                <select
                  value={formData.type}
                  onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
                  disabled={extendMode}
                >
                  <option value="Production">{t('license.editor.type.production')} (Production)</option>
                  <option value="Trial">{t('license.editor.type.trial')} (Trial)</option>
                  <option value="Development">{t('license.editor.type.development')} (Development)</option>
                </select>
              </div>
            </div>
          </StandardDrawerFormCard>

          <StandardDrawerFormCard>
            <StandardDrawerFormCardTitle>
              {t('license.editor.section.validityQuota')}
            </StandardDrawerFormCardTitle>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <DatePicker
                label={`${t('license.editor.validFrom')} *`}
                value={formData.validFrom}
                onChange={(date) => setFormData({ ...formData, validFrom: date })}
                disabled={extendMode}
              />
              <DatePicker
                label={`${t('license.editor.validUntil')} *`}
                value={formData.validUntil}
                onChange={(date) => setFormData({ ...formData, validUntil: date })}
                min={formData.validFrom}
              />
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('license.editor.maxUsers')}
                </label>
                <input
                  type="number"
                  value={formData.maxUsers}
                  onChange={(e) => setFormData({ ...formData, maxUsers: parseInt(e.target.value, 10) || 0 })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  disabled={extendMode}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('license.editor.maxOrgs')}
                </label>
                <input
                  type="number"
                  value={formData.maxOrgs}
                  onChange={(e) => setFormData({ ...formData, maxOrgs: parseInt(e.target.value, 10) || 0 })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  disabled={extendMode}
                />
              </div>
            </div>
          </StandardDrawerFormCard>

          <StandardDrawerFormCard>
            <StandardDrawerFormCardTitle>
              {t('license.editor.section.moduleAuth')}
            </StandardDrawerFormCardTitle>
            <div className="mb-4 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-gray-700">
                  {t('license.preset.label')}
                </span>
                <select
                  value={selectedPresetId}
                  onChange={(e) => setSelectedPresetId(e.target.value)}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white"
                >
                  <option value="">{t('license.preset.placeholder')}</option>
                  {presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.resourceVersion})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (!selectedPresetId) return;
                    const preset = presets.find((p) => p.id === selectedPresetId);
                    if (!preset) return;
                    setFormData((prev) => ({
                      ...prev,
                      version: preset.resourceVersion || prev.version,
                      resourceVersionId: preset.resourceVersionId || prev.resourceVersionId,
                      configJson: preset.configJson || prev.configJson,
                    }));
                    setInitializedFromConfig(false);
                  }}
                  disabled={!selectedPresetId}
                  className="px-3 py-1.5 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {t('license.preset.apply')}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!formData.version) {
                      window.alert(t('license.preset.requireVersion'));
                      return;
                    }
                    const existing = selectedPresetId
                      ? presets.find((p) => p.id === selectedPresetId)
                      : null;
                    const defaultName = existing?.name || '';
                    setPresetSaveTargetId(existing?.id || null);
                    setPresetNameInput(defaultName);
                    setPresetNameModalOpen(true);
                  }}
                  className="px-3 py-1.5 text-sm rounded-lg bg-gray-100 text-gray-800 hover:bg-gray-200"
                >
                  {t('license.preset.saveCurrent')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!selectedPresetId) return;
                    setPresetDeleteTargetId(selectedPresetId);
                  }}
                  disabled={!selectedPresetId}
                  className="px-3 py-1.5 text-sm rounded-lg bg-red-50 text-red-600 hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {t('license.preset.delete')}
                </button>
              </div>
            </div>
            {resourceDetail ? (
              <>
                <div className="mb-4 inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1">
                  <button
                    type="button"
                    onClick={() => setActiveConfigTab('menu')}
                    className={`px-3 py-1.5 text-sm rounded-md ${
                      activeConfigTab === 'menu' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-600'
                    }`}
                  >
                    {t('license.detail.tabs.menu')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveConfigTab('feature')}
                    className={`px-3 py-1.5 text-sm rounded-md ${
                      activeConfigTab === 'feature' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-600'
                    }`}
                  >
                    {t('license.detail.tabs.feature')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveConfigTab('strategy')}
                    className={`px-3 py-1.5 text-sm rounded-md ${
                      activeConfigTab === 'strategy' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-600'
                    }`}
                  >
                    {t('license.detail.tabs.strategy')}
                  </button>
                </div>

                {activeConfigTab === 'menu' && (
                  <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                    <div className="border-b border-gray-100 bg-gray-50">
                      {resourceDetail.menu_json && typeof resourceDetail.menu_json === 'object' ? (
                        <div className="px-3 pt-2 flex flex-wrap gap-2">
                          {Object.keys(resourceDetail.menu_json).map((key) => {
                            const root = resourceDetail.menu_json[key];
                            if (!root) return null;
                            const label = root.name || key;
                            const isActive = (activeMenuRootKey || Object.keys(resourceDetail.menu_json)[0]) === key;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => setActiveMenuRootKey(key)}
                                className={`px-3 py-1.5 text-xs rounded-md border ${
                                  isActive
                                    ? 'bg-white text-blue-600 border-blue-500 shadow-sm'
                                    : 'bg-gray-100 text-gray-700 border-transparent hover:bg-gray-200'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="px-4 py-3 text-sm text-gray-400">
                          {t('license.detail.noMenuConfig')}
                        </div>
                      )}
                    </div>
                    <div className="h-64 overflow-y-auto">
                      {resourceDetail.menu_json && typeof resourceDetail.menu_json === 'object' ? (
                        <ul className="divide-y divide-gray-100">
                          {(() => {
                            const keys = Object.keys(resourceDetail.menu_json);
                            if (keys.length === 0) return null;
                            const rootKey = activeMenuRootKey && keys.includes(activeMenuRootKey)
                              ? activeMenuRootKey
                              : keys[0];
                            const root = resourceDetail.menu_json[rootKey];
                            if (!root) return null;

                            const collectDescendants = (item: any, acc: string[]) => {
                              const uid = item.uid;
                              if (uid) {
                                acc.push(uid);
                              }
                              if (Array.isArray(item.children)) {
                                item.children.forEach((child: any) => collectDescendants(child, acc));
                              }
                            };

                            const collectAncestors = (item: any, targetUid: string, path: string[], result: string[]) => {
                              const currentPath = item.uid ? [...path, item.uid] : path;
                              if (item.uid === targetUid) {
                                currentPath.forEach((u) => {
                                  if (!result.includes(u)) {
                                    result.push(u);
                                  }
                                });
                              }
                              if (Array.isArray(item.children)) {
                                item.children.forEach((child: any) =>
                                  collectAncestors(child, targetUid, currentPath, result)
                                );
                              }
                            };

                            const renderItem = (item: any, level: number) => {
                              const uid = item.uid || '';
                              const name = item.name || uid || rootKey;
                              const checked = uid && selectedMenuUids.includes(uid);
                              return (
                                <li key={uid || name + level} className="px-4 py-2">
                                  <div
                                    className="flex items-center justify-between gap-3"
                                    style={{ paddingLeft: `${(level - 1) * 16}px` }}
                                  >
                                    <label className="flex items-center gap-3 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={!!uid && checked}
                                        onChange={() => {
                                          if (!uid) return;
                                          const descendants: string[] = [];
                                          collectDescendants(item, descendants);
                                          const ancestors: string[] = [];
                                          collectAncestors(root, uid, [], ancestors);
                                          const allToAdd = Array.from(new Set([...descendants, ...ancestors]));
                                          setSelectedMenuUids((prev) => {
                                            const isChecked = prev.includes(uid);
                                            if (!isChecked) {
                                              return Array.from(new Set([...prev, ...allToAdd]));
                                            }
                                            const removeSet = new Set(descendants);
                                            return prev.filter((v) => !removeSet.has(v));
                                          });
                                        }}
                                        className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                      />
                                      <div className="flex flex-col">
                                        <span className="text-sm font-medium text-gray-900 truncate">
                                          {name}
                                        </span>
                                        {uid && (
                                          <span className="text-xs font-mono text-gray-500 truncate">
                                            {uid}
                                          </span>
                                        )}
                                      </div>
                                    </label>
                                    <span className="text-xs text-gray-400">
                                      {Array.isArray(item.children) ? item.children.length : 0}
                                    </span>
                                  </div>
                                  {Array.isArray(item.children) && item.children.length > 0 && (
                                    <ul>
                                      {item.children.map((child: any) => renderItem(child, level + 1))}
                                    </ul>
                                  )}
                                </li>
                              );
                            };
                            return renderItem(root, 1);
                          })()}
                        </ul>
                      ) : (
                        <div className="h-full flex items-center justify-center text-sm text-gray-400">
                          {t('license.detail.noMenuConfig')}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {activeConfigTab === 'strategy' && (
                  <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                    <div className="border-b border-gray-100 bg-gray-50">
                      {Array.isArray(resourceDetail.strategy_json) && resourceDetail.strategy_json.length > 0 ? (
                        <div className="px-3 pt-2 flex flex-wrap gap-2">
                          {resourceDetail.strategy_json.map((s: any, idx: number) => {
                            const label = s.name || s.code || t('license.detail.tabs.strategy');
                            const isActive =
                              activeStrategyRootIndex >= 0 &&
                              activeStrategyRootIndex < resourceDetail.strategy_json.length
                                ? activeStrategyRootIndex === idx
                                : idx === 0;
                            return (
                              <button
                                key={s.code || idx}
                                type="button"
                                onClick={() => setActiveStrategyRootIndex(idx)}
                                className={`px-3 py-1.5 text-xs rounded-md border ${
                                  isActive
                                    ? 'bg-white text-blue-600 border-blue-500 shadow-sm'
                                    : 'bg-gray-100 text-gray-700 border-transparent hover:bg-gray-200'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="px-4 py-3 text-sm text-gray-400">
                          {t('license.detail.noStrategyItems')}
                        </div>
                      )}
                    </div>
                    <div className="h-64 overflow-y-auto">
                      {Array.isArray(resourceDetail.strategy_json) && resourceDetail.strategy_json.length > 0 ? (
                        <ul className="divide-y divide-gray-100">
                          {(() => {
                            const arr = resourceDetail.strategy_json;
                            if (!arr.length) return null;
                            const idx =
                              activeStrategyRootIndex >= 0 && activeStrategyRootIndex < arr.length
                                ? activeStrategyRootIndex
                                : 0;
                            const s = arr[idx];
                            if (!s) return null;
                            const code = s.code;
                            const topChecked = code && selectedStrategyCodes.includes(code);
                            return (
                              <li key={code || idx} className="px-4 py-3 space-y-2">
                                <div className="flex items-center justify-between gap-3">
                                  <label className="flex items-center gap-3 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={!!code && topChecked}
                                      onChange={() => {
                                        if (!code) return;
                                        const codes: string[] = [code];
                                        if (Array.isArray(s.children)) {
                                          s.children.forEach((child: any) => {
                                            if (child.code) {
                                              codes.push(child.code);
                                            }
                                          });
                                        }
                                        setSelectedStrategyCodes((prev) => {
                                          const isChecked = prev.includes(code);
                                          if (!isChecked) {
                                            return Array.from(new Set([...prev, ...codes]));
                                          }
                                          const removeSet = new Set(codes);
                                          return prev.filter((v) => !removeSet.has(v));
                                        });
                                      }}
                                      className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                    />
                                    <div className="flex flex-col">
                                      <span className="text-sm font-medium text-gray-900 truncate">
                                        {s.name || s.code}
                                      </span>
                                      {code && (
                                        <span className="text-xs font-mono text-gray-500 truncate">
                                          {code}
                                        </span>
                                      )}
                                    </div>
                                  </label>
                                  <span className="text-xs text-gray-400">
                                    {(s.children && s.children.length) || 0} {t('license.detail.items')}
                                  </span>
                                </div>
                                {Array.isArray(s.children) && s.children.length > 0 && (
                                  <ul className="pl-6 border-l border-gray-100 space-y-1">
                                    {s.children.map((child: any, cIdx: number) => {
                                      const childCode = child.code;
                                      const childChecked =
                                        childCode && selectedStrategyCodes.includes(childCode);
                                      return (
                                        <li key={childCode || cIdx} className="flex items-center justify-between gap-2">
                                          <label className="flex items-center gap-3 cursor-pointer flex-1">
                                            <input
                                              type="checkbox"
                                              checked={!!childCode && childChecked}
                                              onChange={() => {
                                                if (!childCode) return;
                                                setSelectedStrategyCodes((prev) => {
                                                  const isChecked = prev.includes(childCode);
                                                  let next = isChecked
                                                    ? prev.filter((v) => v !== childCode)
                                                    : [...prev, childCode];
                                                  if (!isChecked && code && !next.includes(code)) {
                                                    next.push(code);
                                                  }
                                                  return Array.from(new Set(next));
                                                });
                                              }}
                                              className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                            />
                                            <div className="flex flex-col">
                                              <span className="text-sm text-gray-900 truncate">
                                                {child.name || childCode}
                                              </span>
                                              {childCode && (
                                                <span className="text-xs font-mono text-gray-500 truncate">
                                                  {childCode}
                                                </span>
                                              )}
                                            </div>
                                          </label>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                )}
                              </li>
                            );
                          })()}
                        </ul>
                      ) : (
                        <div className="h-full flex items-center justify-center text-sm text-gray-400">
                          {t('license.detail.noStrategyItems')}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {activeConfigTab === 'feature' && (
                  <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-100 bg-gray-50 flex items-center justify-between">
                      <span className="text-sm font-semibold text-gray-800">
                        {t('license.detail.tabs.feature')}
                      </span>
                    </div>
                    <div className="h-64 overflow-y-auto">
                      {Array.isArray(resourceDetail.all_feature_json) && resourceDetail.all_feature_json.length > 0 ? (
                        <ul className="divide-y divide-gray-100">
                          {resourceDetail.all_feature_json.slice(0, 200).map((f: any, idx: number) => {
                            const code = f.configCode;
                            const checked = selectedFeatureCodes.includes(code);
                            return (
                              <li key={code || idx} className="px-4 py-3">
                                <label className="flex items-center justify-between gap-3 cursor-pointer">
                                  <div className="flex items-center gap-3">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => {
                                        setSelectedFeatureCodes((prev) =>
                                          checked ? prev.filter((v) => v !== code) : [...prev, code]
                                        );
                                      }}
                                      className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                    />
                                    <div className="flex flex-col">
                                      <span className="text-sm font-medium text-gray-900 truncate max-w-xs">
                                        {f.name}
                                      </span>
                                      <span className="text-xs font-mono text-gray-500 truncate max-w-xs">
                                        {code}
                                      </span>
                                    </div>
                                  </div>
                                  <span className="text-xs text-gray-400 truncate max-w-[160px]">
                                    {Array.isArray(f.group) ? f.group.join(', ') : f.group || '-'}
                                  </span>
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <div className="h-48 flex items-center justify-center text-sm text-gray-400">
                          {t('license.detail.noData')}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="bg-gray-50 p-4 rounded-lg text-center text-gray-500 border border-dashed border-gray-300">
                {t('license.editor.moduleHint')}
              </div>
            )}
          </StandardDrawerFormCard>
        </form>

        {presetNameModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40">
            <div className="bg-white rounded-xl shadow-2xl max-w-md w-full mx-4 overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
                <h3 className="text-lg font-semibold text-gray-900">
                  {t('license.preset.saveCurrent') || 'Save current as preset'}
                </h3>
                <button
                  type="button"
                  className="p-1 rounded-full hover:bg-gray-100 text-gray-500"
                  onClick={() => {
                    if (isSavingPreset) return;
                    setPresetNameModalOpen(false);
                    setPresetNameInput('');
                    setPresetSaveTargetId(null);
                  }}
                >
                  <X size={18} />
                </button>
              </div>
              <div className="px-6 py-5 space-y-3">
                <div className="text-sm text-gray-700">
                  {t('license.preset.namePrompt') || 'Please enter a name for this preset.'}
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">
                    {t('license.preset.name') || 'Preset name'}
                  </label>
                  <input
                    type="text"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    value={presetNameInput}
                    onChange={(e) => setPresetNameInput(e.target.value)}
                    autoFocus
                  />
                </div>
              </div>
              <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3 bg-gray-50">
                <button
                  type="button"
                  className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 bg-white border border-gray-200 hover:bg-gray-50"
                  disabled={isSavingPreset}
                  onClick={() => {
                    if (isSavingPreset) return;
                    setPresetNameModalOpen(false);
                    setPresetNameInput('');
                    setPresetSaveTargetId(null);
                  }}
                >
                  {t('common.cancel') || 'Cancel'}
                </button>
                <button
                  type="button"
                  className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-70 disabled:cursor-not-allowed"
                  disabled={isSavingPreset}
                  onClick={async () => {
                    const name = presetNameInput.trim();
                    if (!name) {
                      return;
                    }
                    try {
                      setIsSavingPreset(true);
                      const configJson = buildConfigJson();
                      if (presetSaveTargetId) {
                        const updated = await api.updateLicensePreset(presetSaveTargetId, {
                          name,
                          version: formData.version,
                          configJson,
                        });
                        setPresets((prev) =>
                          prev.map((p) => (p.id === presetSaveTargetId ? (updated as LicensePreset) : p))
                        );
                        setSelectedPresetId(presetSaveTargetId);
                      } else {
                        const created = await api.createLicensePreset({
                          name,
                          version: formData.version,
                          configJson,
                        });
                        const createdPreset = created as LicensePreset;
                        setPresets((prev) => [createdPreset, ...prev]);
                        setSelectedPresetId(createdPreset.id);
                      }
                      setPresetNameModalOpen(false);
                      setPresetNameInput('');
                      setPresetSaveTargetId(null);
                    } catch (error) {
                      console.error('Failed to save license preset:', error);
                    } finally {
                      setIsSavingPreset(false);
                    }
                  }}
                >
                  {t('common.confirm') || 'Confirm'}
                </button>
              </div>
            </div>
          </div>
        )}

        {presetDeleteTargetId && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40">
            <div className="bg-white rounded-xl shadow-2xl max-w-md w-full mx-4 overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
                <h3 className="text-lg font-semibold text-gray-900">
                  {t('license.preset.delete') || 'Delete preset'}
                </h3>
                <button
                  type="button"
                  className="p-1 rounded-full hover:bg-gray-100 text-gray-500"
                  onClick={() => {
                    if (isDeletingPreset) return;
                    setPresetDeleteTargetId(null);
                  }}
                >
                  <X size={18} />
                </button>
              </div>
              <div className="px-6 py-5 text-sm text-gray-700">
                {t('license.preset.confirmDelete') ||
                  'Are you sure you want to delete this preset?'}
              </div>
              <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3 bg-gray-50">
                <button
                  type="button"
                  className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 bg-white border border-gray-200 hover:bg-gray-50"
                  disabled={isDeletingPreset}
                  onClick={() => {
                    if (isDeletingPreset) return;
                    setPresetDeleteTargetId(null);
                  }}
                >
                  {t('common.cancel') || 'Cancel'}
                </button>
                <button
                  type="button"
                  className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-70 disabled:cursor-not-allowed"
                  disabled={isDeletingPreset}
                  onClick={async () => {
                    if (!presetDeleteTargetId) return;
                    try {
                      setIsDeletingPreset(true);
                      await api.deleteLicensePreset(presetDeleteTargetId);
                      setPresets((prev) => prev.filter((p) => p.id !== presetDeleteTargetId));
                      if (selectedPresetId === presetDeleteTargetId) {
                        setSelectedPresetId('');
                      }
                      setPresetDeleteTargetId(null);
                    } catch (error) {
                      console.error('Failed to delete license preset:', error);
                    } finally {
                      setIsDeletingPreset(false);
                    }
                  }}
                >
                  {t('common.delete') || 'Delete'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </StandardDrawer>
  );
};

export default LicenseEditor;
