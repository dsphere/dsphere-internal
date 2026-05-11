import React, { useState, useEffect, useCallback } from 'react';
import { AiCallAuditLog } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { Loader2, Bot, User, Filter, CalendarClock, ChevronDown, ChevronRight, Copy, Check, Search } from 'lucide-react';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import CardListFooterPager from '../uicontrols/CardListFooterPager';
const RESULT_STATUS_OPTIONS = ['ok', 'INVALID_ARGUMENT', 'FORBIDDEN', 'NOT_FOUND', 'INTERNAL_ERROR', 'UNAUTHORIZED'];

interface AiCallAuditListProps {
  initialRequestId?: string;
}

const AiCallAuditList: React.FC<AiCallAuditListProps> = ({ initialRequestId }) => {
  const { t } = useLanguage();
  const [logs, setLogs] = useState<AiCallAuditLog[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [skillFilter, setSkillFilter] = useState('');
  const [resultFilter, setResultFilter] = useState('');
  const [requestIdFilter, setRequestIdFilter] = useState(initialRequestId ?? '');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [activeFilterColumn, setActiveFilterColumn] = useState<string | null>(null);

  const copyToClipboard = useCallback(async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setCopiedKey(null);
    }
  }, []);

  useEffect(() => {
    if (initialRequestId != null) setRequestIdFilter(initialRequestId);
  }, [initialRequestId]);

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

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAiCallAuditLogs({
        page,
        pageSize,
        requestId: requestIdFilter || undefined,
        skillName: skillFilter || undefined,
        resultStatus: resultFilter || undefined,
      });
      setLogs(res.data);
      setPagination(res.pagination);
    } catch (err) {
      console.error('Failed to load AI call audit logs', err);
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, requestIdFilter, skillFilter, resultFilter]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  useEffect(() => {
    if (requestIdFilter && logs.length === 1 && logs[0]?.id) {
      setExpandedId(logs[0].id);
    }
  }, [requestIdFilter, logs]);

  const handleFilterClick = useCallback((column: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveFilterColumn(prev => prev === column ? null : column);
  }, []);

  const getResultBadge = (status: string | null | undefined) => {
    if (!status) return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700">—</span>;
    if (status === 'ok') return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">ok</span>;
    return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">{status}</span>;
  };

  return (
    <StandardCardList
      title="AI Call Audit"
      hideTitleBlock
    >
      {loading ? (
        <div className="flex justify-center items-center h-64">
          <Loader2 className="animate-spin text-blue-600" size={32} />
        </div>
      ) : (
        <>
          <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                  <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-8`} aria-label="Expand" />
                  <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>Time</th>
                  <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>User</th>
                  <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} relative overflow-visible`}>
                    <div className="flex items-center gap-1">
                      <span>Skill</span>
                      <button
                        type="button"
                        onClick={(e) => handleFilterClick('skill', e)}
                        className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${skillFilter ? 'text-blue-600' : ''}`}
                        title="Filter by skill"
                      >
                        <Filter size={14} />
                      </button>
                    </div>
                    {activeFilterColumn === 'skill' && (
                      <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[220px] p-2`}>
                        <div className="relative">
                          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" size={14} />
                          <input
                            type="text"
                            placeholder="Skill name..."
                            value={skillFilter}
                            onChange={(e) => setSkillFilter(e.target.value)}
                            className="w-full pl-8 pr-3 py-1.5 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                            autoFocus
                          />
                        </div>
                        {skillFilter && (
                          <button
                            type="button"
                            onClick={() => { setSkillFilter(''); setActiveFilterColumn(null); }}
                            className="mt-1.5 w-full text-xs text-blue-600 hover:text-blue-700 text-center py-1"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    )}
                  </th>
                  <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>Source</th>
                  <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>Duration</th>
                  <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} relative overflow-visible`}>
                    <div className="flex items-center gap-1">
                      <span>Result</span>
                      <button
                        type="button"
                        onClick={(e) => handleFilterClick('result', e)}
                        className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${resultFilter ? 'text-blue-600' : ''}`}
                        title="Filter by result"
                      >
                        <Filter size={14} />
                      </button>
                    </div>
                    {activeFilterColumn === 'result' && (
                      <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[180px]`}>
                        <div className="py-1">
                          <button
                            type="button"
                            onClick={() => { setResultFilter(''); setActiveFilterColumn(null); }}
                            className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${!resultFilter ? 'text-blue-600 font-medium bg-blue-50' : 'text-gray-700'}`}
                          >
                            All Results
                          </button>
                          {RESULT_STATUS_OPTIONS.map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => { setResultFilter(s); setActiveFilterColumn(null); }}
                              className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${resultFilter === s ? 'text-blue-600 font-medium bg-blue-50' : 'text-gray-700'}`}
                            >
                              {s}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </th>
                  <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} relative overflow-visible`}>
                    <div className="flex items-center gap-1">
                      <span>Request ID</span>
                      <button
                        type="button"
                        onClick={(e) => handleFilterClick('requestId', e)}
                        className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${requestIdFilter ? 'text-blue-600' : ''}`}
                        title="Filter by request ID"
                      >
                        <Filter size={14} />
                      </button>
                    </div>
                    {activeFilterColumn === 'requestId' && (
                      <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[240px] p-2`}>
                        <input
                          type="text"
                          placeholder="Request ID..."
                          value={requestIdFilter}
                          onChange={(e) => setRequestIdFilter(e.target.value)}
                          className="w-full px-3 py-1.5 text-sm font-mono border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                          autoFocus
                        />
                        {requestIdFilter && (
                          <button
                            type="button"
                            onClick={() => { setRequestIdFilter(''); setActiveFilterColumn(null); }}
                            className="mt-1.5 w-full text-xs text-blue-600 hover:text-blue-700 text-center py-1"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    )}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-sm">
                {logs.map((log) => {
                  const hasContent = !!(log.userInput || log.aiOutput || log.requestParams || log.responseSummary);
                  const isExpanded = expandedId === log.id;
                  return (
                    <React.Fragment key={log.id}>
                      <tr className="hover:bg-indigo-50/30">
                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} w-8`}>
                          {hasContent ? (
                            <button
                              type="button"
                              onClick={() => setExpandedId((id) => (id === log.id ? null : log.id))}
                              className="p-0.5 rounded text-gray-500 hover:bg-gray-200"
                              aria-label={isExpanded ? 'Collapse' : 'Expand'}
                            >
                              {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                            </button>
                          ) : (
                            <span className="inline-block w-5" />
                          )}
                        </td>
                        <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                          <div className="flex items-center gap-1.5 text-gray-700">
                            <CalendarClock size={14} className="text-gray-400" />
                            {log.createdAt ? new Date(log.createdAt).toLocaleString() : '—'}
                          </div>
                        </td>
                        <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500">
                              <User size={14} />
                            </div>
                            <span className="font-medium text-gray-700">{log.userName || log.userId || '—'}</span>
                          </div>
                        </td>
                        <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                          <div className="flex items-center gap-2">
                            <Bot size={14} className="text-gray-400" />
                            <span className="font-mono text-gray-800">{log.skillName}</span>
                          </div>
                        </td>
                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-gray-600`}>{log.source || '—'}</td>
                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-gray-600`}>{log.durationMs != null ? `${log.durationMs} ms` : '—'}</td>
                        <td className={STANDARD_CARD_LIST_STYLES.listCell}>{getResultBadge(log.resultStatus)}</td>
                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} font-mono text-xs text-gray-500 truncate max-w-[120px]`} title={log.requestId || ''}>{log.requestId || '—'}</td>
                      </tr>
                      {hasContent && isExpanded && (
                        <tr className="bg-gray-50/80">
                          <td colSpan={8} className="px-6 py-4">
                            <div className="space-y-4 text-sm">
                              {(log.userInput != null && log.userInput !== '') && (
                                <div>
                                  <div className="flex items-center gap-2 text-gray-600 font-medium mb-1">
                                    <User size={14} />
                                    User Input
                                  </div>
                                  <pre className="whitespace-pre-wrap break-words rounded-lg bg-white border border-gray-200 p-3 text-gray-800 max-h-48 overflow-y-auto">
                                    {log.userInput}
                                  </pre>
                                </div>
                              )}
                              {(log.aiOutput != null && log.aiOutput !== '') && (
                                <div>
                                  <div className="flex items-center gap-2 text-gray-600 font-medium mb-1">
                                    <Bot size={14} />
                                    AI Output
                                  </div>
                                  <pre className="whitespace-pre-wrap break-words rounded-lg bg-white border border-gray-200 p-3 text-gray-800 max-h-64 overflow-y-auto">
                                    {log.aiOutput}
                                  </pre>
                                </div>
                              )}
                              {(log.requestParams != null && log.requestParams !== '') && (() => {
                                const requestParamsText = (() => {
                                  try {
                                    const o = JSON.parse(log.requestParams!);
                                    return JSON.stringify(o, null, 2);
                                  } catch {
                                    return log.requestParams!;
                                  }
                                })();
                                const key = `req-${log.id}`;
                                return (
                                  <div key={key}>
                                    <div className="flex items-center justify-between gap-2 text-gray-600 font-medium mb-1">
                                      <span>Request Params (Internal System)</span>
                                      <button
                                        type="button"
                                        onClick={() => copyToClipboard(requestParamsText, key)}
                                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-gray-200 bg-white hover:bg-gray-50 text-xs text-gray-600"
                                      >
                                        {copiedKey === key ? <Check size={12} /> : <Copy size={12} />}
                                        {copiedKey === key ? 'Copied' : 'Copy'}
                                      </button>
                                    </div>
                                    <pre className="whitespace-pre-wrap break-words rounded-lg bg-white border border-gray-200 p-3 text-gray-800 max-h-48 overflow-y-auto font-mono text-xs">
                                      {requestParamsText}
                                    </pre>
                                  </div>
                                );
                              })()}
                              {(log.responseSummary != null && log.responseSummary !== '') && (
                                <div>
                                  <div className="flex items-center justify-between gap-2 text-gray-600 font-medium mb-1">
                                    <span>Response Summary</span>
                                    <button
                                      type="button"
                                      onClick={() => copyToClipboard(log.responseSummary!, `res-${log.id}`)}
                                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-gray-200 bg-white hover:bg-gray-50 text-xs text-gray-600"
                                    >
                                      {copiedKey === `res-${log.id}` ? <Check size={12} /> : <Copy size={12} />}
                                      {copiedKey === `res-${log.id}` ? 'Copied' : 'Copy'}
                                    </button>
                                  </div>
                                  <pre className="whitespace-pre-wrap break-words rounded-lg bg-white border border-gray-200 p-3 text-gray-800 max-h-48 overflow-y-auto">
                                    {log.responseSummary}
                                  </pre>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
                {logs.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-6 py-12 text-center text-gray-500">
                      No AI call audit logs found.
                    </td>
                  </tr>
                )}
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
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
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

export default AiCallAuditList;
