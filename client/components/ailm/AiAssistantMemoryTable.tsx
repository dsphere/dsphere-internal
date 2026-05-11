import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Trash2, AlertCircle, CheckCircle, XCircle, Zap } from 'lucide-react';
import { api } from '../../services/api';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';

interface MemoryEntry {
  id: number;
  queryHash: string;
  queryPreview: string;
  toolCount: number;
  successCount: number;
  failureCount: number;
  confidence: number;
  isDisabled: boolean;
  disableReason?: string;
  lastUsedAt: string;
  createdAt: string;
}

interface MemoryStats {
  totalEntries: number;
  avgConfidence: number;
  disabledCount: number;
}

interface AiAssistantMemoryTableProps {
  canManage?: boolean;
}

const formatConfidence = (value: number) => {
  if (!Number.isFinite(value)) return '0%';
  return `${(value * 100).toFixed(1)}%`;
};

const formatDate = (dateStr: string) => {
  if (!dateStr) return '-';
  const date = new Date(dateStr);
  return date.toLocaleString();
};

const AiAssistantMemoryTable: React.FC<AiAssistantMemoryTableProps> = ({ canManage = false }) => {
  const { t } = useLanguage();
  const { showApiError, showNotification } = useNotification();
  const [loading, setLoading] = useState(true);
  const [entries, setEntries] = useState<MemoryEntry[]>([]);
  const [stats, setStats] = useState<MemoryStats>({ totalEntries: 0, avgConfidence: 0, disabledCount: 0 });
  const [clearing, setClearing] = useState(false);
  const [clearingEntry, setClearingEntry] = useState<string | null>(null);

  const tr = useCallback(
    (key: string, fallback: string) => {
      const value = t(key);
      return value && value !== key ? value : fallback;
    },
    [t]
  );

  const loadMemory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.request('/ai/memory?limit=100');
      setEntries(res?.entries || []);
      setStats(res?.stats || { totalEntries: 0, avgConfidence: 0, disabledCount: 0 });
    } catch (err) {
      showApiError(err, tr('aiLlm.assistantMemory.loadError', 'Failed to load memory'));
    } finally {
      setLoading(false);
    }
  }, [showApiError, tr]);

  useEffect(() => {
    loadMemory();
  }, [loadMemory]);

  const handleClearAll = async () => {
    if (!confirm(tr('aiLlm.assistantMemory.confirmClearAll', 'Clear all AI Assistant memory? This cannot be undone.'))) {
      return;
    }
    setClearing(true);
    try {
      const res = await api.request('/ai/memory', { method: 'DELETE' });
      showNotification(tr('aiLlm.assistantMemory.clearedSuccess', `Cleared ${res?.clearedCount || 0} entries`), 'success');
      await loadMemory();
    } catch (err) {
      showApiError(err, tr('aiLlm.assistantMemory.clearError', 'Failed to clear memory'));
    } finally {
      setClearing(false);
    }
  };

  const handleClearEntry = async (queryHash: string) => {
    setClearingEntry(queryHash);
    try {
      await api.request(`/ai/memory/${queryHash}`, { method: 'DELETE' });
      showNotification(tr('aiLlm.assistantMemory.entryCleared', 'Memory entry cleared'), 'success');
      await loadMemory();
    } catch (err) {
      showApiError(err, tr('aiLlm.assistantMemory.clearEntryError', 'Failed to clear entry'));
    } finally {
      setClearingEntry(null);
    }
  };

  const getConfidenceColor = (confidence: number) => {
    if (confidence >= 0.8) return 'text-green-600 bg-green-50';
    if (confidence >= 0.5) return 'text-amber-600 bg-amber-50';
    return 'text-red-600 bg-red-50';
  };

  return (
    <div className="space-y-4 mt-4 px-4">
      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="flex items-center gap-2 text-gray-500 text-sm mb-1">
            <Zap size={14} />
            {tr('aiLlm.assistantMemory.stats.totalEntries', 'Total Entries')}
          </div>
          <div className="text-2xl font-semibold text-gray-900">{stats.totalEntries}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="flex items-center gap-2 text-gray-500 text-sm mb-1">
            <CheckCircle size={14} />
            {tr('aiLlm.assistantMemory.stats.avgConfidence', 'Avg Confidence')}
          </div>
          <div className="text-2xl font-semibold text-gray-900">{formatConfidence(stats.avgConfidence)}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="flex items-center gap-2 text-gray-500 text-sm mb-1">
            <XCircle size={14} />
            {tr('aiLlm.assistantMemory.stats.disabledCount', 'Disabled')}
          </div>
          <div className="text-2xl font-semibold text-gray-900">{stats.disabledCount}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4 flex items-center justify-center gap-2">
          <button
            onClick={loadMemory}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-md transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            {tr('common.refresh', 'Refresh')}
          </button>
          {canManage && (
            <button
              onClick={handleClearAll}
              disabled={clearing || entries.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm text-red-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors disabled:opacity-50"
            >
              <Trash2 size={14} />
              {tr('aiLlm.assistantMemory.clearAll', 'Clear All')}
            </button>
          )}
        </div>
      </div>

      {/* Description */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-blue-800">
        <div className="flex items-start gap-2">
          <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
          <div>
            <p className="font-medium mb-1">{tr('aiLlm.assistantMemory.description.title', 'About AI Assistant Memory')}</p>
            <p className="text-blue-700">
              {tr(
                'aiLlm.assistantMemory.description.body',
                'AI Assistant learns which tools to use based on your queries. High confidence entries are used for faster tool selection. Low confidence or frequently failing entries are automatically disabled.'
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {tr('aiLlm.assistantMemory.table.query', 'Query')}
                </th>
                <th className="px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider text-center">
                  {tr('aiLlm.assistantMemory.table.tools', 'Tools')}
                </th>
                <th className="px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider text-center">
                  {tr('aiLlm.assistantMemory.table.success', 'Success')}
                </th>
                <th className="px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider text-center">
                  {tr('aiLlm.assistantMemory.table.failure', 'Failure')}
                </th>
                <th className="px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider text-center">
                  {tr('aiLlm.assistantMemory.table.confidence', 'Confidence')}
                </th>
                <th className="px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider text-center">
                  {tr('aiLlm.assistantMemory.table.status', 'Status')}
                </th>
                <th className="px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {tr('aiLlm.assistantMemory.table.lastUsed', 'Last Used')}
                </th>
                {canManage && (
                  <th className="px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider text-center">
                    {tr('common.actions', 'Actions')}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={canManage ? 8 : 7} className="px-4 py-12 text-center text-gray-500">
                    <RefreshCw size={20} className="inline animate-spin mr-2" />
                    {tr('common.loading', 'Loading...')}
                  </td>
                </tr>
              ) : entries.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 8 : 7} className="px-4 py-12 text-center text-gray-500">
                    <Zap size={24} className="inline mb-2 text-gray-300" />
                    <p>{tr('aiLlm.assistantMemory.empty', 'No memory entries yet. Start using AI Assistant to build memory.')}</p>
                  </td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr key={entry.queryHash} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3">
                      <div className="max-w-md">
                        <p className="text-sm text-gray-900 truncate" title={entry.queryPreview}>
                          {entry.queryPreview}
                        </p>
                        <p className="text-xs text-gray-400 font-mono">{entry.queryHash.substring(0, 12)}...</p>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700">
                        {entry.toolCount}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="text-sm text-green-600 font-medium">{entry.successCount}</span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="text-sm text-red-600 font-medium">{entry.failureCount}</span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${getConfidenceColor(entry.confidence)}`}
                      >
                        {formatConfidence(entry.confidence)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      {entry.isDisabled ? (
                        <span
                          className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-50 text-red-700"
                          title={entry.disableReason || 'Disabled'}
                        >
                          <XCircle size={12} className="mr-1" />
                          {tr('aiLlm.assistantMemory.status.disabled', 'Disabled')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-50 text-green-700">
                          <CheckCircle size={12} className="mr-1" />
                          {tr('aiLlm.assistantMemory.status.active', 'Active')}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-500">{formatDate(entry.lastUsedAt)}</td>
                    {canManage && (
                      <td className="px-4 py-3 text-center">
                        <button
                          onClick={() => handleClearEntry(entry.queryHash)}
                          disabled={clearingEntry === entry.queryHash}
                          className="inline-flex items-center p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors disabled:opacity-50"
                          title={tr('aiLlm.assistantMemory.clearEntry', 'Clear this entry')}
                        >
                          {clearingEntry === entry.queryHash ? (
                            <RefreshCw size={14} className="animate-spin" />
                          ) : (
                            <Trash2 size={14} />
                          )}
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default AiAssistantMemoryTable;
