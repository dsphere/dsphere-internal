import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { type SecurityEvent, SECURITY_EVENT_TYPES, SECURITY_SEVERITIES } from './types';
import ListColumnFilter from '../uicontrols/ListColumnFilter';
import { type ListColumnFilterOption } from '../uicontrols/ListColumnFilter';

const SecurityEventsLogs: React.FC = () => {
  const { t } = useLanguage();
  const { showApiError } = useNotification();
  const [loading, setLoading] = useState(false);
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [filters, setFilters] = useState({
    eventType: [] as string[],
    severity: [] as string[],
  });
  const [openFilter, setOpenFilter] = useState<string | null>(null);

  const tr = useCallback((key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  }, [t]);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getSecurityEvents({
        page,
        pageSize: 20,
        eventType: filters.eventType[0] || undefined,
        severity: filters.severity[0] || undefined,
      });
      setEvents(data.data || []);
      setTotalPages(data.pagination?.totalPages || 1);
      setTotal(data.pagination?.total || 0);
    } catch (error) {
      showApiError(error, tr('dlp.securityEvents.error.load', 'Failed to load security events'));
      setEvents([]);
    } finally {
      setLoading(false);
    }
  }, [page, filters, showApiError, tr]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const getEventTypeLabel = (typeValue: string) => {
    return tr(`dlp.securityEvents.eventType.${typeValue}`, SECURITY_EVENT_TYPES.find((t) => t.value === typeValue)?.label || typeValue);
  };

  const getSeverityLabel = (severityValue: string) => {
    return tr(`dlp.securityEvents.severity.${severityValue}`, SECURITY_SEVERITIES.find((s) => s.value === severityValue)?.label || severityValue);
  };

  const eventTypeOptions: ListColumnFilterOption[] = SECURITY_EVENT_TYPES.map((type) => ({
    key: type.value,
    label: getEventTypeLabel(type.value),
  }));

  const severityOptions: ListColumnFilterOption[] = SECURITY_SEVERITIES.map((sev) => ({
    key: sev.value,
    label: getSeverityLabel(sev.value),
  }));

  const getEventTypeConfig = (type: string) => {
    const config = SECURITY_EVENT_TYPES.find((t) => t.value === type) || { value: type, label: type, color: 'gray', source: 'realtime' as const };
    return { ...config, label: getEventTypeLabel(type) };
  };

  const getSeverityConfig = (severity: string) => {
    const config = SECURITY_SEVERITIES.find((s) => s.value === severity) || { value: severity, label: severity, color: 'gray' };
    return { ...config, label: getSeverityLabel(severity) };
  };

  const severityColorClasses: Record<string, string> = {
    red: 'bg-red-100 text-red-700',
    orange: 'bg-orange-100 text-orange-700',
    yellow: 'bg-yellow-100 text-yellow-700',
    gray: 'bg-gray-100 text-gray-700',
  };

  const eventTypeColorClasses: Record<string, string> = {
    red: 'bg-red-100 text-red-700',
    orange: 'bg-orange-100 text-orange-700',
    yellow: 'bg-yellow-100 text-yellow-700',
    purple: 'bg-purple-100 text-purple-700',
    blue: 'bg-blue-100 text-blue-700',
    gray: 'bg-gray-100 text-gray-700',
  };

  const actionColorClasses: Record<string, string> = {
    blocked: 'bg-red-100 text-red-700',
    masked: 'bg-orange-100 text-orange-700',
    sanitized: 'bg-yellow-100 text-yellow-700',
    logged: 'bg-gray-100 text-gray-700',
  };

  return (
    <div className="space-y-4">
      {/* Table */}
      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10">
              <th className="px-6 py-4 font-medium">{tr('dlp.securityEvents.col.time', 'Time')}</th>
              <th className="px-6 py-4 font-medium">
                <div className="flex items-center gap-1">
                  {tr('dlp.securityEvents.col.eventType', 'Event Type')}
                  <ListColumnFilter
                    title={tr('dlp.securityEvents.col.eventType', 'Event Type')}
                    onToggle={() => setOpenFilter(openFilter === 'eventType' ? null : 'eventType')}
                    isOpen={openFilter === 'eventType'}
                    activeCount={filters.eventType.length}
                    allLabel={tr('dlp.securityEvents.filter.allTypes', 'All Event Types')}
                    isAllSelected={filters.eventType.length === 0}
                    onClear={() => { setFilters((prev) => ({ ...prev, eventType: [] })); setPage(1); }}
                    options={eventTypeOptions}
                    selectedKeys={filters.eventType}
                    onToggleOption={(key) => { setFilters((prev) => ({ ...prev, eventType: [key] })); setPage(1); setOpenFilter(null); }}
                    showAllOption={true}
                  />
                </div>
              </th>
              <th className="px-6 py-4 font-medium">
                <div className="flex items-center gap-1">
                  {tr('dlp.securityEvents.col.severity', 'Severity')}
                  <ListColumnFilter
                    title={tr('dlp.securityEvents.col.severity', 'Severity')}
                    onToggle={() => setOpenFilter(openFilter === 'severity' ? null : 'severity')}
                    isOpen={openFilter === 'severity'}
                    activeCount={filters.severity.length}
                    allLabel={tr('dlp.securityEvents.filter.allSeverities', 'All Severities')}
                    isAllSelected={filters.severity.length === 0}
                    onClear={() => { setFilters((prev) => ({ ...prev, severity: [] })); setPage(1); }}
                    options={severityOptions}
                    selectedKeys={filters.severity}
                    onToggleOption={(key) => { setFilters((prev) => ({ ...prev, severity: [key] })); setPage(1); setOpenFilter(null); }}
                    showAllOption={true}
                  />
                </div>
              </th>
              <th className="px-6 py-4 font-medium">{tr('dlp.securityEvents.col.action', 'Action')}</th>
              <th className="px-6 py-4 font-medium">{tr('dlp.securityEvents.col.details', 'Details')}</th>
              <th className="px-6 py-4 font-medium">{tr('dlp.securityEvents.col.user', 'User')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {events.map((event) => {
                const typeConfig = getEventTypeConfig(event.event_type);
                const sevConfig = getSeverityConfig(event.severity);
                return (
                  <tr key={event.id} className="hover:bg-blue-50/30 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      <div>{new Date(event.created_at).toLocaleDateString()}</div>
                      <div className="text-xs text-gray-400">{new Date(event.created_at).toLocaleTimeString()}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${eventTypeColorClasses[typeConfig.color] || eventTypeColorClasses.gray}`}>
                          {typeConfig.label}
                        </span>
                        {typeConfig.source === 'ueba' && (
                          <span className="px-1.5 py-0.5 rounded text-xs bg-purple-100 text-purple-700">
                            {tr('dlp.securityEvents.source.ueba', 'UEBA')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${severityColorClasses[sevConfig.color] || severityColorClasses.gray}`}>
                        {sevConfig.label}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${actionColorClasses[event.action_taken] || actionColorClasses.logged}`}>
                        {tr(`dlp.securityEvents.action.${event.action_taken}`, event.action_taken)}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-500 max-w-xs">
                      <div className="truncate" title={event.sample_text || event.pattern_matched || ''}>
                        {event.sample_text || event.pattern_matched || '-'}
                      </div>
                      {event.threat_score != null && (
                        <div className="text-xs text-gray-400">
                          {tr('dlp.securityEvents.col.threatScore', 'Score')}: {(event.threat_score * 100).toFixed(0)}%
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
                      {event.user_name || event.user_id || '-'}
                    </td>
                  </tr>
                );
              })}
              {events.length === 0 && !loading && (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-gray-500">
                    {tr('dlp.securityEvents.empty', 'No security events recorded. Events appear when prompt injection or jailbreak attempts are detected.')}
                  </td>
                </tr>
              )}
              {loading && (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center">
                    <div className="flex justify-center">
                      <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-600" />
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100">
            <div className="text-sm text-gray-500">
              {tr('dlp.securityEvents.pagination.showing', 'Showing')} {((page - 1) * 20) + 1} - {Math.min(page * 20, total)} {tr('dlp.securityEvents.pagination.of', 'of')} {total}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="px-3 py-1 text-sm border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {tr('common.previous', 'Previous')}
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="px-3 py-1 text-sm border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {tr('common.next', 'Next')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default SecurityEventsLogs;
