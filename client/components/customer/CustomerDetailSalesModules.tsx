import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from 'react';
import { Boxes, Loader2, Save, Search, Trash2 } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import type { ProductFeature } from '../../types';
import StandardDrawer from '../uicontrols/StandardDrawer';
import CardListActionButton from '../uicontrols/CardListActionButton';
import FeatureFormDrawer from '../quote/FeatureFormDrawer';

interface CustomerDetailSalesModulesProps {
  selectedIds?: string[];
  readOnly?: boolean;
  onSave: (ids: string[]) => Promise<void>;
}

export interface CustomerDetailSalesModulesRef {
  openAddDrawer: () => void;
}

const normalizeId = (value: unknown): string => String(value ?? '').trim();

const CustomerDetailSalesModules = forwardRef<CustomerDetailSalesModulesRef, CustomerDetailSalesModulesProps>(({
  selectedIds = [],
  readOnly = false,
  onSave,
}, ref) => {
  const { t } = useLanguage();
  const [features, setFeatures] = useState<ProductFeature[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerSearch, setDrawerSearch] = useState('');
  const [draftSelected, setDraftSelected] = useState<string[]>(selectedIds);
  const [isDetailDrawerOpen, setIsDetailDrawerOpen] = useState(false);
  const [detailFeature, setDetailFeature] = useState<Partial<ProductFeature>>({});
  const [detailSaving, setDetailSaving] = useState(false);

  useEffect(() => {
    setDraftSelected(selectedIds);
  }, [selectedIds]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const rows = await api.getProductFeatures();
        if (cancelled) return;
        setFeatures(rows || []);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredAllFeatures = useMemo(() => {
    const keyword = drawerSearch.trim().toLowerCase();
    if (!keyword) return features;
    return features.filter((item) => {
      const name = String(item.name || '').toLowerCase();
      const category = String(item.category || '').toLowerCase();
      const description = String(item.description || '').toLowerCase();
      return name.includes(keyword) || category.includes(keyword) || description.includes(keyword);
    });
  }, [features, drawerSearch]);

  const selectedRows = useMemo(() => {
    const selectedSet = new Set(selectedIds.map(normalizeId));
    return features
      .filter((f) => selectedSet.has(normalizeId(f.id)))
      .map((f) => ({ ...f, _id: normalizeId(f.id) }));
  }, [features, selectedIds]);

  const toggleDraft = (id: string) => {
    const normalized = normalizeId(id);
    setDraftSelected((prev) => (
      prev.includes(normalized)
        ? prev.filter((item) => item !== normalized)
        : [...prev, normalized]
    ));
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    try {
      await onSave(draftSelected);
      setIsDrawerOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleOpenDrawer = () => {
    setDraftSelected(selectedIds);
    setDrawerSearch('');
    setIsDrawerOpen(true);
  };

  const handleOpenDetailDrawer = (feature: ProductFeature) => {
    setDetailFeature(feature);
    setIsDetailDrawerOpen(true);
  };

  const handleSaveDetailFeature = async (next: Partial<ProductFeature>) => {
    if (!next.id) return;
    setDetailSaving(true);
    try {
      const updated = await api.updateProductFeature(next as ProductFeature);
      setFeatures((prev) => prev.map((f) => (normalizeId(f.id) === normalizeId(updated.id) ? updated : f)));
      setDetailFeature(updated);
    } finally {
      setDetailSaving(false);
    }
  };

  useImperativeHandle(ref, () => ({
    openAddDrawer: handleOpenDrawer,
  }), [selectedIds]);

  const handleRemoveOne = async (id: string) => {
    if (readOnly || saving) return;
    const next = selectedIds.filter((item) => normalizeId(item) !== normalizeId(id));
    setSaving(true);
    try {
      await onSave(next);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6 flex items-center gap-2 text-gray-500">
        <Loader2 size={16} className="animate-spin" />
        <span>{t('common.loading') || 'Loading...'}</span>
      </div>
    );
  }

  return (
    <>
      <div className="w-full">
        <div className="bg-white border border-gray-200 overflow-hidden">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {t('customer.salesModule.table.module') || 'Module'}
                </th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {t('customer.salesModule.table.category') || 'Category'}
                </th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {t('customer.salesModule.table.description') || 'Description'}
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {selectedRows.map((item) => (
                <tr
                  key={item._id}
                  className="hover:bg-blue-50/20 transition-colors group cursor-pointer"
                  onClick={() => handleOpenDetailDrawer(item)}
                >
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm font-medium text-gray-900">{item.name || '-'}</div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-800">
                      {item.category || '-'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-500 max-w-[560px] relative">
                    <div className="truncate" title={item.description || ''}>{item.description || '-'}</div>
                    {!readOnly ? (
                      <div className="absolute inset-y-0 right-6 flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity bg-gradient-to-l from-white via-white to-transparent pl-12">
                        <div onClick={(e) => e.stopPropagation()}>
                          <CardListActionButton
                            label={t('common.remove') || 'Remove'}
                            icon={<Trash2 size={14} />}
                            onClick={() => handleRemoveOne(item._id)}
                            disabled={saving}
                            variant="destructive"
                            className="px-2.5 py-1 text-xs rounded transition-colors shadow-sm"
                          />
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-gray-400">-</span>
                    )}
                  </td>
                </tr>
              ))}
              {selectedRows.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-6 py-12 text-center text-gray-500 text-sm">
                    {t('customer.salesModule.emptySelected') || 'No sales module selected.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <StandardDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        title={t('customer.salesModule.add') || 'Add Sales Module'}
        subtitle={t('customer.salesModule.drawerSubtitle') || 'Select one or more predefined modules'}
        headerIcon={<Boxes size={18} />}
        widthClass="MiddleDrawerWidth"
        footer={(
          <>
            <button
              type="button"
              onClick={() => setIsDrawerOpen(false)}
              className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
            >
              {t('common.cancel') || 'Cancel'}
            </button>
            <button
              type="button"
              onClick={handleSaveDraft}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 border border-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-60 inline-flex items-center gap-2"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              <span>{saving ? (t('common.saving') || 'Saving...') : (t('common.save') || 'Save')}</span>
            </button>
          </>
        )}
      >
        <div className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input
              type="text"
              value={drawerSearch}
              onChange={(e) => setDrawerSearch(e.target.value)}
              placeholder={t('customer.salesModule.searchPlaceholder') || 'Search sales modules'}
              className="w-full border border-gray-300 rounded-lg pl-9 pr-3 py-2 text-sm text-gray-800 focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>

          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            {filteredAllFeatures.length === 0 ? (
              <div className="p-6 text-sm text-gray-500 text-center">
                {t('customer.salesModule.emptyResult') || 'No matching sales modules.'}
              </div>
            ) : (
              <div className="divide-y divide-gray-100 max-h-[60vh] overflow-y-auto">
                {filteredAllFeatures.map((item) => {
                  const id = normalizeId(item.id);
                  const checked = draftSelected.includes(id);
                  return (
                    <label
                      key={id}
                      className={`flex items-start gap-3 p-4 ${readOnly ? 'cursor-default' : 'cursor-pointer hover:bg-gray-50'}`}
                    >
                      <input
                        type="checkbox"
                        disabled={readOnly}
                        checked={checked}
                        onChange={() => toggleDraft(id)}
                        className="mt-0.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-gray-800 break-words">{item.name}</p>
                        <p className="text-xs text-gray-500 mt-1">{item.category || '-'}</p>
                        {item.description ? <p className="text-xs text-gray-500 mt-1 break-words">{item.description}</p> : null}
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </StandardDrawer>

      <FeatureFormDrawer
        isOpen={isDetailDrawerOpen}
        onClose={() => setIsDetailDrawerOpen(false)}
        initialFeature={detailFeature}
        priceRules={{}}
        onSave={handleSaveDetailFeature}
        isSaving={detailSaving}
        readOnly
      />
    </>
  );
});

export default CustomerDetailSalesModules;

