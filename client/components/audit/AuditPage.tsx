import React, { useMemo, useCallback, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { ShieldAlert } from 'lucide-react';
import TabSelector from '../uicontrols/TabSelector';
import AuditLogList from './AuditLogList';
import AiCallAuditList from './AiCallAuditList';
import AccessPermissionAuditList from './AccessPermissionAuditList';
import SystemLogsPage from './SystemLogsPage';
import UsageStatsPage from './UsageStatsPage';
import { canViewPageTab, canAccessSystemLogsPage } from '../../utils/accessControl';
import { AUDIT_TAB_KEY, USAGE_TAB_KEY, type AuditTabId } from '../../constants/permissions';

const TAB_OPERATION = 'operation';
const TAB_AI_CALLS = 'ai-calls';
const TAB_ACCESS_PERMISSION = 'access-permission';
const TAB_MODULE_USAGE = 'module-usage';
const TAB_SYSTEM_LOGS = 'system-logs';

type AuditPageTabId = AuditTabId | typeof TAB_SYSTEM_LOGS | typeof TAB_MODULE_USAGE;

const AuditPage: React.FC = () => {
  const { t } = useLanguage();
  const { user } = useAuth();

  const canSeeSystemLogs = useMemo(() => canAccessSystemLogsPage(user), [user]);

  const canSeeModuleUsage = useMemo(
    () =>
      canViewPageTab(user, USAGE_TAB_KEY, 'by_module') || canViewPageTab(user, USAGE_TAB_KEY, 'by_user'),
    [user],
  );

  const allowedAuditTabs = useMemo(() => {
    const all: AuditTabId[] = ['operation', 'ai-calls', 'access-permission'];
    const filtered: AuditPageTabId[] = all.filter((id) => canViewPageTab(user, AUDIT_TAB_KEY, id));
    if (canSeeModuleUsage) filtered.push(TAB_MODULE_USAGE);
    if (canSeeSystemLogs) filtered.push(TAB_SYSTEM_LOGS);
    return filtered;
  }, [user, canSeeSystemLogs, canSeeModuleUsage]);

  const [searchParams, setSearchParams] = useSearchParams();
  const tabFromUrl = searchParams.get('tab');
  const requestIdFromUrl = searchParams.get('requestId');
  const usageTabInUrl = searchParams.get('usageTab');

  const activeTab = useMemo((): AuditPageTabId => {
    let candidate: AuditPageTabId = TAB_OPERATION;
    if (tabFromUrl === TAB_SYSTEM_LOGS) candidate = TAB_SYSTEM_LOGS;
    else if (tabFromUrl === TAB_MODULE_USAGE) candidate = TAB_MODULE_USAGE;
    else if (tabFromUrl === TAB_ACCESS_PERMISSION) candidate = TAB_ACCESS_PERMISSION;
    else if (tabFromUrl === TAB_AI_CALLS || requestIdFromUrl) candidate = TAB_AI_CALLS;
    else if (tabFromUrl === TAB_OPERATION) candidate = TAB_OPERATION;
    if (allowedAuditTabs.includes(candidate)) return candidate;
    return allowedAuditTabs[0] ?? TAB_OPERATION;
  }, [tabFromUrl, requestIdFromUrl, allowedAuditTabs]);

  useEffect(() => {
    if (!allowedAuditTabs.length) return;
    if (tabFromUrl === activeTab) return;
    if (!tabFromUrl && activeTab === TAB_OPERATION) return;
    setSearchParams(
      (prev) => {
        const n = new URLSearchParams(prev);
        n.set('tab', activeTab);
        if (activeTab !== TAB_AI_CALLS) n.delete('requestId');
        if (activeTab !== TAB_MODULE_USAGE) n.delete('usageTab');
        return n;
      },
      { replace: true },
    );
  }, [activeTab, allowedAuditTabs.length, tabFromUrl, setSearchParams]);

  /** Drop `usageTab` when main audit tab is not Module Usage (e.g. bookmarked URL). */
  useEffect(() => {
    if (tabFromUrl === TAB_MODULE_USAGE) return;
    if (!usageTabInUrl) return;
    setSearchParams(
      (prev) => {
        const n = new URLSearchParams(prev);
        n.delete('usageTab');
        return n;
      },
      { replace: true },
    );
  }, [tabFromUrl, usageTabInUrl, setSearchParams]);

  const handleTabChange = useCallback(
    (nextTab: string) => {
      setSearchParams(
        (prev) => {
          const n = new URLSearchParams(prev);
          n.set('tab', nextTab);
          if (nextTab !== TAB_AI_CALLS) {
            n.delete('requestId');
          }
          if (nextTab !== TAB_MODULE_USAGE) {
            n.delete('usageTab');
          }
          return n;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const tabs = useMemo(
    () =>
      [
        { id: TAB_OPERATION, label: t('audit.tabOperation') || 'Operation Audit' },
        { id: TAB_AI_CALLS, label: t('audit.tabAiCalls') || 'AI Call Audit' },
        { id: TAB_ACCESS_PERMISSION, label: t('audit.tabAccessPermission') || 'Access Permission Audit' },
        { id: TAB_MODULE_USAGE, label: t('audit.tabModuleUsage') || 'Module Usage' },
        { id: TAB_SYSTEM_LOGS, label: t('audit.tabSystemLogs') || 'System Logs' },
      ].filter((tab) => allowedAuditTabs.includes(tab.id as AuditPageTabId)),
    [allowedAuditTabs, t],
  );

  return (
    <div className="p-5 space-y-5">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <ShieldAlert className="text-blue-600" size={24} />
          {t('sidebar.audit')}
        </h2>
        {allowedAuditTabs.length > 1 ? <TabSelector tabs={tabs} activeTab={activeTab} onTabChange={handleTabChange} /> : null}
      </div>
      {activeTab === TAB_OPERATION && <AuditLogList />}
      {activeTab === TAB_AI_CALLS && <AiCallAuditList initialRequestId={requestIdFromUrl ?? undefined} />}
      {activeTab === TAB_ACCESS_PERMISSION && <AccessPermissionAuditList />}
      {activeTab === TAB_MODULE_USAGE && <UsageStatsPage embeddedInAudit />}
      {activeTab === TAB_SYSTEM_LOGS && <SystemLogsPage embedded />}
    </div>
  );
};

export default AuditPage;
