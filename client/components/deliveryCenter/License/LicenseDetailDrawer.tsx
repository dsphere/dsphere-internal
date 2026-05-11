import { useState } from 'react';
import { X } from 'lucide-react';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import { useLanguage } from '../../../contexts/useLanguage';
import { LicenseListItem, computeLicenseStatus, LicenseStatus } from './LicenseList';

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

interface LicenseDetailDrawerProps {
  open: boolean;
  license: LicenseListItem | null;
  onClose: () => void;
}

export default function LicenseDetailDrawer({ open, license, onClose }: LicenseDetailDrawerProps) {
  const { t } = useLanguage();

  const [activeTab, setActiveTab] = useState<'basic' | 'menu' | 'strategy'>('basic');
  const [activeMenuRootKey, setActiveMenuRootKey] = useState<string>('');
  const [activeStrategyIndex, setActiveStrategyIndex] = useState<number>(0);

  const menuJson = (license as any)?.menuJson || (license as any)?.menu_json;
  const strategyJson = (license as any)?.strategyJson || (license as any)?.strategy_json;
  const configJson = (license as any)?.configJson || (license as any)?.config_json;

  const menuUidsFromConfig: string[] = configJson?.menuUids || [];
  const collectDescendantsUids = (item: any, acc: Set<string>) => {
    if (item.uid && menuUidsFromConfig.includes(item.uid)) acc.add(item.uid);
    if (Array.isArray(item.children)) item.children.forEach((c: any) => collectDescendantsUids(c, acc));
  };
  const selectedMenuUidsSet = new Set<string>();
  if (menuJson && typeof menuJson === 'object') {
    Object.values(menuJson).forEach((root: any) => collectDescendantsUids(root, selectedMenuUidsSet));
  }

  const rawStrategyCodes = configJson?.strategyCodes;
  const strategyCodesArr: string[] = Array.isArray(rawStrategyCodes)
    ? rawStrategyCodes
    : typeof rawStrategyCodes === 'string'
      ? decodeStrategyCodesHexToNames(rawStrategyCodes)
      : [];

  const computedStatus = license ? computeLicenseStatus(license) : 'Expired';

  const statusStyleMap: Record<LicenseStatus, string> = {
    Active: 'bg-green-100 text-green-700 border-green-200',
    Expiring: 'bg-yellow-100 text-yellow-700 border-yellow-200',
    Expired: 'bg-red-100 text-red-700 border-red-200',
    Pending: 'bg-blue-100 text-blue-700 border-blue-200',
  };

  const statusLabelKey: Record<LicenseStatus, string> = {
    Active: 'deliveryCenter.license.active',
    Expiring: 'deliveryCenter.license.expiring',
    Expired: 'deliveryCenter.license.expired',
    Pending: 'deliveryCenter.license.pending',
  };

  const renderTabButtons = () => (
    <div className="mb-6 inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1">
      <button onClick={() => setActiveTab('basic')}
        className={`px-4 py-2 text-sm rounded-md font-medium ${activeTab === 'basic' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-600 hover:text-gray-900'}`}>
        {t('deliveryCenter.license.tabs.basic')}
      </button>
      <button onClick={() => setActiveTab('menu')}
        className={`px-4 py-2 text-sm rounded-md font-medium ${activeTab === 'menu' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-600 hover:text-gray-900'}`}>
        {t('deliveryCenter.license.tabs.menu')}
      </button>
      <button onClick={() => setActiveTab('strategy')}
        className={`px-4 py-2 text-sm rounded-md font-medium ${activeTab === 'strategy' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-600 hover:text-gray-900'}`}>
        {t('deliveryCenter.license.tabs.strategy')}
      </button>
    </div>
  );

  return (
    <StandardDrawer
      isOpen={open}
      onClose={onClose}
      title={t('deliveryCenter.license.detailTitle')}
      widthClass="ExtraWideDrawerWidth"
      headerIcon={<X size={20} />}
    >
      <div className="space-y-6">
        {renderTabButtons()}

        {/* Basic Info Tab */}
        {activeTab === 'basic' && (
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
              {t('deliveryCenter.license.tabs.basic')}
            </h3>
            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
              <div>
                <div className="text-xs font-medium text-gray-500 mb-1">{t('deliveryCenter.license.customer')}</div>
                <div className="text-sm text-gray-900">{license?.customerName || (license as any)?.customer_name || '-'}</div>
              </div>
              <div>
                <div className="text-xs font-medium text-gray-500 mb-1">{t('deliveryCenter.license.contractNo')}</div>
                <div className="text-sm text-gray-900">{(license as any)?.contract_no || '-'}</div>
              </div>
              <div>
                <div className="text-xs font-medium text-gray-500 mb-1">{t('deliveryCenter.license.resourceVersion')}</div>
                <div className="text-sm text-gray-900">{license?.resourceVersion || '-'}</div>
              </div>
              <div>
                <div className="text-xs font-medium text-gray-500 mb-1">{t('deliveryCenter.license.status')}</div>
                <div className="mt-0.5">
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${statusStyleMap[computedStatus]}`}>
                    {t(statusLabelKey[computedStatus])}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-gray-500 mb-1">{t('deliveryCenter.license.effectiveDate')}</div>
                <div className="text-sm text-gray-900">{license?.validFrom || (license as any)?.valid_from || '-'}</div>
              </div>
              <div>
                <div className="text-xs font-medium text-gray-500 mb-1">{t('deliveryCenter.license.expiryDate')}</div>
                <div className="text-sm text-gray-900">{license?.validUntil || (license as any)?.valid_until || '-'}</div>
              </div>
              <div>
                <div className="text-xs font-medium text-gray-500 mb-1">{t('deliveryCenter.license.maxUsers')}</div>
                <div className="text-sm text-gray-900">{license?.maxUsers ?? (license as any)?.max_users ?? '-'}</div>
              </div>
              <div>
                <div className="text-xs font-medium text-gray-500 mb-1">{t('deliveryCenter.license.maxOrgs')}</div>
                <div className="text-sm text-gray-900">{license?.maxOrgs ?? (license as any)?.max_orgs ?? '-'}</div>
              </div>
            </div>
          </div>
        )}

        {/* Menu Tab */}
        {activeTab === 'menu' && (
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
              {t('deliveryCenter.license.tabs.menu')}
            </h3>
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              {/* Root selector */}
              <div className="border-b border-gray-100 bg-gray-50/50">
                {menuJson && typeof menuJson === 'object' ? (
                  <div className="px-4 pt-3 flex flex-wrap gap-2">
                    {Object.keys(menuJson).map((key) => {
                      const root = menuJson[key];
                      const isActive = (activeMenuRootKey || Object.keys(menuJson)[0]) === key;
                      return (
                        <button key={key} onClick={() => setActiveMenuRootKey(key)}
                          className={`px-3 py-1.5 text-xs rounded-md border font-medium ${isActive ? 'bg-white text-blue-600 border-blue-500 shadow-sm' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}>
                          {root?.name || key}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="px-4 py-6 text-sm text-gray-400 text-center">{t('deliveryCenter.license.noMenuInfo')}</div>
                )}
              </div>
              {/* Tree */}
              <div className="h-72 overflow-y-auto">
                {menuJson && typeof menuJson === 'object' ? (
                  <ul className="divide-y divide-gray-100">
                    {(() => {
                      const keys = Object.keys(menuJson);
                      const rootKey = activeMenuRootKey && keys.includes(activeMenuRootKey) ? activeMenuRootKey : keys[0];
                      const root = menuJson[rootKey];
                      if (!root) return null;
                      const renderItem = (item: any, level: number): React.ReactNode => {
                        const uid = item.uid || '';
                        const name = item.name || uid || rootKey;
                        const hasChildren = Array.isArray(item.children) && item.children.length > 0;
                        return (
                          <li key={uid || name + level}>
                            <div className="flex items-center gap-3 px-4 py-2.5" style={{ paddingLeft: `${(level - 1) * 20 + 16}px` }}>
                              <span className={`w-4 h-4 rounded border flex-shrink-0 ${selectedMenuUidsSet.has(uid) ? 'bg-blue-500 border-blue-500' : 'bg-white border-gray-300'}`} />
                              <span className="text-sm text-gray-800 font-medium">{name}</span>
                              {hasChildren && <span className="text-xs text-gray-400 ml-1">({item.children.length})</span>}
                            </div>
                            {hasChildren && (
                              <ul className="border-l border-gray-100 ml-4">
                                {item.children.map((child: any) => renderItem(child, level + 1))}
                              </ul>
                            )}
                          </li>
                        );
                      };
                      return root && renderItem(root, 1);
                    })()}
                  </ul>
                ) : (
                  <div className="flex items-center justify-center h-48 text-sm text-gray-400">{t('deliveryCenter.license.noMenuInfo')}</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Strategy Tab */}
        {activeTab === 'strategy' && (
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
              {t('deliveryCenter.license.tabs.strategy')}
            </h3>
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              {/* Category selector */}
              <div className="border-b border-gray-100 bg-gray-50/50">
                {Array.isArray(strategyJson) && strategyJson.length > 0 ? (
                  <div className="px-4 pt-3 flex flex-wrap gap-2">
                    {strategyJson.map((s: any, idx: number) => (
                      <button key={s.code || idx} onClick={() => setActiveStrategyIndex(idx)}
                        className={`px-3 py-1.5 text-xs rounded-md border font-medium ${activeStrategyIndex === idx ? 'bg-white text-blue-600 border-blue-500 shadow-sm' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}>
                        {s.name || s.code || t('deliveryCenter.license.tabs.strategy')}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="px-4 py-6 text-sm text-gray-400 text-center">{t('deliveryCenter.license.noStrategyInfo')}</div>
                )}
              </div>
              {/* Two-level list */}
              <div className="h-72 overflow-y-auto">
                {Array.isArray(strategyJson) && strategyJson.length > 0 ? (
                  <ul className="divide-y divide-gray-100">
                    {(() => {
                      const s = strategyJson[activeStrategyIndex];
                      if (!s) return null;
                      const topChecked = s.code && strategyCodesArr.includes(s.code);
                      return (
                        <li key={s.code || activeStrategyIndex} className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <span className={`w-4 h-4 rounded border flex-shrink-0 ${topChecked ? 'bg-blue-500 border-blue-500' : 'bg-white border-gray-300'}`} />
                            <span className="text-sm font-semibold text-gray-900">{s.name || s.code}</span>
                            <span className="text-xs text-gray-400 ml-1">({s.children?.length || 0})</span>
                          </div>
                          {Array.isArray(s.children) && s.children.length > 0 && (
                            <ul className="pl-7 mt-2 space-y-1.5">
                              {s.children.map((child: any, cIdx: number) => {
                                const childChecked = child.code && strategyCodesArr.includes(child.code);
                                return (
                                  <li key={child.code || cIdx} className="flex items-center gap-3 py-1.5">
                                    <span className={`w-4 h-4 rounded border flex-shrink-0 ${childChecked ? 'bg-blue-500 border-blue-500' : 'bg-white border-gray-300'}`} />
                                    <span className="text-sm text-gray-700">{child.name || child.code}</span>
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
                  <div className="flex items-center justify-center h-48 text-sm text-gray-400">{t('deliveryCenter.license.noStrategyInfo')}</div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </StandardDrawer>
  );
}
