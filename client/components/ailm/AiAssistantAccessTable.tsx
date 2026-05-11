import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../services/api';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import UiCheckbox from '../uicontrols/UiCheckbox';
import { UiPermissionIcon } from '../../utils/rolePermissionIcons';

interface AssistantAccessRow {
  componentKey: string;
  name: string;
  description: string;
  canRead: boolean;
  canUpdate: boolean;
}

interface AiAssistantAccessTableProps {
  searchTerm?: string;
  canManage?: boolean;
}

const COMPONENT_KEYS = [
  'sales_projects',
  'product_roadmap',
  'tickets',
  'rd_projects',
  'customers',
  'qa',
  'knowledge',
  'recruitment',
  'members',
  'tasks',
  'tenant_settings',
  'cloud_billing',
  'technical_center_runner',
  'email',
] as const;

const COMPONENT_KEY_TO_UI_NAV: Record<string, string> = {
  sales_projects: 'UI_NAV_SALES_PROJECTS',
  product_roadmap: 'UI_NAV_PRODUCT_ROADMAP',
  tickets: 'UI_NAV_TICKETS',
  rd_projects: 'UI_NAV_RD_PROJECTS',
  customers: 'UI_NAV_CUSTOMERS',
  qa: 'UI_NAV_QA',
  knowledge: 'UI_NAV_KNOWLEDGE',
  recruitment: 'UI_NAV_RECRUITMENT',
  members: 'UI_NAV_MEMBERS',
  tasks: 'UI_NAV_TASKS',
  tenant_settings: 'UI_NAV_SETTINGS',
  cloud_billing: 'UI_NAV_CLOUD_BILLING',
  technical_center_runner: 'UI_NAV_TECHNICAL_CENTER',
  email: 'UI_NAV_EMAIL',
};

const getLocalizedName = (t: (key: string) => string, componentKey: string): string => {
  const key = `settings.ai.assistantAccess.components.${componentKey}.name`;
  const value = t(key);
  return value && value !== key ? value : componentKey;
};

const getLocalizedDescription = (t: (key: string) => string, componentKey: string): string => {
  const key = `settings.ai.assistantAccess.components.${componentKey}.description`;
  const value = t(key);
  return value && value !== key ? value : '-';
};

