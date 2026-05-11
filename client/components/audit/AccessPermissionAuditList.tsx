/* eslint-disable no-restricted-syntax -- filter toolbar matches AiCallAuditList pattern */
import React, { useState, useEffect, useCallback } from 'react';
import { AccessPermissionDenialLog } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { Loader2, User, Filter, Search } from 'lucide-react';
import {
  denialKindDescription,
  denialKindLabel,
  describeApiPermissionKey,
  formatApiModulesSummary,
  parseRequiredPermissionJson,
} from '../../utils/accessPermissionDenialLabels';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import CardListFooterPager from '../uicontrols/CardListFooterPager';

const DENIAL_KIND_OPTIONS = ['MISSING_PAGE_ACCESS', 'INSUFFICIENT_PAGE_ACCESS'] as const;

const AccessPermissionAuditList: React.FC = () => {
  const { t } = useLanguage();
  const [logs, setLogs] = useState<AccessPermissionDenialLog[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [userIdFilter, setUserIdFilter] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [activeFilterColumn, setActiveFilterColumn] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAccessPermissionDenials({
        page,
        pageSize,
        userId: userIdFilter || undefined,
        denialKind: kindFilter || undefined,
      });
      setLogs(res.data);
      setPagination(res.pagination);
    } catch (err) {
      console.error('Failed to load access permission denials', err);
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, userIdFilter, kindFilter]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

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

  const formatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleString();
    } catch {
      return iso;
    }
  };

  return (
    <StandardCardList
      title="Access Permission Audit"
      hideTitleBlock
    >
      {loading ? (
        <div className="flex items-center justify-center py-16 text-gray-500">
          <Loader2 className="animate-spin mr-2" size={22} />
          {t('common.loadingGeneric') || 'Loading...'}
        </div>
      ) : logs.length === 0 ? (
        <div className="py-16 text-center text-gray-500">
          {t('audit.accessPermEmpty') || 'No access permission denials recorded.'}
        </div>
      ) : (
        <>
          <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    {t('audit.accessPermColTime') || 'Time'}
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider relative overflow-visible">
                    <div className="flex items-center gap-1">
                      <span>{t('audit.accessPermColUser') || 'User'}</span>
                      <button
                        type="button"
                        onClick={(e) => handleFilterClick('user', e)}
                        className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${userIdFilter ? 'text-blue-600' : ''}`}
                        title={t('audit.accessPermFilterUserId') || 'Filter by user ID'}
                      >
                        <Filter size={14} />
                      </button>
                    </div>
                    {activeFilterColumn === 'user' && (
                      <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[200px] p-2`}>
                        <div className="relative">
                          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" size={14} />
                          <input
                            type="text"
                            placeholder={t('audit.accessPermFilterUserId') || 'User ID'}
                            value={userIdFilter}
                            onChange={(e) => { setUserIdFilter(e.target.value); setPage(1); }}
                            className="w-full pl-8 pr-3 py-1.5 text-sm font-mono border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                            autoFocus
                          />
                        </div>
                        {userIdFilter && (
                          <button
                            type="button"
                            onClick={() => { setUserIdFilter(''); setPage(1); setActiveFilterColumn(null); }}
                            className="mt-1.5 w-full text-xs text-blue-600 hover:text-blue-700 text-center py-1"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    )}
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider min-w-[11rem] relative overflow-visible">
                    <div className="flex items-center gap-1">
                      <span>{t('audit.accessPermColKind') || 'Denial Kind'}</span>
                      <button
                        type="button"
                        onClick={(e) => handleFilterClick('kind', e)}
                        className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${kindFilter ? 'text-blue-600' : ''}`}
                        title="Filter by denial kind"
                      >
                        <Filter size={14} />
                      </button>
                    </div>
                    {activeFilterColumn === 'kind' && (
                      <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[220px]`}>
                        <div className="py-1">
                          <button
                            type="button"
                            onClick={() => { setKindFilter(''); setPage(1); setActiveFilterColumn(null); }}
                            className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${!kindFilter ? 'text-blue-600 font-medium bg-blue-50' : 'text-gray-700'}`}
                          >
                            {t('audit.accessPermAllKinds') || 'All Denial Kinds'}
                          </button>
                          {DENIAL_KIND_OPTIONS.map((k) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => { setKindFilter(k); setPage(1); setActiveFilterColumn(null); }}
                              className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${kindFilter === k ? 'text-blue-600 font-medium bg-blue-50' : 'text-gray-700'}`}
                            >
                              {denialKindLabel(t, k)}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider min-w-[9rem]">
                    {t('audit.accessPermColModuleHuman') || 'API Module'}
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider min-w-[14rem]">
                    {t('audit.accessPermColKeyDetail') || 'Permission Key & Description'}
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    {t('audit.accessPermColMethod') || 'Method'}
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider min-w-[10rem]">
                    {t('audit.accessPermColPageUri') || 'Source Page'}
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    {t('audit.accessPermColPath') || 'Path'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {logs.map((row) => {
                  const parsedKeys = parseRequiredPermissionJson(row.requiredPermission);
                  const keys =
                    parsedKeys.length > 0 ? parsedKeys : row.moduleCode ? [String(row.moduleCode)] : [];
                  const kindDesc = denialKindDescription(t, row.denialKind);
                  const modulesLine = formatApiModulesSummary(t, keys);
                  return (
                  <tr key={row.id} className="hover:bg-indigo-50/30">
                    <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">{formatTime(row.createdAt)}</td>
                    <td className="px-4 py-3 text-sm text-gray-800">
                      <div className="flex items-center gap-1">
                        <User size={14} className="text-gray-400 shrink-0" />
                        <span className="font-mono text-xs">{row.userId || '—'}</span>
                      </div>
                      {row.userName && <div className="text-xs text-gray-500 truncate max-w-[180px]">{row.userName}</div>}
                    </td>
                    <td className="px-4 py-3 text-sm align-top max-w-[14rem]">
                      <span
                        className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800"
                        title={kindDesc}
                      >
                        {denialKindLabel(t, row.denialKind)}
                      </span>
                      {kindDesc ? (
                        <p className="mt-1.5 text-xs text-gray-500 leading-snug">{kindDesc}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-800 align-top">
                      <span className="text-sm">{modulesLine}</span>
                      {row.moduleCode ? (
                        <p className="mt-1 text-[11px] font-mono text-gray-400 break-all" title={row.moduleCode}>
                          {row.moduleCode}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-sm align-top max-w-lg">
                      <ul className="space-y-2">
                        {keys.length === 0 ? (
                          <li className="text-gray-400">—</li>
                        ) : (
                          keys.map((k) => (
                            <li key={k}>
                              <div className="text-sm text-gray-800">{describeApiPermissionKey(t, k)}</div>
                              <div className="text-[11px] font-mono text-gray-500 break-all mt-0.5">{k}</div>
                            </li>
                          ))
                        )}
                      </ul>
                    </td>
                    <td className="px-4 py-3 text-sm font-mono text-gray-600 align-top">{row.httpMethod}</td>
                    <td
                      className="px-4 py-3 text-sm text-gray-700 max-w-[14rem] truncate align-top font-mono text-xs"
                      title={row.pageUri || undefined}
                    >
                      {row.pageUri || '—'}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700 max-w-xs truncate align-top" title={row.path}>
                      {row.path}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <CardListFooterPager
            className="flex items-center justify-between text-sm text-gray-600 px-5 py-3 border-t border-gray-100"
            totalItems={pagination.total}
            currentPage={page}
            pageSize={pageSize}
            leftSummary={
              <span>
                {t('common.page') || 'Page'} {pagination.page} / {pagination.totalPages} — {pagination.total}{' '}
                {t('common.total') || 'total'}
              </span>
            }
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
        </>
      )}
    </StandardCardList>
  );
};

export default AccessPermissionAuditList;
