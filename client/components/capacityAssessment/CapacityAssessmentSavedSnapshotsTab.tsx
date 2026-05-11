import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '@/services/api';
import { UiButton } from '@/components/uicontrols';
import CardListFooterPager from '@/components/uicontrols/CardListFooterPager';
import { useLanguage } from '@/contexts/useLanguage';
import { useNotification } from '@/contexts/useNotification';
import type { CapacityAssessmentSavedSnapshotRow } from './capacityAssessmentTypes';
import CapacityAssessmentSavedSnapshotDrawer from './CapacityAssessmentSavedSnapshotDrawer';

const CapacityAssessmentSavedSnapshotsTab: React.FC = () => {
  const { t } = useLanguage();
  const { showApiError } = useNotification();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [items, setItems] = useState<CapacityAssessmentSavedSnapshotRow[]>([]);
  const [drawerId, setDrawerId] = useState<string | null>(null);

  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void api
      .listCapacityAssessmentSavedSnapshots({ page, pageSize })
      .then((res) => {
        if (cancelled) return;
        setTotal(typeof res.total === 'number' ? res.total : 0);
        const raw = Array.isArray(res.items) ? res.items : [];
        setItems(raw as CapacityAssessmentSavedSnapshotRow[]);
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          showApiError(e, t('capacityAssessment.savedLoadListError'));
          setItems([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page, pageSize, refreshToken, showApiError, t]);

  return (
    <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-gray-200 bg-gray-50">
        <h2 className="text-base font-semibold text-gray-800">{t('capacityAssessment.savedListTitle')}</h2>
        {!loading ? (
          <span className="inline-flex items-center rounded-full border border-gray-200 bg-white px-2.5 py-0.5 text-xs text-gray-600">
            {total}
          </span>
        ) : null}
      </div>
      <div className="p-5 space-y-4">
        {loading ? (
          <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-3 text-sm text-gray-600">
            <Loader2 size={16} className="animate-spin" />
            {t('capacityAssessment.loadingTemplates')}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 px-4 py-8 text-sm text-gray-600 text-center">
            {t('capacityAssessment.savedListEmpty')}
          </div>
        ) : (
          <div className="overflow-x-auto border border-gray-200 rounded-lg">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200 text-left">
                  <th className="py-2 px-3 font-medium text-gray-700">{t('capacityAssessment.savedColCustomer')}</th>
                  <th className="py-2 px-3 font-medium text-gray-700">{t('capacityAssessment.savedColRemark')}</th>
                  <th className="py-2 px-3 font-medium text-gray-700">{t('capacityAssessment.savedColTemplate')}</th>
                  <th className="py-2 px-3 font-medium text-gray-700 whitespace-nowrap">
                    {t('capacityAssessment.savedColUpdated')}
                  </th>
                  <th className="py-2 px-3 font-medium text-gray-700 w-28">{t('capacityAssessment.savedActionOpen')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => {
                  const cust = row.customer;
                  const label =
                    cust?.short_name?.trim() ||
                    cust?.company_name ||
                    (row.customer_id != null ? `#${row.customer_id}` : '—');
                  const updated = row.updated_at || row.created_at;
                  const dateStr = updated ? new Date(updated).toLocaleString() : '—';
                  return (
                    <tr key={row.id} className="group border-b border-gray-100 last:border-0 hover:bg-indigo-50/40">
                      <td className="py-2 px-3 text-gray-800 max-w-[200px] truncate" title={label}>
                        {label}
                      </td>
                      <td className="py-2 px-3 text-gray-700 max-w-[280px] truncate" title={row.remark}>
                        {row.remark}
                      </td>
                      <td className="py-2 px-3 text-gray-600 font-mono text-xs">{row.template_code}</td>
                      <td className="py-2 px-3 text-gray-500 whitespace-nowrap text-xs">{dateStr}</td>
                      <td className="py-2 px-3">
                        <UiButton
                          type="button"
                          className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100"
                          onClick={() => setDrawerId(String(row.id))}
                        >
                          {t('capacityAssessment.savedActionOpen')}
                        </UiButton>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!loading && total > 0 ? (
          <CardListFooterPager
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600"
            totalItems={total}
            currentPage={page}
            pageSize={pageSize}
            pageSizeOptions={[10, 20, 50]}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            labels={{
              showing: t('common.showing'),
              to: t('common.to'),
              of: t('common.of'),
              results: t('common.results'),
              page: t('common.page'),
              go: t('customerList.pagination.go'),
            }}
          />
        ) : null}
      </div>

      <CapacityAssessmentSavedSnapshotDrawer
        snapshotId={drawerId}
        isOpen={drawerId != null}
        onClose={() => setDrawerId(null)}
        onUpdated={() => setRefreshToken((x) => x + 1)}
      />
    </div>
  );
};

export default CapacityAssessmentSavedSnapshotsTab;
