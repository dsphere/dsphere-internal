/**
 * 系统日志页：错误上报列表与详情，仅管理员。路由 /system-logs。
 */

import React, { useEffect, useState, useCallback } from 'react';
import {
  AlertCircle,
  ExternalLink,
  FileSearch,
  Filter,
  Loader2,
} from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import {
  api,
  ErrorReportListItem,
  ErrorReportDetail,
} from '../../services/api';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import CardListFooterPager from '../uicontrols/CardListFooterPager';
import StandardDrawer from '../uicontrols/StandardDrawer';
import UserNameAvatar from '../uicontrols/UserNameAvatar';

const STATUS_KEYS: Record<string, string> = {
  pending: 'statusPending',
  deduped: 'statusDeduped',
  aggregated: 'statusAggregated',
  ticket_created: 'statusTicketCreated',
  duplicate: 'statusDuplicate',
  resolved: 'statusResolved',
};

const SOURCE_OPTIONS = ['server', 'client'] as const;

interface SystemLogsPageProps {
  /** When true, hides the page-level header (used when embedded as a tab inside AuditPage). */
  embedded?: boolean;
}

const SystemLogsPage: React.FC<SystemLogsPageProps> = ({ embedded = false }) => {
  const { t } = useLanguage();

  const getStatusLabel = (status: string) =>
    STATUS_KEYS[status] ? t(`ticket.automation.systemLogs.${STATUS_KEYS[status]}`) || status : status;
  const { showNotification } = useNotification();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<ErrorReportListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [filters, setFilters] = useState({
    source: '',
    status: '',
    q: '',
  });
  const [detailId, setDetailId] = useState<number | null>(null);
  const [detail, setDetail] = useState<ErrorReportDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [activeFilterColumn, setActiveFilterColumn] = useState<string | null>(null);

  const loadList = async () => {
    setLoading(true);
    try {
      const res = await api.getErrorReports({
        page,
        limit,
        source: filters.source || undefined,
        status: filters.status || undefined,
        q: filters.q || undefined,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (e) {
      console.error(e);
      showNotification(t('ticket.automation.systemLogs.errorLoad') || t('settings.error') || 'Failed to load', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadList();
  }, [page, limit, filters.source, filters.status]);

  useEffect(() => {
    if (!filters.q) return;
    const timer = setTimeout(() => loadList(), 300);
    return () => clearTimeout(timer);
  }, [filters.q]);

  useEffect(() => {
    if (detailId == null) {
      setDetail(null);
      return;
    }
    setDetailLoading(true);
    api
      .getErrorReportDetail(detailId)
      .then(setDetail)
      .catch(() => showNotification(t('ticket.automation.systemLogs.errorLoadDetail') || t('settings.error') || 'Failed to load detail', 'error'))
      .finally(() => setDetailLoading(false));
  }, [detailId]);

  useEffect(() => {
    if (!activeFilterColumn) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.filter-dropdown') && !target.closest('.filter-button')) {
        setActiveFilterColumn(null);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [activeFilterColumn]);

  const handleFilterClick = useCallback((column: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveFilterColumn(prev => prev === column ? null : column);
  }, []);

  return (
    <div className={embedded ? 'space-y-4' : 'max-w-6xl mx-auto space-y-4'}>
      {!embedded && (
        <div className="flex items-center gap-3">
          <AlertCircle size={28} className="text-gray-700" />
          <div>
            <h1 className="text-xl font-bold text-gray-800">
              {t('ticket.automation.systemLogs.title') || 'System Logs'}
            </h1>
            <p className="text-sm text-gray-500">
              {t('ticket.automation.systemLogs.subtitle') || 'Error reports and automation status.'}
            </p>
          </div>
        </div>
      )}

      <StandardCardList
        title="System Logs"
        hideTitleBlock
        searchPlaceholder={t('common.search') || 'Search message...'}
        searchValue={filters.q}
        onSearchChange={(v) => setFilters((f) => ({ ...f, q: v }))}
        onSearchClear={() => setFilters((f) => ({ ...f, q: '' }))}
      >
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          </div>
        ) : (
          <>
            <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
              <table className="w-full text-sm">
                <thead>
                  <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                    <th className="text-left py-3 px-4 font-medium">{t('ticket.automation.systemLogs.columnTime')}</th>
                    <th className="text-left py-3 px-4 font-medium relative overflow-visible">
                      <div className="flex items-center gap-1">
                        <span>{t('ticket.automation.systemLogs.columnSource')}</span>
                        <button
                          type="button"
                          onClick={(e) => handleFilterClick('source', e)}
                          className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${filters.source ? 'text-blue-600' : ''}`}
                          title="Filter by source"
                        >
                          <Filter size={14} />
                        </button>
                      </div>
                      {activeFilterColumn === 'source' && (
                        <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[160px]`}>
                          <div className="py-1">
                            <button
                              type="button"
                              onClick={() => { setFilters(f => ({ ...f, source: '' })); setActiveFilterColumn(null); }}
                              className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${!filters.source ? 'text-blue-600 font-medium bg-blue-50' : 'text-gray-700'}`}
                            >
                              {t('ticket.automation.systemLogs.allSources') || 'All Sources'}
                            </button>
                            {SOURCE_OPTIONS.map((s) => (
                              <button
                                key={s}
                                type="button"
                                onClick={() => { setFilters(f => ({ ...f, source: s })); setActiveFilterColumn(null); }}
                                className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${filters.source === s ? 'text-blue-600 font-medium bg-blue-50' : 'text-gray-700'}`}
                              >
                                {s === 'server' ? (t('ticket.automation.systemLogs.sourceServer') || 'Server') : (t('ticket.automation.systemLogs.sourceClient') || 'Client')}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </th>
                    <th className="text-left py-3 px-4 font-medium">{t('ticket.automation.systemLogs.columnModule')}</th>
                    <th className="text-left py-3 px-4 font-medium">{t('ticket.automation.systemLogs.columnMessage')}</th>
                    <th className="text-left py-3 px-4 font-medium">
                      {t('ticket.automation.systemLogs.columnOperatorAccount') || 'Operator Account'}
                    </th>
                    <th className="text-left py-3 px-4 font-medium relative overflow-visible">
                      <div className="flex items-center gap-1">
                        <span>{t('ticket.automation.systemLogs.columnStatus')}</span>
                        <button
                          type="button"
                          onClick={(e) => handleFilterClick('status', e)}
                          className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${filters.status ? 'text-blue-600' : ''}`}
                          title="Filter by status"
                        >
                          <Filter size={14} />
                        </button>
                      </div>
                      {activeFilterColumn === 'status' && (
                        <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[180px]`}>
                          <div className="py-1">
                            <button
                              type="button"
                              onClick={() => { setFilters(f => ({ ...f, status: '' })); setActiveFilterColumn(null); }}
                              className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${!filters.status ? 'text-blue-600 font-medium bg-blue-50' : 'text-gray-700'}`}
                            >
                              {t('ticket.automation.systemLogs.allStatuses') || 'All Statuses'}
                            </button>
                            {Object.keys(STATUS_KEYS).map((k) => (
                              <button
                                key={k}
                                type="button"
                                onClick={() => { setFilters(f => ({ ...f, status: k })); setActiveFilterColumn(null); }}
                                className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${filters.status === k ? 'text-blue-600 font-medium bg-blue-50' : 'text-gray-700'}`}
                              >
                                {getStatusLabel(k)}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </th>
                    <th className="text-left py-3 px-4 font-medium">{t('ticket.automation.systemLogs.columnTicket')}</th>
                    <th className="w-12" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((r) => (
                    <tr
                      key={r.id}
                      className="border-b border-gray-100 hover:bg-indigo-50/30"
                    >
                      <td className="py-2 px-4 text-gray-600 whitespace-nowrap">
                        {r.created_at ? new Date(r.created_at).toLocaleString() : '-'}
                      </td>
                      <td className="py-2 px-4">{r.source}</td>
                      <td className="py-2 px-4">{r.module_id || '-'}</td>
                      <td className="py-2 px-4 max-w-xs truncate" title={r.raw_message_summary}>
                        {r.raw_message_summary || '-'}
                      </td>
                      <td className="py-2 px-4 whitespace-nowrap">
                        <UserNameAvatar
                          name={r.user_name || (r.user_id ? `#${r.user_id}` : undefined)}
                          avatarUrl={r.user_avatar_url}
                          avatarSize={20}
                          textClassName="text-xs text-gray-700"
                        />
                      </td>
                      <td className="py-2 px-4">
                        <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800">
                          {getStatusLabel(r.status)}
                        </span>
                      </td>
                      <td className="py-2 px-4">
                        {r.ticket_id ? (
                          <a
                            href={`/tickets/${r.ticket_id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 hover:underline inline-flex items-center gap-1"
                          >
                            #{r.ticket_id}
                            <ExternalLink size={12} />
                          </a>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="py-2 px-4">
                        <button
                          type="button"
                          onClick={() => setDetailId(r.id)}
                          className="text-blue-600 hover:underline text-xs"
                        >
                          {t('ticket.automation.systemLogs.buttonDetail')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {items.length === 0 && (
              <p className="text-center py-8 text-gray-500">{t('common.noData') || 'No data'}</p>
            )}

            <CardListFooterPager
              className="flex items-center justify-between px-5 py-3 border-t border-gray-100"
              totalItems={total}
              currentPage={page}
              pageSize={limit}
              leftSummary={
                <span className="text-sm text-gray-600">
                  {t('common.total') || 'Total'}: {total}
                </span>
              }
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setLimit(size);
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
          </>
        )}
      </StandardCardList>

      <StandardDrawer
        isOpen={detailId != null}
        onClose={() => setDetailId(null)}
        title={`${t('ticket.automation.systemLogs.detailTitle') || 'Error Detail'} #${detailId ?? ''}`}
        subtitle={detail?.source ? `${detail.source} — ${detail.module_id || ''}` : undefined}
        widthClass="w-full md:w-[600px]"
        headerIcon={<FileSearch className="text-white" size={18} />}
        readOnly
        readOnlyStyleMode="sales-overview"
        footerRightActions={[
          {
            id: 'syslog-detail-close',
            label: t('common.close') || 'Close',
            onClick: () => setDetailId(null),
            variant: 'secondary',
          },
        ]}
      >
        {detailLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
          </div>
        ) : detail ? (
          <div className="space-y-5">
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                    {t('ticket.automation.systemLogs.columnSource')}
                  </div>
                  <div className="mt-1 text-sm text-gray-900">{detail.source || '-'}</div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                    {t('ticket.automation.systemLogs.columnModule')}
                  </div>
                  <div className="mt-1 text-sm text-gray-900">{detail.module_id || '-'}</div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                    {t('ticket.automation.systemLogs.columnStatus')}
                  </div>
                  <div className="mt-1 text-sm text-gray-900">{getStatusLabel(detail.status)}</div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                    {t('ticket.automation.systemLogs.columnTicket')}
                  </div>
                  <div className="mt-1 text-sm text-gray-900">
                    {detail.ticket_id ? (
                      <a href={`/tickets/${detail.ticket_id}`} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                        #{detail.ticket_id}
                      </a>
                    ) : '-'}
                  </div>
                </div>
                <div className="md:col-span-2">
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                    {t('ticket.automation.systemLogs.labelPathUrl')}
                  </div>
                  <div className="mt-1 text-sm text-gray-900 break-all">{detail.path_or_url || '-'}</div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                    {t('ticket.automation.systemLogs.labelOccurrences')}
                  </div>
                  <div className="mt-1 text-sm text-gray-900">{detail.occurrence_count ?? 1}</div>
                </div>
                {(detail.user_name || detail.user_email || detail.user_id) && (
                  <div>
                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                      {t('ticket.automation.systemLogs.columnOperatorAccount') || 'Operator Account'}
                    </div>
                    <div className="mt-1">
                      <UserNameAvatar
                        name={detail.user_name || (detail.user_id ? `#${detail.user_id}` : undefined)}
                        avatarUrl={detail.user_avatar_url}
                        avatarSize={20}
                        textClassName="text-sm text-gray-900"
                      />
                      {detail.user_email && (
                        <div className="mt-1 text-xs text-gray-500 pl-7">{detail.user_email}</div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
                {t('ticket.automation.systemLogs.labelMessage')}
              </label>
              <pre className="p-3 bg-white border border-gray-200 rounded-lg text-sm text-gray-900 whitespace-pre-wrap break-words max-h-40 overflow-auto">
                {detail.raw_message || '-'}
              </pre>
            </div>
            {detail.stack_trace && (
              <div>
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
                  {t('ticket.automation.systemLogs.labelStack')}
                </label>
                <pre className="p-3 bg-white border border-gray-200 rounded-lg text-sm text-gray-900 whitespace-pre-wrap break-words max-h-60 overflow-auto">
                  {detail.stack_trace}
                </pre>
              </div>
            )}
          </div>
        ) : null}
      </StandardDrawer>
    </div>
  );
};

export default SystemLogsPage;
