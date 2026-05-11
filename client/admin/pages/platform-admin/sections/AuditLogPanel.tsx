import React from 'react';
import { FileText, Loader2, RefreshCw } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import { platformAdminService } from '../../../services/platformAdminService';
import StandardCardList from '../../../../components/uicontrols/StandardCardList';
import CardListFooterPager from '../../../../components/uicontrols/CardListFooterPager';
import UiButton from '../../../../components/uicontrols/UiButton';
import type { PlatformAdminAuditLogRow } from '../../../types';
import { useLanguage } from '../../../i18n/useLanguage';

export interface AuditLogPanelProps {
  auditPageNum: number;
  setAuditPageNum: Dispatch<SetStateAction<number>>;
  auditLoading: boolean;
  setAuditLoading: Dispatch<SetStateAction<boolean>>;
  setError: (e: string | null) => void;
  auditRows: PlatformAdminAuditLogRow[];
  setAuditRows: Dispatch<SetStateAction<PlatformAdminAuditLogRow[]>>;
  auditTotal: number;
  setAuditTotal: Dispatch<SetStateAction<number>>;
  className?: string;
}

export default function AuditLogPanel(p: AuditLogPanelProps) {
  const {
    auditPageNum,
    setAuditPageNum,
    auditLoading,
    setAuditLoading,
    setError,
    auditRows,
    setAuditRows,
    auditTotal,
    setAuditTotal
  } = p;
  const { t } = useLanguage();

  const handleRefresh = () => {
    setAuditLoading(true);
    setError(null);
    void (async () => {
      try {
        const d = await platformAdminService.getAuditLogs({ page: auditPageNum, pageSize: 20 });
        setAuditRows(d.rows);
        setAuditTotal(d.total);
      } catch (e: any) {
        setError(e?.message || 'Failed to load audit log');
      } finally {
        setAuditLoading(false);
      }
    })();
  };

  return (
    <StandardCardList
      title={t('audit.title')}
      subtitle={t('audit.subtitle')}
      titleIcon={<FileText size={18} />}
      headerActions={
        <UiButton
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 text-sm font-medium"
          onClick={handleRefresh}
        >
          <RefreshCw size={14} />
          {t('common.refresh')}
        </UiButton>
      }
    >
      {auditLoading ? (
        <div className="flex justify-center py-16 text-gray-400">
          <Loader2 size={24} className="animate-spin" />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200 text-gray-500 text-xs uppercase tracking-wider">
                <th className="px-4 py-3 font-medium">{t('audit.col.time')}</th>
                <th className="px-4 py-3 font-medium">{t('audit.col.summary')}</th>
                <th className="px-4 py-3 font-medium">{t('audit.col.type')}</th>
                <th className="px-4 py-3 font-medium">{t('audit.col.admin')}</th>
                <th className="px-4 py-3 font-medium">{t('audit.col.source')}</th>
              </tr>
            </thead>
            <tbody>
              {auditRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-gray-500">
                    {t('audit.noEntries')}
                  </td>
                </tr>
              ) : (
                auditRows.map((row) => (
                  <tr key={row.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50/50">
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                      {row.created_at ? new Date(row.created_at).toLocaleString() : '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-800 max-w-md">
                      {row.summary || '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-600">{row.action_label || '—'}</td>
                    <td className="px-4 py-3 text-gray-600">{row.actor_display_name || '—'}</td>
                    <td className="px-4 py-3 text-gray-600">{row.source}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
      {auditTotal > 0 && (
        <CardListFooterPager
          className="flex items-center justify-between px-6 py-3 border-t border-gray-200 bg-gray-50"
          totalItems={auditTotal}
          currentPage={auditPageNum}
          pageSize={20}
          onPageChange={(page) => setAuditPageNum(page)}
          labels={{
            showing: t('customerList.pagination.showing') || 'Showing',
            to: t('customerList.pagination.to') || 'to',
            of: t('customerList.pagination.of') || 'of',
            results: t('customerList.pagination.results') || 'results',
            page: t('customerList.pagination.page') || 'Page',
            go: t('customerList.pagination.go') || 'Go',
          }}
        />
      )}
    </StandardCardList>
  );
}
