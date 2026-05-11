import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../../services/api';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import UserNameAvatar from '../uicontrols/UserNameAvatar';
import { type DlpLog, type PaginatedResult, getTypeLabel, getActionLabel } from './types';

const formatDate = (raw: unknown): string => {
  if (raw == null || raw === '') return '-';

  let date: Date;
  if (raw instanceof Date) {
    date = raw;
  } else if (typeof raw === 'number') {
    date = new Date(raw);
  } else {
    const value = String(raw).trim();
    if (!value) return '-';

    // Safari/strict parsers may reject "YYYY-MM-DD HH:mm:ss" from MySQL.
    const normalized = value.match(/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}/)
      ? value.replace(' ', 'T')
      : value;
    date = new Date(normalized);

    // Fallback for pure Unix timestamp string.
    if (Number.isNaN(date.getTime()) && /^\d+$/.test(value)) {
      const asNum = Number(value);
      date = new Date(asNum);
    }

    // Fallback: if parsing still fails, show the raw value for debugging/visibility.
    if (Number.isNaN(date.getTime())) {
      return value;
    }
  }

  if (Number.isNaN(date.getTime())) return String(raw);
  return date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
};

const getActionBadgeClass = (action: string): string => {
  const colors: Record<string, string> = {
    logged: 'bg-gray-100 text-gray-600',
    masked: 'bg-yellow-100 text-yellow-700',
    blocked: 'bg-red-100 text-red-700',
  };
  return colors[action] || 'bg-gray-100 text-gray-600';
};

const DlpDetectionLogs: React.FC = () => {
  const { showApiError } = useNotification();
  const { t } = useLanguage();
  const tr = useCallback((key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  }, [t]);
  const localizeTypeLabel = useCallback((type: string) => {
    const labels: Record<string, string> = {
      email: tr('dlp.type.email', 'Email Addresses'),
      phone: tr('dlp.type.phone', 'Phone Numbers'),
      credit_card: tr('dlp.type.creditCard', 'Credit Card Numbers'),
      ssn: tr('dlp.type.ssn', 'SSN / ID Numbers'),
      api_key: tr('dlp.type.apiKey', 'API Keys / Secrets'),
      custom_regex: tr('dlp.type.customRegex', 'Custom Regex'),
      dlp_email: tr('dlp.type.email', 'Email Addresses'),
      dlp_phone: tr('dlp.type.phone', 'Phone Numbers'),
      dlp_credit_card: tr('dlp.type.creditCard', 'Credit Card Numbers'),
      dlp_ssn: tr('dlp.type.ssn', 'SSN / ID Numbers'),
      dlp_api_key: tr('dlp.type.apiKey', 'API Keys / Secrets'),
      dlp_custom_regex: tr('dlp.type.customRegex', 'Custom Regex'),
    };
    return labels[type] || getTypeLabel(type);
  }, [tr]);
  const [logs, setLogs] = useState<DlpLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const result: PaginatedResult<DlpLog> = await api.getDlpLogs({ page, pageSize: 20 });
      setLogs(result.data || []);
      setTotalPages(result.pagination?.totalPages || 1);
    } catch (error) {
      showApiError(error, tr('dlp.logs.error.load', 'Failed to load detection logs'));
    } finally {
      setLoading(false);
    }
  }, [page, showApiError, tr]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  if (loading && logs.length === 0) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div className="text-center py-12 text-gray-500">
        {tr('dlp.logs.empty', 'No detection logs yet. Logs will appear when DLP policies detect sensitive data.')}
      </div>
    );
  }

  return (
    <div>
      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10">
              <th className="px-6 py-4 font-medium">{tr('dlp.logs.col.logTime', 'Log Time')}</th>
              <th className="px-6 py-4 font-medium">{tr('dlp.logs.col.detector', 'Detector')}</th>
              <th className="px-6 py-4 font-medium">{tr('dlp.logs.col.action', 'Action')}</th>
              <th className="px-6 py-4 font-medium">{tr('dlp.logs.col.findings', 'Findings')}</th>
              <th className="px-6 py-4 font-medium">{tr('dlp.logs.col.policy', 'Policy')}</th>
              <th className="px-6 py-4 font-medium">{tr('dlp.logs.col.maskedSample', 'Masked Sample')}</th>
              <th className="px-6 py-4 font-medium">{tr('dlp.logs.col.user', 'User')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {logs.map((log) => (
              <tr key={log.id} className="hover:bg-blue-50/30 transition-colors">
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                  {formatDate(log.created_at ?? (log as any).createdAt)}
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className="text-sm text-gray-900">
                    {localizeTypeLabel(log.detector_type)}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className={`text-xs px-2 py-1 rounded-full ${getActionBadgeClass(log.action_taken)}`}>
                    {getActionLabel(log.action_taken)}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                  {log.findings_count}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                  {log.policy?.name || '-'}
                </td>
                <td className="px-6 py-4 text-sm text-gray-500 max-w-[360px]">
                  {log.sample_masked ? (
                    <span className="line-clamp-2 break-words" title={log.sample_masked}>
                      {log.sample_masked}
                    </span>
                  ) : (
                    '-'
                  )}
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <UserNameAvatar name={log.user_name} avatarUrl={log.user_avatar_url} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100">
          <div className="text-sm text-gray-500">
            {`${tr('common.page', 'Page')} ${page} ${tr('common.of', 'of')} ${totalPages}`}
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="px-3 py-1 text-sm border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {tr('common.previous', 'Previous')}
            </button>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="px-3 py-1 text-sm border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {tr('common.next', 'Next')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default DlpDetectionLogs;
