import React, { useState, useCallback, useEffect } from 'react';
import { X, Save, Loader2 } from 'lucide-react';
import { useLanguage } from '../../../contexts/useLanguage';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import SearchableComboBox, { ComboBoxOption } from '../../uicontrols/SearchableComboBox';
import DatePicker from '../../uicontrols/DatePicker';
import { LicenseListItem } from './LicenseList';
import {
  decodeStrategyCodesHexToNames,
  encodeStrategyNamesToHex,
  collectDescendants,
  collectAncestors,
} from './licenseUtils';

interface LicenseEditorProps {
  isOpen: boolean;
  onClose: () => void;
  initialData?: Partial<LicenseListItem>;
  productLineId: string | null;
  onSaved?: () => void;
}

export interface LicenseFormData {
  id?: string;
  customerName: string;
  resourceVersionId: string;
  type: 'Production' | 'Trial' | 'Development';
  validFrom: string;
  validUntil: string;
  maxUsers: number;
  maxOrgs: number;
  licenseKey: string;
}

const LicenseEditor: React.FC<LicenseEditorProps> = ({
  isOpen,
  onClose,
  initialData,
  productLineId,
  onSaved,
}) => {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [activeTab, setActiveTab] = useState<'basic' | 'menu' | 'strategy'>('basic');
  const [activeMenuRootKey, setActiveMenuRootKey] = useState<string>('');
  const [selectedMenuUids, setSelectedMenuUids] = useState<string[]>([]);
  const [selectedStrategyCodes, setSelectedStrategyCodes] = useState<string[]>([]);
  const [selectedFeatureCodes, setSelectedFeatureCodes] = useState<string[]>([]);
  const [initializedFromConfig, setInitializedFromConfig] = useState(false);
  const [resourceDetail, setResourceDetail] = useState<any | null>(null);
  const [resources, setResources] = useState<any[]>([]);

  const getDefaultFormData = useCallback((): LicenseFormData => {
    const data = initialData || {};
    return {
      id: data.id,
      customerName: data.customerName || '',
      resourceVersionId: data.resourceVersionId || '',
      type: (data.type as 'Production' | 'Trial' | 'Development') || 'Production',
      validFrom: data.validFrom || '',
      validUntil: data.validUntil || '',
      maxUsers: data.maxUsers ?? 100,
      maxOrgs: data.maxOrgs ?? 10,
      licenseKey: data.licenseKey || '',
    };
  }, [initialData]);

  const [formData, setFormData] = useState<LicenseFormData>(getDefaultFormData);

  useEffect(() => {
    if (isOpen) {
      setFormData(getDefaultFormData());
      setErrors({});
      setSelectedMenuUids([]);
      setSelectedStrategyCodes([]);
      setSelectedFeatureCodes([]);
      setInitializedFromConfig(false);
      setActiveMenuRootKey('');
      setActiveTab('basic');
      setResourceDetail(null);
    }
  }, [isOpen, getDefaultFormData]);

  useEffect(() => {
    const loadResources = async () => {
      if (!isOpen || !productLineId) return;
      try {
        const data = await deliveryCenterApi.getLicenseResources(productLineId);
        setResources(data || []);
      } catch (e) {
        console.error('Failed to load license resources:', e);
        setResources([]);
      }
    };
    loadResources();
  }, [isOpen, productLineId]);

  useEffect(() => {
    const loadResourceDetail = async () => {
      if (!isOpen || !formData.resourceVersionId) {
        setResourceDetail(null);
        return;
      }
      try {
        const detail = await deliveryCenterApi.getLicenseResourceVersion(formData.resourceVersionId, productLineId);
        setResourceDetail(detail);

        if (!initializedFromConfig && detail) {
          const cfg = initialData?.configJson || {};

          if ((formData.maxUsers === 0 || formData.maxUsers === 100) && typeof cfg.maxEmpAmount === 'number') {
            setFormData((prev) => ({ ...prev, maxUsers: cfg.maxEmpAmount }));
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
                  if (uid) menus.push(uid);
                  if (Array.isArray(item.children)) collectMenuUids(item.children);
                });
              };
              Object.keys(detail.menu_json).forEach((key) => {
                const item = detail.menu_json[key];
                if (!item) return;
                if (item.uid) menus.push(item.uid);
                if (Array.isArray(item.children)) collectMenuUids(item.children);
              });
              menusFromCfg = menus;
            }
            setSelectedMenuUids(Array.from(new Set(menusFromCfg)));
          }

          setInitializedFromConfig(true);

          if (detail.menu_json && typeof detail.menu_json === 'object') {
            const keys = Object.keys(detail.menu_json);
            if (keys.length > 0) {
              setActiveMenuRootKey(keys[0]);
            }
          }
        }
      } catch (e) {
        console.error('Failed to load resource detail:', e);
        setResourceDetail(null);
      }
    };
    loadResourceDetail();
  }, [isOpen, formData.resourceVersionId, initializedFromConfig, initialData]);

  const buildConfigJson = useCallback(() => {
    const strategyCodesHex = encodeStrategyNamesToHex(selectedStrategyCodes);
    return {
      maxEmpAmount: formData.maxUsers,
      onlineLimitMode: 'MAX',
      onlineEmpAmount: formData.maxUsers,
      featureConfigCodes: selectedFeatureCodes,
      strategyCodes: strategyCodesHex,
      menuUids: selectedMenuUids,
    };
  }, [formData.maxUsers, selectedFeatureCodes, selectedStrategyCodes, selectedMenuUids]);

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.customerName.trim()) {
      newErrors.customerName = t('deliveryCenter.license.editor.customerNameRequired') || 'Customer name is required';
    }

    if (!formData.validFrom) {
      newErrors.validFrom = t('deliveryCenter.license.editor.validFromRequired') || 'Valid from date is required';
    }

    if (!formData.validUntil) {
      newErrors.validUntil = t('deliveryCenter.license.editor.validUntilRequired') || 'Valid until date is required';
    }

    if (formData.validFrom && formData.validUntil && formData.validFrom >= formData.validUntil) {
      newErrors.validUntil = t('deliveryCenter.license.editor.validUntilAfterFrom') || 'Valid until must be after valid from';
    }

    if (formData.maxUsers < 0) {
      newErrors.maxUsers = t('deliveryCenter.license.editor.maxUsersPositive') || 'Max users must be a positive number';
    }

    if (formData.maxOrgs < 0) {
      newErrors.maxOrgs = t('deliveryCenter.license.editor.maxOrgsPositive') || 'Max orgs must be a positive number';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();

    if (!validate()) return;

    setLoading(true);
    try {
      const payload = {
        customerName: formData.customerName,
        resourceVersionId: formData.resourceVersionId || undefined,
        type: formData.type,
        validFrom: formData.validFrom,
        validUntil: formData.validUntil,
        maxUsers: formData.maxUsers,
        maxOrgs: formData.maxOrgs,
        licenseKey: formData.licenseKey || undefined,
        configJson: buildConfigJson(),
      };

      if (formData.id) {
        await deliveryCenterApi.updateLicense(formData.id, payload, productLineId);
      } else {
        await deliveryCenterApi.createLicense(payload, productLineId);
      }

      onSaved?.();
      onClose();
    } catch (error) {
      console.error('Failed to save license:', error);
    } finally {
      setLoading(false);
    }
  };

  const renderMenuItem = (item: any, level: number) => {
    const uid = item.uid || '';
    const name = item.name || uid || '';
    const checked = uid && selectedMenuUids.includes(uid);
    return (
      <li key={uid || name + level} className="px-4 py-2">
        <div className="flex items-center justify-between gap-3" style={{ paddingLeft: `${(level - 1) * 16}px` }}>
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={!!uid && checked}
              onChange={() => {
                if (!uid) return;
                const descendants: string[] = [];
                collectDescendants(item, descendants);
                const ancestors: string[] = [];
                collectAncestors(resourceDetail.menu_json[activeMenuRootKey], uid, [], ancestors);
                const allToAdd = Array.from(new Set([...descendants, ...ancestors]));
                setSelectedMenuUids((prev) => {
                  const isChecked = prev.includes(uid);
                  if (!isChecked) return Array.from(new Set([...prev, ...allToAdd]));
                  const removeSet = new Set(descendants);
                  return prev.filter((v) => !removeSet.has(v));
                });
              }}
              className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
            />
            <div className="flex flex-col">
              <span className="text-sm font-medium text-gray-900 truncate">{name}</span>
              {uid && <span className="text-xs font-mono text-gray-500 truncate">{uid}</span>}
            </div>
          </label>
          <span className="text-xs text-gray-400">{Array.isArray(item.children) ? item.children.length : 0}</span>
        </div>
        {Array.isArray(item.children) && item.children.length > 0 && (
          <ul>{item.children.map((child: any) => renderMenuItem(child, level + 1))}</ul>
        )}
      </li>
    );
  };

  if (!isOpen) return null;

  const drawerTitle = formData.id
    ? t('deliveryCenter.license.editor.editTitle') || 'Edit License'
    : t('deliveryCenter.license.editor.createTitle') || 'Create License';

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={drawerTitle}
      widthClass="ExtraWideDrawerWidth"
      headerIcon={<X size={20} />}
      footer={
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
          >
            {t('common.cancel') || 'Cancel'}
          </button>
          <button
            type="submit"
            form="license-editor-form"
            disabled={loading}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2 disabled:opacity-50"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            {loading
              ? t('deliveryCenter.license.editor.saving') || 'Saving...'
              : t('deliveryCenter.license.editor.save') || 'Save'}
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Tab Buttons */}
        <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1">
          <button
            type="button"
            onClick={() => setActiveTab('basic')}
            className={`px-4 py-2 text-sm rounded-md font-medium ${
              activeTab === 'basic' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            {t('deliveryCenter.license.tabs.basic') || 'Basic'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('menu')}
            className={`px-4 py-2 text-sm rounded-md font-medium ${
              activeTab === 'menu' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            {t('deliveryCenter.license.tabs.menu') || 'Menu'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('strategy')}
            className={`px-4 py-2 text-sm rounded-md font-medium ${
              activeTab === 'strategy' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            {t('deliveryCenter.license.tabs.strategy') || 'Strategy'}
          </button>
        </div>

        <form id="license-editor-form" onSubmit={handleSubmit}>
          {/* Basic Tab */}
          {activeTab === 'basic' && (
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">
                    {t('deliveryCenter.license.editor.customerName') || 'Customer Name'}
                    <span className="text-red-500 ml-1">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.customerName}
                    onChange={(e) => setFormData({ ...formData, customerName: e.target.value })}
                    className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                      errors.customerName ? 'border-red-500' : 'border-gray-300'
                    }`}
                    placeholder={t('deliveryCenter.license.editor.customerNamePlaceholder') || 'Enter customer name'}
                  />
                  {errors.customerName && <p className="mt-1 text-xs text-red-500">{errors.customerName}</p>}
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">
                    {t('deliveryCenter.license.editor.type') || 'Type'}
                    <span className="text-red-500 ml-1">*</span>
                  </label>
                  <select
                    value={formData.type}
                    onChange={(e) => setFormData({ ...formData, type: e.target.value as any })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  >
                    <option value="Production">{t('deliveryCenter.license.editor.typeProduction') || 'Production'}</option>
                    <option value="Trial">{t('deliveryCenter.license.editor.typeTrial') || 'Trial'}</option>
                    <option value="Development">{t('deliveryCenter.license.editor.typeDevelopment') || 'Development'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">
                    {t('deliveryCenter.license.editor.resourceVersionId') || 'Resource Version'}
                  </label>
                  <SearchableComboBox
                    options={resources.map((r: any): ComboBoxOption => ({ value: r.id, label: r.version }))}
                    value={formData.resourceVersionId}
                    onValueChange={(value) => {
                      setFormData({ ...formData, resourceVersionId: value });
                      setInitializedFromConfig(false);
                    }}
                    placeholder={t('deliveryCenter.license.editor.resourceVersionPlaceholder') || 'Select or search resource version'}
                    emptyMessage={t('deliveryCenter.license.editor.noResourceVersions') || 'No resource versions available'}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">
                    {t('deliveryCenter.license.editor.licenseKey') || 'License Key'}
                  </label>
                  <input
                    type="text"
                    value={formData.licenseKey}
                    onChange={(e) => setFormData({ ...formData, licenseKey: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder={t('deliveryCenter.license.editor.licenseKeyPlaceholder') || 'Enter license key (optional)'}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">
                    {t('deliveryCenter.license.editor.validFrom') || 'Valid From'}
                    <span className="text-red-500 ml-1">*</span>
                  </label>
                  <DatePicker
                    value={formData.validFrom}
                    onChange={(date) => setFormData({ ...formData, validFrom: date })}
                    className={errors.validFrom ? 'border-red-500' : ''}
                  />
                  {errors.validFrom && <p className="mt-1 text-xs text-red-500">{errors.validFrom}</p>}
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">
                    {t('deliveryCenter.license.editor.validUntil') || 'Valid Until'}
                    <span className="text-red-500 ml-1">*</span>
                  </label>
                  <DatePicker
                    value={formData.validUntil}
                    onChange={(date) => setFormData({ ...formData, validUntil: date })}
                    min={formData.validFrom}
                    className={errors.validUntil ? 'border-red-500' : ''}
                  />
                  {errors.validUntil && <p className="mt-1 text-xs text-red-500">{errors.validUntil}</p>}
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">
                    {t('deliveryCenter.license.editor.maxUsers') || 'Max Users'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formData.maxUsers}
                    onChange={(e) => setFormData({ ...formData, maxUsers: parseInt(e.target.value, 10) || 0 })}
                    className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                      errors.maxUsers ? 'border-red-500' : 'border-gray-300'
                    }`}
                  />
                  {errors.maxUsers && <p className="mt-1 text-xs text-red-500">{errors.maxUsers}</p>}
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">
                    {t('deliveryCenter.license.editor.maxOrgs') || 'Max Organizations'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formData.maxOrgs}
                    onChange={(e) => setFormData({ ...formData, maxOrgs: parseInt(e.target.value, 10) || 0 })}
                    className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                      errors.maxOrgs ? 'border-red-500' : 'border-gray-300'
                    }`}
                  />
                  {errors.maxOrgs && <p className="mt-1 text-xs text-red-500">{errors.maxOrgs}</p>}
                </div>
              </div>
            </div>
          )}

          {/* Menu Tab */}
          {activeTab === 'menu' && (
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <div className="border border-gray-200 rounded-lg overflow-hidden">
                <div className="border-b border-gray-100 bg-gray-50/50">
                  {resourceDetail?.menu_json && typeof resourceDetail.menu_json === 'object' ? (
                    <div className="px-4 pt-3 flex flex-wrap gap-2">
                      {Object.keys(resourceDetail.menu_json).map((key) => {
                        const root = resourceDetail.menu_json[key];
                        const label = root?.name || key;
                        const isActive = (activeMenuRootKey || Object.keys(resourceDetail.menu_json)[0]) === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setActiveMenuRootKey(key)}
                            className={`px-3 py-1.5 text-xs rounded-md border font-medium ${
                              isActive
                                ? 'bg-white text-blue-600 border-blue-500 shadow-sm'
                                : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="px-4 py-3 text-sm text-gray-400">
                      {t('deliveryCenter.license.editor.noMenuConfig') || 'No menu configuration available'}
                    </div>
                  )}
                </div>
                <div className="h-72 overflow-y-auto">
                  {resourceDetail?.menu_json && typeof resourceDetail.menu_json === 'object' ? (
                    <ul className="divide-y divide-gray-100">
                      {(() => {
                        const keys = Object.keys(resourceDetail.menu_json);
                        if (keys.length === 0) return null;
                        const rootKey = activeMenuRootKey && keys.includes(activeMenuRootKey) ? activeMenuRootKey : keys[0];
                        const root = resourceDetail.menu_json[rootKey];
                        if (!root) return null;
                        return renderMenuItem(root, 1);
                      })()}
                    </ul>
                  ) : (
                    <div className="h-full flex items-center justify-center text-sm text-gray-400">
                      {t('deliveryCenter.license.editor.noMenuConfig') || 'No menu configuration available'}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Strategy Tab */}
          {activeTab === 'strategy' && (
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <div className="border border-gray-200 rounded-lg overflow-hidden">
                <div className="h-72 overflow-y-auto">
                  {resourceDetail?.strategy_json && Array.isArray(resourceDetail.strategy_json) && resourceDetail.strategy_json.length > 0 ? (
                    <ul className="divide-y divide-gray-100">
                      {resourceDetail.strategy_json.map((s: any, idx: number) => {
                        const code = s.code;
                        const topChecked = code && selectedStrategyCodes.includes(code);
                        return (
                          <li key={code || idx} className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <input
                                type="checkbox"
                                checked={!!code && topChecked}
                                onChange={() => {
                                  if (!code) return;
                                  const codes: string[] = [code];
                                  if (Array.isArray(s.children)) {
                                    s.children.forEach((child: any) => {
                                      if (child.code) codes.push(child.code);
                                    });
                                  }
                                  setSelectedStrategyCodes((prev) => {
                                    const isChecked = prev.includes(code);
                                    if (!isChecked) return Array.from(new Set([...prev, ...codes]));
                                    const removeSet = new Set(codes);
                                    return prev.filter((v) => !removeSet.has(v));
                                  });
                                }}
                                className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                              />
                              <span className="text-sm font-semibold text-gray-900">{s.name || s.code}</span>
                              <span className="text-xs text-gray-400">({s.children?.length || 0})</span>
                            </div>
                            {Array.isArray(s.children) && s.children.length > 0 && (
                              <ul className="pl-7 mt-2 space-y-1.5">
                                {s.children.map((child: any, cIdx: number) => {
                                  const childCode = child.code;
                                  const childChecked = childCode && selectedStrategyCodes.includes(childCode);
                                  return (
                                    <li key={childCode || cIdx} className="flex items-center gap-3 py-1.5">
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
                                            if (!isChecked && code && !next.includes(code)) next.push(code);
                                            return Array.from(new Set(next));
                                          });
                                        }}
                                        className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                      />
                                      <span className="text-sm text-gray-700">{child.name || childCode}</span>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <div className="h-full flex items-center justify-center text-sm text-gray-400">
                      {t('deliveryCenter.license.editor.noStrategyConfig') || 'No strategy configuration available'}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </form>
      </div>
    </StandardDrawer>
  );
};

export default LicenseEditor;
