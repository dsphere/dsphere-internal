import React, { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import type { ProductFeature, ProductLine } from '../../types';
import FeatureFormDrawer from '../quote/FeatureFormDrawer';
import ProductCatalogTreeSideBar, { type ProductCatalogTreeSelection } from '../uicontrols/ProductCatalogTreeSideBar';

interface ProjectDetailSalesModulesProps {
  selectedIds?: string[];
  productLines?: ProductLine[];
}

const normalizeId = (value: unknown): string => String(value ?? '').trim();

const ProjectDetailSalesModules: React.FC<ProjectDetailSalesModulesProps> = ({
  selectedIds = [],
  productLines = [],
}) => {
  const { t } = useLanguage();
  const [features, setFeatures] = useState<ProductFeature[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDetailDrawerOpen, setIsDetailDrawerOpen] = useState(false);
  const [detailFeature, setDetailFeature] = useState<Partial<ProductFeature>>({});
  const [catalogSelection, setCatalogSelection] = useState<ProductCatalogTreeSelection | null>(null);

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
    return () => { cancelled = true; };
  }, []);

  const selectedRows = useMemo(() => {
    const selectedSet = new Set((selectedIds || []).map(normalizeId));
    return features.filter((f) => selectedSet.has(normalizeId(f.id)));
  }, [features, selectedIds]);

  const scopedProductLines = useMemo(() => {
    const selectedLineIds = new Set(
      selectedRows
        .map((item) => normalizeId(item.productLineId))
        .filter(Boolean)
    );
    return (productLines || []).filter((line) => selectedLineIds.has(normalizeId(line.id)));
  }, [productLines, selectedRows]);

  const menuNodeUidAllowMap = useMemo(() => {
    const map: Record<string, Set<string>> = {};
    scopedProductLines.forEach((line) => {
      map[normalizeId(line.id)] = new Set<string>();
    });

    selectedRows.forEach((item) => {
      const lineId = normalizeId(item.productLineId);
      if (!lineId || !map[lineId]) return;
      const refs = Array.isArray(item.resourceMenuRef) ? item.resourceMenuRef : [];
      refs.forEach((ref) => {
        if (ref.domain !== 'menu') return;
        (ref.segments || []).forEach((segment) => {
          const uid = normalizeId(segment?.uid);
          if (uid) map[lineId].add(uid);
        });
      });
    });

    return Object.fromEntries(
      Object.entries(map).map(([lineId, set]) => [lineId, Array.from(set)])
    );
  }, [scopedProductLines, selectedRows]);

  useEffect(() => {
    if (!catalogSelection?.productLineId) return;
    const exists = scopedProductLines.some((line) => normalizeId(line.id) === normalizeId(catalogSelection.productLineId));
    if (!exists) setCatalogSelection(null);
  }, [catalogSelection?.productLineId, scopedProductLines]);

  const filteredRows = useMemo(() => {
    if (!catalogSelection) return selectedRows;
    return selectedRows.filter((item) => {
      if (normalizeId(item.productLineId) !== normalizeId(catalogSelection.productLineId)) {
        return false;
      }
      if (!catalogSelection.nodeId && !catalogSelection.nodeUid) {
        return true;
      }
      const refs = Array.isArray(item.resourceMenuRef) ? item.resourceMenuRef : [];
      return refs.some((ref) => {
        if (catalogSelection.versionId && normalizeId(ref.resourceVersionId) !== normalizeId(catalogSelection.versionId)) {
          return false;
        }
        if (catalogSelection.domain && ref.domain !== catalogSelection.domain) {
          return false;
        }
        const candidateNodeIds = new Set(
          [catalogSelection.nodeUid, catalogSelection.nodeId]
            .map((value) => normalizeId(value))
            .filter(Boolean)
        );
        if (candidateNodeIds.size === 0) return false;
        return (ref.segments || []).some((segment) => candidateNodeIds.has(normalizeId(segment?.uid)));
      });
    });
  }, [catalogSelection, selectedRows]);

  const handleOpenDetailDrawer = (feature: ProductFeature) => {
    setDetailFeature(feature);
    setIsDetailDrawerOpen(true);
  };

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-4">
        <ProductCatalogTreeSideBar
          productLines={scopedProductLines}
          selection={catalogSelection}
          onSelectionChange={setCatalogSelection}
          t={t}
          topBarHeightClassName="h-11"
          menuNodeUidAllowMap={menuNodeUidAllowMap}
        />

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200">
                  <th className="px-6 py-4 font-medium whitespace-nowrap">
                    {t('customer.salesModule.table.module') || 'Module'}
                  </th>
                  <th className="px-6 py-4 font-medium whitespace-nowrap">
                    {t('customer.salesModule.table.category') || 'Category'}
                  </th>
                  <th className="px-6 py-4 font-medium whitespace-nowrap">
                    {t('customer.salesModule.table.description') || 'Description'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr>
                    <td colSpan={3} className="px-6 py-12 text-center text-gray-500">
                      <div className="inline-flex items-center gap-2">
                        <Loader2 size={16} className="animate-spin" />
                        <span>{t('common.loading') || 'Loading...'}</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-6 py-12 text-center text-gray-500 text-sm">
                      {t('customer.salesModule.emptySelected') || 'No sales module selected.'}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => handleOpenDetailDrawer(item)}
                      className="hover:bg-blue-50/30 transition-colors group cursor-pointer"
                    >
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="font-medium text-gray-900">{item.name || '-'}</div>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-800">
                          {item.category || '-'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600">
                        <p className="line-clamp-2">{item.description || '-'}</p>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <FeatureFormDrawer
        isOpen={isDetailDrawerOpen}
        onClose={() => setIsDetailDrawerOpen(false)}
        initialFeature={detailFeature}
        priceRules={{}}
        onSave={async () => {}}
        isSaving={false}
        readOnly
      />
    </>
  );
};

export default ProjectDetailSalesModules;

