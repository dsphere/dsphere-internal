import React from 'react';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';

type Translator = (key: string) => string;

interface ProductStructureMenuEditPanelProps {
  t: Translator;
  menuOrder: string[];
  editMenuJson: Record<string, any>;
  selectedMenuKey: string;
  activeMenuData: any;
  activeMenuChildren: any[];
  defaultMenuDescription: string;
  onSelectMenuKey: (key: string) => void;
  onMoveL1: (idx: number, dir: 'up' | 'down') => void;
  onDeleteL1: (key: string) => void;
  onUpdateL1: (key: string, field: 'name' | 'uid', value: string) => void;
  onAddL1Menu: () => void;
  onAddL2: () => void;
  onMoveL2: (idx: number, dir: 'up' | 'down') => void;
  onUpdateL2: (idx: number, field: 'name' | 'uid' | 'description', value: string) => void;
  onDeleteL2: (idx: number) => void;
  onAddL3: (parentIdx: number) => void;
  onMoveL3: (parentIdx: number, idx: number, dir: 'up' | 'down') => void;
  onUpdateL3: (parentIdx: number, idx: number, field: 'name' | 'uid' | 'description', value: string) => void;
  onDeleteL3: (parentIdx: number, idx: number) => void;
}

export function ProductStructureMenuEditPanel({
  t,
  menuOrder,
  editMenuJson,
  selectedMenuKey,
  activeMenuData,
  activeMenuChildren,
  defaultMenuDescription,
  onSelectMenuKey,
  onMoveL1,
  onDeleteL1,
  onUpdateL1,
  onAddL1Menu,
  onAddL2,
  onMoveL2,
  onUpdateL2,
  onDeleteL2,
  onAddL3,
  onMoveL3,
  onUpdateL3,
  onDeleteL3,
}: ProductStructureMenuEditPanelProps): React.ReactElement {
  return (
    <div className="flex h-[600px] border rounded-lg bg-white overflow-hidden">
      <div className="w-1/4 border-r border-gray-200 bg-gray-50 overflow-y-auto p-2">
        {menuOrder.map((key, idx) => {
          const item = editMenuJson[key];
          const isActive = selectedMenuKey === key;
          return (
            <div
              key={key}
              className={`mb-2 rounded-lg border ${isActive ? 'border-blue-500 bg-white shadow' : 'border-gray-200 bg-white'}`}
            >
              <div className="p-2 flex items-center gap-1">
                <button type="button" onClick={() => onSelectMenuKey(key)} className="flex-1 text-left text-sm font-medium truncate">
                  {item?.name || key}
                </button>
                <button type="button" onClick={() => onMoveL1(idx, 'up')} disabled={idx === 0} className="p-1 text-gray-500 hover:text-gray-700 disabled:opacity-30">
                  <ChevronUp size={14} />
                </button>
                <button type="button" onClick={() => onMoveL1(idx, 'down')} disabled={idx === menuOrder.length - 1} className="p-1 text-gray-500 hover:text-gray-700 disabled:opacity-30">
                  <ChevronDown size={14} />
                </button>
                <button type="button" onClick={() => onDeleteL1(key)} className="p-1 text-red-500 hover:text-red-700">
                  <Trash2 size={14} />
                </button>
              </div>
              {isActive && (
                <div className="p-2 border-t border-gray-100 space-y-2">
                  <input
                    value={item?.name || ''}
                    onChange={(e) => onUpdateL1(key, 'name', e.target.value)}
                    placeholder={t('license.detail.menuName') || 'Name'}
                    className="w-full px-2 py-1 text-sm border border-gray-200 rounded"
                  />
                  <input
                    value={item?.uid || ''}
                    onChange={(e) => onUpdateL1(key, 'uid', e.target.value)}
                    placeholder={t('license.detail.menuUid') || 'Identifier'}
                    className="w-full px-2 py-1 text-sm border border-gray-200 rounded font-mono"
                  />
                </div>
              )}
            </div>
          );
        })}
        <button type="button" onClick={onAddL1Menu} className="w-full py-2 border border-dashed border-gray-300 rounded-lg text-sm text-gray-500 hover:bg-gray-50 flex items-center justify-center gap-1">
          <Plus size={16} /> {t('license.detail.addLevel1') || 'Add level-1 menu'}
        </button>
      </div>
      <div className="w-3/4 overflow-y-auto p-4">
        {selectedMenuKey ? (
          <>
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-sm font-semibold text-gray-800">{activeMenuData?.name} ({activeMenuData?.uid})</h3>
              <button type="button" onClick={onAddL2} className="py-1.5 px-3 bg-blue-600 text-white rounded text-sm flex items-center gap-1">
                <Plus size={14} /> {t('license.detail.addLevel2') || 'Add level-2'}
              </button>
            </div>
            <div className="space-y-4">
              {activeMenuChildren.map((l2: any, i2: number) => (
                <div key={i2} className="border border-gray-200 rounded-lg p-3 bg-white">
                  <div className="flex items-center gap-2 flex-wrap mb-2">
                    <button type="button" onClick={() => onMoveL2(i2, 'up')} disabled={i2 === 0} className="p-1 text-gray-500 hover:text-gray-700 disabled:opacity-30"><ChevronUp size={14} /></button>
                    <button type="button" onClick={() => onMoveL2(i2, 'down')} disabled={i2 === activeMenuChildren.length - 1} className="p-1 text-gray-500 hover:text-gray-700 disabled:opacity-30"><ChevronDown size={14} /></button>
                    <input value={l2.name || ''} onChange={(e) => onUpdateL2(i2, 'name', e.target.value)} placeholder={t('license.detail.menuName') || 'Name'} className="w-40 px-2 py-1 text-sm border rounded" />
                    <input value={l2.uid || ''} onChange={(e) => onUpdateL2(i2, 'uid', e.target.value)} placeholder={t('license.detail.menuUid') || 'Identifier'} className="w-32 px-2 py-1 text-sm border rounded font-mono" />
                    <button type="button" onClick={() => onDeleteL2(i2)} className="p-1 text-red-500"><Trash2 size={14} /></button>
                    <button type="button" onClick={() => onAddL3(i2)} className="py-1 px-2 text-xs bg-gray-100 rounded flex items-center gap-1"><Plus size={12} /> {t('license.detail.addLevel3') || 'Add level-3'}</button>
                  </div>
                  <div className="mb-2 ml-6">
                    <label className="text-xs text-gray-500 block mb-0.5">{t('license.detail.menuDescription') || '描述'}</label>
                    <textarea value={l2.description ?? ''} onChange={(e) => onUpdateL2(i2, 'description', e.target.value)} placeholder={t('license.detail.menuDescriptionDefault') || defaultMenuDescription} rows={2} className="w-full px-2 py-1 text-sm border rounded resize-y" />
                  </div>
                  {(l2.children || []).map((l3: any, i3: number) => (
                    <div key={`${i2}-${i3}`} className="ml-4 py-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => onMoveL3(i2, i3, 'up')} disabled={i3 === 0} className="p-1 text-gray-500 hover:text-gray-700 disabled:opacity-30"><ChevronUp size={12} /></button>
                        <button type="button" onClick={() => onMoveL3(i2, i3, 'down')} disabled={i3 === (l2.children || []).length - 1} className="p-1 text-gray-500 hover:text-gray-700 disabled:opacity-30"><ChevronDown size={12} /></button>
                        <input value={l3.name || ''} onChange={(e) => onUpdateL3(i2, i3, 'name', e.target.value)} placeholder={t('license.detail.menuName') || 'Name'} className="w-40 px-2 py-1 text-sm border rounded" />
                        <input value={l3.uid || ''} onChange={(e) => onUpdateL3(i2, i3, 'uid', e.target.value)} placeholder={t('license.detail.menuUid') || 'Identifier'} className="w-32 px-2 py-1 text-sm border rounded font-mono" />
                        <button type="button" onClick={() => onDeleteL3(i2, i3)} className="p-1 text-red-500"><Trash2 size={14} /></button>
                      </div>
                      <div className="ml-6">
                        <label className="text-xs text-gray-500 block mb-0.5">{t('license.detail.menuDescription') || '描述'}</label>
                        <textarea value={l3.description ?? ''} onChange={(e) => onUpdateL3(i2, i3, 'description', e.target.value)} placeholder={t('license.detail.menuDescriptionDefault') || defaultMenuDescription} rows={1} className="w-full max-w-md px-2 py-1 text-sm border rounded resize-y" />
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="text-gray-500 text-sm flex items-center justify-center h-full">{t('license.detail.selectMenuGroup')}</div>
        )}
      </div>
    </div>
  );
}

interface ProductStructureStrategyEditPanelProps {
  t: Translator;
  selectedStrategyIndex: number;
  editStrategyJson: any[];
  defaultStrategyDescription: string;
  onSelectStrategyIndex: (idx: number) => void;
  onMoveStrategyGroup: (idx: number, dir: 'up' | 'down') => void;
  onDeleteStrategyGroup: (idx: number) => void;
  onUpdateStrategyGroup: (idx: number, field: 'name' | 'code', value: string) => void;
  onAddStrategyGroup: () => void;
  onAddStrategyItem: () => void;
  onMoveStrategyItem: (itemIdx: number, dir: 'up' | 'down') => void;
  onUpdateStrategyItem: (itemIdx: number, field: 'name' | 'code' | 'description', value: string) => void;
  onDeleteStrategyItem: (itemIdx: number) => void;
}

export function ProductStructureStrategyEditPanel({
  t,
  selectedStrategyIndex,
  editStrategyJson,
  defaultStrategyDescription,
  onSelectStrategyIndex,
  onMoveStrategyGroup,
  onDeleteStrategyGroup,
  onUpdateStrategyGroup,
  onAddStrategyGroup,
  onAddStrategyItem,
  onMoveStrategyItem,
  onUpdateStrategyItem,
  onDeleteStrategyItem,
}: ProductStructureStrategyEditPanelProps): React.ReactElement {
  const activeGroup = editStrategyJson[selectedStrategyIndex];
  return (
    <div className="flex h-[600px] border rounded-lg bg-white overflow-hidden">
      <div className="min-w-[140px] max-w-[220px] w-1/4 shrink-0 border-r border-gray-200 bg-gray-50 overflow-y-auto p-2">
        {editStrategyJson.map((group: any, idx: number) => {
          const isActive = selectedStrategyIndex === idx;
          return (
            <div key={group.code || idx} className={`mb-2 rounded-lg border p-2 ${isActive ? 'border-blue-500 bg-white' : 'border-gray-200 bg-white'}`}>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => onSelectStrategyIndex(idx)} className="flex-1 min-w-0 text-left text-sm font-medium truncate">{group.name || group.code}</button>
                <button type="button" onClick={() => onMoveStrategyGroup(idx, 'up')} disabled={idx === 0} className="p-1 text-gray-500 disabled:opacity-30 shrink-0"><ChevronUp size={14} /></button>
                <button type="button" onClick={() => onMoveStrategyGroup(idx, 'down')} disabled={idx === editStrategyJson.length - 1} className="p-1 text-gray-500 disabled:opacity-30 shrink-0"><ChevronDown size={14} /></button>
                <button type="button" onClick={() => onDeleteStrategyGroup(idx)} className="p-1 text-red-500 shrink-0"><Trash2 size={14} /></button>
              </div>
              {isActive && (
                <div className="mt-2 space-y-2 border-t border-gray-100 pt-2">
                  <input value={group.name || ''} onChange={(e) => onUpdateStrategyGroup(idx, 'name', e.target.value)} placeholder={t('license.detail.menuName') || 'Name'} className="w-full px-2 py-1 text-sm border rounded" />
                  <input value={group.code || ''} onChange={(e) => onUpdateStrategyGroup(idx, 'code', e.target.value)} placeholder="Code" className="w-full px-2 py-1 text-[11px] border rounded font-mono" />
                </div>
              )}
            </div>
          );
        })}
        <button type="button" onClick={onAddStrategyGroup} className="w-full py-2 border border-dashed border-gray-300 rounded-lg text-sm text-gray-500 hover:bg-gray-50 flex items-center justify-center gap-1">
          <Plus size={16} /> {t('license.detail.addStrategyGroup') || 'Add strategy group'}
        </button>
      </div>
      <div className="flex-1 min-w-0 overflow-y-auto p-4">
        {activeGroup ? (
          <>
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-sm font-semibold">{activeGroup.name} ({activeGroup.children?.length || 0} {t('license.detail.items')})</h3>
              <button type="button" onClick={onAddStrategyItem} className="py-1.5 px-3 bg-blue-600 text-white rounded text-sm flex items-center gap-1">
                <Plus size={14} /> {t('license.detail.addItem') || 'Add item'}
              </button>
            </div>
            <table className="w-full border border-gray-200 rounded-lg overflow-hidden">
              <thead className="bg-gray-50"><tr><th className="w-16 px-1 py-2 text-center text-xs font-medium text-gray-500"></th><th className="w-[140px] max-w-[180px] px-4 py-2 text-left text-xs font-medium text-gray-500">{t('license.detail.table.name')}</th><th className="px-4 py-2 text-left text-xs font-medium text-gray-500">{t('license.detail.strategyDescription') || '描述'}</th><th className="px-4 py-2 text-left text-xs font-medium text-gray-500">Code</th><th className="w-10"></th></tr></thead>
              <tbody className="divide-y divide-gray-200">
                {(activeGroup.children || []).map((item: any, i: number) => (
                  <tr key={item.code || i}>
                    <td className="px-1 py-2 text-center">
                      <button type="button" onClick={() => onMoveStrategyItem(i, 'up')} disabled={i === 0} className="p-1 text-gray-500 hover:text-gray-700 disabled:opacity-30"><ChevronUp size={14} /></button>
                      <button type="button" onClick={() => onMoveStrategyItem(i, 'down')} disabled={i === (activeGroup.children || []).length - 1} className="p-1 text-gray-500 hover:text-gray-700 disabled:opacity-30"><ChevronDown size={14} /></button>
                    </td>
                    <td className="px-4 py-2 w-[140px] max-w-[180px]"><input value={item.name || ''} onChange={(e) => onUpdateStrategyItem(i, 'name', e.target.value)} className="w-full px-2 py-1 text-sm border rounded" /></td>
                    <td className="px-4 py-2"><input value={item.description ?? ''} onChange={(e) => onUpdateStrategyItem(i, 'description', e.target.value)} placeholder={t('license.detail.strategyDescriptionDefault') || defaultStrategyDescription} className="w-full min-w-[120px] px-2 py-1 text-sm border rounded" /></td>
                    <td className="px-4 py-2"><input value={item.code || ''} onChange={(e) => onUpdateStrategyItem(i, 'code', e.target.value)} className="w-full px-2 py-1 text-[11px] border rounded font-mono" /></td>
                    <td><button type="button" onClick={() => onDeleteStrategyItem(i)} className="p-1 text-red-500"><Trash2 size={14} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <div className="text-gray-500 text-sm flex items-center justify-center h-full">{t('license.detail.selectStrategyType')}</div>
        )}
      </div>
    </div>
  );
}

interface ProductStructureFeatureEditPanelProps {
  t: Translator;
  featureRows: Array<Record<string, any>>;
  onAddFeature: () => void;
  onDeleteFeature: (idx: number) => void;
}

export function ProductStructureFeatureEditPanel({
  t,
  featureRows,
  onAddFeature,
  onDeleteFeature,
}: ProductStructureFeatureEditPanelProps): React.ReactElement {
  return (
    <div className="border rounded-lg bg-white overflow-hidden">
      <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between gap-3">
        <div className="text-sm font-semibold text-gray-800">
          {t('license.detail.featureManualEditor.title') || 'Feature List'}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onAddFeature}
            className="py-1.5 px-3 bg-blue-600 text-white rounded text-sm flex items-center gap-1"
          >
            <Plus size={14} />
            {t('license.detail.featureManualEditor.add') || 'Add Feature'}
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] border-collapse">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider border-b border-gray-200">
              <th className="px-4 py-2 text-left w-12">#</th>
              <th className="px-4 py-2 text-left">{t('license.detail.table.name') || 'Name'}</th>
              <th className="px-4 py-2 text-left">{t('license.detail.featureManualEditor.code') || 'Config Code'}</th>
              <th className="px-4 py-2 text-left">{t('license.detail.featureManualEditor.menuUids') || 'Menu UIDs'}</th>
              <th className="px-4 py-2 text-left">{t('license.detail.featureManualEditor.mutex') || 'Mutex Codes'}</th>
              <th className="px-4 py-2 text-left">{t('license.detail.featureManualEditor.description') || 'Description'}</th>
              <th className="px-4 py-2 text-left w-14">{t('common.actions') || 'Actions'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {featureRows.length === 0 ? (
              <tr>
                <td className="px-4 py-8 text-center text-sm text-gray-500" colSpan={7}>
                  {t('license.detail.featureManualEditor.empty') || 'No features yet. Click Add Feature to create one.'}
                </td>
              </tr>
            ) : (
              featureRows.map((row, idx) => (
                <tr key={`${row.configCode || row.name || 'feature'}-${idx}`} className="hover:bg-blue-50/30">
                  <td className="px-4 py-2 text-sm text-gray-500 align-top">{idx + 1}</td>
                  <td className="px-4 py-2 align-top text-sm text-gray-800">{String(row.name || '-')}</td>
                  <td className="px-4 py-2 align-top text-sm text-gray-800 font-mono">{String(row.configCode || '-')}</td>
                  <td className="px-4 py-2 align-top text-sm text-gray-800 font-mono">
                    {Array.isArray(row.menuUids) && row.menuUids.length > 0 ? row.menuUids.join(', ') : '-'}
                  </td>
                  <td className="px-4 py-2 align-top text-sm text-gray-800 font-mono">
                    {Array.isArray(row.mutexEl) && row.mutexEl.length > 0 ? row.mutexEl.join(', ') : '-'}
                  </td>
                  <td className="px-4 py-2 align-top text-sm text-gray-800">{String(row.des || '-')}</td>
                  <td className="px-4 py-2 align-top">
                    <button type="button" onClick={() => onDeleteFeature(idx)} className="p-1 text-red-500 hover:text-red-700">
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
