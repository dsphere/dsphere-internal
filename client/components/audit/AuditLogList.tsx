
import React, { useState, useEffect, useCallback } from 'react';
import { AuditLog } from '../../types';
import { api } from '../../services/api';
import { Loader2, ShieldCheck, User, CalendarClock, Filter, PlusCircle, Edit, Trash2 } from 'lucide-react';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';

const ACTION_OPTIONS = ['ALL', 'LOGIN', 'CREATE', 'UPDATE', 'DELETE'] as const;

const formatAuditUserName = (raw: string | null | undefined): string => {
  const s = String(raw ?? '').trim();
  if (!s) return '—';
  try {
    if (/%[0-9A-Fa-f]{2}/.test(s)) return decodeURIComponent(s);
  } catch {
    /* ignore */
  }
  return s;
};

const AuditLogList: React.FC = () => {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [filteredLogs, setFilteredLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [activeFilterColumn, setActiveFilterColumn] = useState<string | null>(null);

  useEffect(() => {
    loadLogs();
  }, []);

  useEffect(() => {
    filterLogs();
  }, [logs, searchTerm, actionFilter]);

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

  const loadLogs = async () => {
    try {
      const data = await api.getAuditLogs();
      setLogs(data);
    } catch (err) {
      console.error('Failed to load audit logs', err);
    } finally {
      setLoading(false);
    }
  };

  const filterLogs = () => {
    let result = logs;
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      result = result.filter(log =>
        formatAuditUserName(log.userName).toLowerCase().includes(term) ||
        log.details?.toLowerCase().includes(term) ||
        log.entityType.toLowerCase().includes(term)
      );
    }
    if (actionFilter !== 'ALL') {
      result = result.filter(log => log.action === actionFilter);
    }
    setFilteredLogs(result);
  };

  const handleFilterClick = useCallback((column: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveFilterColumn(prev => prev === column ? null : column);
  }, []);

  const getActionBadge = (action: string) => {
    switch (action) {
      case 'CREATE':
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700 border border-green-200"><PlusCircle size={12}/> Create</span>;
      case 'UPDATE':
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700 border border-blue-200"><Edit size={12}/> Update</span>;
      case 'DELETE':
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700 border border-red-200"><Trash2 size={12}/> Delete</span>;
      case 'LOGIN':
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-700 border border-purple-200"><ShieldCheck size={12}/> Login</span>;
      default:
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700 border border-gray-200">{action}</span>;
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader2 className="animate-spin text-blue-600" size={32} />
      </div>
    );
  }

  return (
    <StandardCardList
      title="Operation Audit"
      hideTitleBlock
      searchPlaceholder="Search logs..."
      searchValue={searchTerm}
      onSearchChange={setSearchTerm}
      onSearchClear={() => setSearchTerm('')}
    >
      <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
              <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>User</th>
              <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} relative overflow-visible`}>
                <div className="flex items-center gap-1">
                  <span>Action</span>
                  <button
                    type="button"
                    onClick={(e) => handleFilterClick('action', e)}
                    className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${actionFilter !== 'ALL' ? 'text-blue-600' : ''}`}
                    title="Filter by action"
                  >
                    <Filter size={14} />
                  </button>
                </div>
                {activeFilterColumn === 'action' && (
                  <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[160px]`}>
                    <div className="py-1">
                      {ACTION_OPTIONS.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => { setActionFilter(opt); setActiveFilterColumn(null); }}
                          className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${actionFilter === opt ? 'text-blue-600 font-medium bg-blue-50' : 'text-gray-700'}`}
                        >
                          {opt === 'ALL' ? 'All Actions' : opt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </th>
              <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>Entity</th>
              <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>Details</th>
              <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} text-right`}>Time & IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 text-sm">
            {filteredLogs.map((log) => (
              <tr key={log.id} className="hover:bg-indigo-50/30 transition-colors">
                <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500">
                      <User size={14} />
                    </div>
                    <span className="font-medium text-gray-700">{formatAuditUserName(log.userName)}</span>
                  </div>
                </td>
                <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                  {getActionBadge(log.action)}
                </td>
                <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                  <div className="flex flex-col">
                    <span className="font-medium text-gray-800">{log.entityType}</span>
                    <span className="text-xs text-gray-400 font-mono">ID: {log.entityId}</span>
                  </div>
                </td>
                <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-gray-600 max-w-xs truncate`} title={log.details}>
                  {log.details || '-'}
                </td>
                <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-right`}>
                  <div className="flex flex-col items-end gap-1">
                    <div className="flex items-center gap-1.5 text-gray-700">
                      <CalendarClock size={14} className="text-gray-400" />
                      {new Date(log.createdAt).toLocaleString()}
                    </div>
                    {log.ipAddress && (
                      <span className="text-xs text-gray-400 font-mono">{log.ipAddress}</span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {filteredLogs.length === 0 && (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                  No audit logs found matching your criteria.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </StandardCardList>
  );
};

export default AuditLogList;
