import React from 'react';
import { Filter, RefreshCw } from 'lucide-react';
import { parseMenuJsonToRootRecord } from '../../../utils/resourceVersionMenuStrategyParse';
import {
  getFeatureConfigCode,
  getMenuUidsFromFeature,
  normalizeAllFeaturesJson,
  normalizeFeatureJsonForStructuredView,
} from './ProductStructureDataUtils';

type Translator = (key: string) => string;

export type MatrixFilterState =
  | { type: 'none' }
  | { type: 'menu'; value: string }
  | { type: 'feature'; value: string };

interface ProductStructureFullMatrixViewProps {
  menuJsonRaw: unknown;
  allFeatureJsonRaw: unknown;
  featureJsonRaw: unknown;
  filterState: MatrixFilterState;
  setFilterState: React.Dispatch<React.SetStateAction<MatrixFilterState>>;
  t: Translator;
}

export default function ProductStructureFullMatrixView({
  menuJsonRaw,
  allFeatureJsonRaw,
  featureJsonRaw,
  filterState,
  setFilterState,
  t,
}: ProductStructureFullMatrixViewProps): React.ReactElement | null {
  const menuJson = parseMenuJsonToRootRecord(menuJsonRaw);
  if (!menuJson || Object.keys(menuJson).length === 0) return null;

  const fromAll = normalizeAllFeaturesJson(allFeatureJsonRaw);
  const fromFeat =
    fromAll.length === 0 ? normalizeFeatureJsonForStructuredView(featureJsonRaw) : [];
  const allFeatures = fromAll.length > 0 ? fromAll : fromFeat;
  if (allFeatures.length === 0) return null;

  const flattenedMenus: { name: string; uid: string; level: number; parentUid?: string }[] = [];
  const menuParentMap = new Map<string, string>();

  const flattenRecursive = (items: any[], level: number, parentUid?: string) => {
    items.forEach((item) => {
      flattenedMenus.push({ name: item.name, uid: item.uid, level, parentUid });
      if (parentUid) {
        menuParentMap.set(item.uid, parentUid);
      }
      if (item.children && Array.isArray(item.children)) {
        flattenRecursive(item.children, level + 1, item.uid);
      }
    });
  };

  Object.keys(menuJson).forEach((key) => {
    const l1 = menuJson[key];
    const uid1 = l1.uid || key;
    flattenedMenus.push({ name: l1.name || key, uid: uid1, level: 1 });
    if (l1.children && Array.isArray(l1.children)) {
      flattenRecursive(l1.children, 2, uid1);
    }
  });

  const getAncestors = (uid: string): Set<string> => {
    const ancestors = new Set<string>();
    let curr = uid;
    while (menuParentMap.has(curr)) {
      const p = menuParentMap.get(curr)!;
      ancestors.add(p);
      curr = p;
    }
    return ancestors;
  };

  const getDescendants = (targetUid: string): Set<string> => {
    const descendants = new Set<string>();
    const startIndex = flattenedMenus.findIndex((m) => m.uid === targetUid);
    if (startIndex === -1) return descendants;
    const targetLevel = flattenedMenus[startIndex].level;
    for (let i = startIndex + 1; i < flattenedMenus.length; i++) {
      if (flattenedMenus[i].level <= targetLevel) break;
      descendants.add(flattenedMenus[i].uid);
    }
    return descendants;
  };

  const featureCodeToNameMap = new Map<string, string>();
  allFeatures.forEach((f) => {
    const code = getFeatureConfigCode(f);
    if (code) featureCodeToNameMap.set(code, f.name ?? code);
  });

  const featureMutexMap = new Map<string, Set<string>>();
  allFeatures.forEach((f) => {
    const code = getFeatureConfigCode(f);
    if (!code) return;
    if (f.mutexEl && Array.isArray(f.mutexEl)) {
      f.mutexEl.forEach((mutexCode: string) => {
        if (!featureMutexMap.has(code)) {
          featureMutexMap.set(code, new Set());
        }
        featureMutexMap.get(code)!.add(mutexCode);

        if (!featureMutexMap.has(mutexCode)) {
          featureMutexMap.set(mutexCode, new Set());
        }
        featureMutexMap.get(mutexCode)!.add(code);
      });
    }
  });

  let finalMenus = flattenedMenus;
  let finalFeatures = allFeatures;

  if (filterState.type === 'menu') {
    const targetUid = filterState.value;
    const ancestors = getAncestors(targetUid);
    const descendants = getDescendants(targetUid);
    const visibleUids = new Set([targetUid, ...ancestors, ...descendants]);

    finalMenus = flattenedMenus.filter((m) => visibleUids.has(m.uid));
    finalFeatures = allFeatures.filter((f) => {
      const uids = getMenuUidsFromFeature(f);
      if (uids.length === 0) return false;
      return uids.some((uid: string) => visibleUids.has(uid));
    });
  } else if (filterState.type === 'feature') {
    const targetCode = filterState.value;
    const mutexCodes = featureMutexMap.get(targetCode) || new Set();
    const visibleFeatureCodes = new Set([targetCode, ...mutexCodes]);

    finalFeatures = allFeatures.filter((f) => visibleFeatureCodes.has(getFeatureConfigCode(f)));

    const visibleMenuUids = new Set<string>();
    finalFeatures.forEach((f) => {
      getMenuUidsFromFeature(f).forEach((uid: string) => visibleMenuUids.add(uid));
    });

    const menusWithContext = new Set<string>(visibleMenuUids);
    visibleMenuUids.forEach((uid) => {
      const parents = getAncestors(uid);
      parents.forEach((p) => menusWithContext.add(p));
    });

    finalMenus = flattenedMenus.filter((m) => menusWithContext.has(m.uid));
  }

  return (
    <div className="flex h-full min-h-[420px] flex-1 flex-col overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
      {filterState.type !== 'none' && (
        <div className="bg-blue-50 px-4 py-2 flex items-center justify-between border-b border-blue-100">
          <div className="text-sm text-blue-700 flex items-center gap-2">
            <Filter size={16} />
            <span>
              {t('license.detail.filter.filtered')}: {filterState.type === 'menu' ? t('license.detail.filter.menuAssoc') : t('license.detail.filter.featureMutex')}
              ({t('license.detail.filter.showing')} {finalMenus.length} {t('license.detail.filter.menus')}, {finalFeatures.length} {t('license.detail.filter.features')})
            </span>
          </div>
          <button
            onClick={() => setFilterState({ type: 'none' })}
            className="text-xs bg-white border border-blue-200 text-blue-600 px-3 py-1 rounded hover:bg-blue-100 transition-colors flex items-center gap-1"
          >
            <RefreshCw size={12} />
            {t('license.detail.resetView')}
          </button>
        </div>
      )}
      <div className="overflow-auto flex-1 min-h-0 overscroll-contain">
        <table className="w-max min-w-full border-collapse">
          <thead className="bg-gray-50 sticky top-0 z-20 shadow-sm">
            <tr>
              <th className="sticky left-0 z-[35] bg-gray-50 px-4 py-3 text-left text-xs font-medium text-gray-500 tracking-wide border-b border-r border-gray-200 w-[240px] min-w-[240px] max-w-[240px] shadow-[2px_0_0_0_rgb(229_231_235)]">
                {t('license.detail.menuFeature')}
              </th>
              {finalFeatures.map((f, idx) => {
                const fCode = getFeatureConfigCode(f);
                const mutexList = Array.from(featureMutexMap.get(fCode) || []);
                const isFilterTarget = filterState.type === 'feature' && filterState.value === fCode;

                return (
                  <th key={fCode || idx} className={`group relative min-w-[120px] max-w-[200px] align-top border-b border-gray-200 px-4 py-3 text-left text-xs font-medium text-gray-500 ${isFilterTarget ? 'bg-blue-50' : ''}`}>
                    <div className="flex flex-col gap-1" title={`${f.name} (${fCode})`}>
                      <div className="flex items-center justify-between">
                        <span className="truncate text-gray-900 font-semibold">
                          {f.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => setFilterState({ type: 'feature', value: fCode })}
                          disabled={!fCode}
                          className="opacity-0 group-hover:opacity-100 p-1 hover:bg-gray-200 rounded transition-opacity"
                          title={t('license.detail.showRelatedOnly')}
                        >
                          <Filter size={12} className="text-gray-500" />
                        </button>
                      </div>
                      <span className="text-[10px] text-gray-400 font-mono">
                        {fCode || '—'}
                      </span>
                      {mutexList.length > 0 && (
                        <div className="flex flex-col gap-0.5 mt-1 text-[10px] text-red-500">
                          <span className="font-semibold">{t('license.detail.mutex')}:</span>
                          {mutexList.map((mutexCode: string) => (
                            <div key={mutexCode} className="flex flex-col">
                              <span className="truncate" title={featureCodeToNameMap.get(mutexCode)}>
                                {featureCodeToNameMap.get(mutexCode) || mutexCode}
                              </span>
                              <span className="font-mono opacity-75">{mutexCode}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {finalMenus.map((m, mIdx) => {
              const isFilterTarget = filterState.type === 'menu' && filterState.value === m.uid;
              return (
                <tr key={m.uid || mIdx} className={`hover:bg-gray-50 transition-colors ${isFilterTarget ? 'bg-blue-50' : ''}`}>
                  <td className={`sticky left-0 z-[25] bg-white px-4 py-3 text-sm border-r border-gray-200 w-[240px] min-w-[240px] max-w-[240px] group relative align-top shadow-[2px_0_0_0_rgb(229_231_235)] ${m.level === 1 ? 'bg-gray-50' : ''} ${isFilterTarget ? '!bg-blue-50' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col gap-0.5 min-w-0" style={{ paddingLeft: `${(m.level - 1) * 16}px` }}>
                        <span className="text-[11px] font-mono text-gray-500 leading-tight break-all">{m.uid}</span>
                        <span className="truncate text-sm font-semibold text-gray-900 leading-snug" title={m.name}>{m.name}</span>
                      </div>
                      <button
                        onClick={() => setFilterState({ type: 'menu', value: m.uid })}
                        className="opacity-0 group-hover:opacity-100 p-1 hover:bg-gray-200 rounded transition-opacity absolute right-2 top-3"
                        title={t('license.detail.showRelatedOnly')}
                      >
                        <Filter size={12} className="text-gray-500" />
                      </button>
                    </div>
                  </td>
                  {finalFeatures.map((f, fIdx) => {
                    const isDependent = getMenuUidsFromFeature(f).includes(m.uid);
                    const fc = getFeatureConfigCode(f);
                    return (
                      <td
                        key={`${m.uid}-${fc || fIdx}`}
                        className={`min-h-[2.75rem] min-w-[120px] max-w-[200px] border-r border-gray-100 px-2 py-3 text-center align-middle transition-colors last:border-r-0 ${
                          isDependent ? 'bg-green-100' : ''
                        }`}
                      />
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