const AiAssistantAccessTable: React.FC<AiAssistantAccessTableProps> = ({
  searchTerm = '',
  canManage = false,
}) => {
  const { t } = useLanguage();
  const { showApiError } = useNotification();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rows, setRows] = useState<AssistantAccessRow[]>([]);
  const rowsRef = useRef<AssistantAccessRow[]>([]);

  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  const tr = (key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  };

  const getComponentName = (componentKey: string) => getLocalizedName(t, componentKey);
  const getComponentDescription = (componentKey: string) => getLocalizedDescription(t, componentKey);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api.getAssistantComponentAccess();
      const list = Array.isArray(res?.entries) ? res.entries : [];
      const normalized = list.map((item: any) => ({
        componentKey: String(item.componentKey || ''),
        name: String(item.name || ''),
        description: String(item.description || ''),
        canRead: item.canRead === true,
        canUpdate: item.canUpdate === true,
      }));
      setRows(normalized);
    } catch (error) {
      showApiError(error, tr('settings.ai.assistantAccess.loadFailed', 'Failed to load AI assistant access.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const filteredRows = useMemo(() => {
    const keyword = searchTerm.trim().toLowerCase();
    if (!keyword) return rows;
    return rows.filter((row) =>
      [row.componentKey, row.name, row.description]
        .map((entry) => String(entry || '').toLowerCase())
        .some((entry) => entry.includes(keyword))
    );
  }, [rows, searchTerm]);

  const persistWithRevert = async (next: AssistantAccessRow[], before: AssistantAccessRow[]) => {
    setSaving(true);
    try {
      const payload = next.map((row) => ({
        componentKey: row.componentKey,
        canRead: Boolean(row.canRead),
        canUpdate: Boolean(row.canUpdate),
      }));
      const res = await api.putAssistantComponentAccess(payload);
      const updated = Array.isArray(res?.entries)
        ? res.entries.map((item: any) => ({
            componentKey: String(item.componentKey || ''),
            name: String(item.name || ''),
            description: String(item.description || ''),
            canRead: item.canRead === true,
            canUpdate: item.canUpdate === true,
          }))
        : next;
      setRows(updated);
    } catch (error) {
      showApiError(error, tr('settings.ai.assistantAccess.saveFailed', 'Failed to save AI assistant access.'));
      setRows(before);
    } finally {
      setSaving(false);
    }
  };

  const setAccess = (componentKey: string, patch: Partial<AssistantAccessRow>) => {
    if (!canManage) return;
    const before = rowsRef.current;
    const next = before.map((row) => (row.componentKey === componentKey ? { ...row, ...patch } : row));
    setRows(next);
    void persistWithRevert(next, before);
  };

  return (
    <div className="space-y-4 min-h-[400px]">
      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
              <th className="px-6 py-4 font-medium">
                {t('settings.ai.assistantAccess.column.component') || tr('settings.ai.assistantAccess.component', 'Component')}
              </th>
              <th className="px-6 py-4 font-medium">
                {t('settings.ai.assistantAccess.column.description') || tr('settings.ai.assistantAccess.description', 'Description')}
              </th>
              <th className="px-6 py-4 font-medium whitespace-nowrap">
                {t('settings.ai.assistantAccess.column.read') || tr('settings.ai.assistantAccess.read', 'Read')}
              </th>
              <th className="px-6 py-4 font-medium whitespace-nowrap">
                {t('settings.ai.assistantAccess.column.update') || tr('settings.ai.assistantAccess.update', 'Update')}
              </th>
              <th className="px-6 py-4 font-medium whitespace-nowrap">
                {t('settings.ai.assistantAccess.column.status') || tr('settings.ai.assistantAccess.status', 'Status')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-sm text-gray-500 text-center">
                  {t('common.loading') || 'Loading...'}
                </td>
              </tr>
            ) : filteredRows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-sm text-gray-500 text-center">
                  {t('customerList.noResults') || 'No results found.'}
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => {
                const statusClass = row.canRead || row.canUpdate
                  ? 'bg-blue-100 text-blue-700'
                  : 'bg-gray-100 text-gray-600';
                const statusText = row.canRead || row.canUpdate
                  ? tr('settings.ai.assistantAccess.enabled', 'Enabled')
                  : tr('settings.ai.assistantAccess.disabled', 'Disabled');
                return (
                  <tr key={row.componentKey} className="text-sm text-gray-700 hover:bg-blue-50/30 transition-colors">
                    <td className="px-6 py-4">
                      <div className="inline-flex items-center gap-2 font-semibold text-gray-800">
                        <UiPermissionIcon
                          permissionKey={COMPONENT_KEY_TO_UI_NAV[row.componentKey] || 'UI_NAV_AI_ASSISTANT'}
                          size={16}
                          className="shrink-0 text-gray-500"
                        />
                        <span>{getComponentName(row.componentKey)}</span>
                      </div>
                      <div className="font-mono text-xs text-gray-400">{row.componentKey}</div>
                    </td>
                    <td className="px-6 py-4 text-gray-600">{getComponentDescription(row.componentKey)}</td>
                    <td className="px-6 py-4">
                      <label className="inline-flex items-center gap-2">
                        <UiCheckbox
                          checked={row.canRead}
                          disabled={!canManage || saving}
                          onChange={(event) => {
                            setAccess(row.componentKey, { canRead: event.target.checked });
                          }}
                          className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 disabled:opacity-50"
                        />
                      </label>
                    </td>
                    <td className="px-6 py-4">
                      <label className="inline-flex items-center gap-2">
                        <UiCheckbox
                          checked={row.canUpdate}
                          disabled={!canManage || saving}
                          onChange={(event) => {
                            setAccess(row.componentKey, { canUpdate: event.target.checked });
                          }}
                          className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 disabled:opacity-50"
                        />
                      </label>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${statusClass}`}>
                        {statusText}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default AiAssistantAccessTable;
