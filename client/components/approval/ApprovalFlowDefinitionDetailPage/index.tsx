import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { GitBranch, Pencil, Workflow } from 'lucide-react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../../services/api';
import { useAuth } from '../../../contexts/useAuth';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import { hasApiPermission } from '../../../utils/accessControl';
import StandardSubPage from '../../uicontrols/StandardSubPage';
import LeaveApprovalFlowPreview from '../../workflow/LeaveApprovalFlowPreview';

type ApprovalFlowModuleRow = {
  moduleKey: string;
  flowKey: string;
  workflowType: string;
};

export type ApprovalFlowDefinitionDetailPageProps = {
  /** Same pattern as {@link ProjectDetail}: parent supplies back (list or `location.state.returnTo`). */
  onBack: () => void;
};

function domainLabel(flowKey: string, tt: (k: string, f: string) => string): string {
  const k = `approvalCenter.definitions.domain.${flowKey}`;
  const v = tt(k, '');
  if (v && v !== k) return v;
  return flowKey;
}

function moduleLabel(moduleKey: string, flowKey: string, tt: (k: string, f: string) => string): string {
  const mk = `approvalCenter.definitions.module.${moduleKey}`;
  const mv = tt(mk, '');
  if (mv && mv !== mk) return mv;
  return domainLabel(flowKey, tt);
}

const ApprovalFlowDefinitionDetailPage: React.FC<ApprovalFlowDefinitionDetailPageProps> = ({ onBack }) => {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const navigate = useNavigate();
  const location = useLocation();
  const { flowKey: flowKeyParam } = useParams<{ flowKey: string }>();
  const detailSearchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);

  const canRead = hasApiPermission(user, 'APPROVAL_CENTER', 'READ');
  const canEdit = hasApiPermission(user, 'APPROVAL_CENTER', 'EDIT');
  const flowKey = decodeURIComponent(String(flowKeyParam || '').trim());
  const isNewFlow = detailSearchParams.get('new') === '1';

  const tt = useCallback(
    (key: string, fallback: string) => {
      const v = t(key);
      return !v || v === key ? fallback : v;
    },
    [t]
  );

  const replaceDetailSearchParams = useCallback(
    (updater: (next: URLSearchParams) => void) => {
      const next = new URLSearchParams(location.search);
      updater(next);
      const query = next.toString();
      navigate(
        {
          pathname: location.pathname,
          search: query ? `?${query}` : ''
        },
        {
          replace: true,
          state: location.state
        }
      );
    },
    [location.pathname, location.search, location.state, navigate]
  );

  const [moduleRows, setModuleRows] = useState<ApprovalFlowModuleRow[]>([]);
  const [modulesLoading, setModulesLoading] = useState(false);
  const [editControls, setEditControls] = useState<{
    editing: boolean;
    saving: boolean;
    startEdit: () => void;
    cancelEdit: () => void;
    saveEdit: () => void;
  } | null>(null);

  const loadModules = useCallback(async () => {
    try {
      setModulesLoading(true);
      const res = await api.common.listApprovalFlowModules();
      const data = (res as { data?: unknown })?.data;
      setModuleRows(Array.isArray(data) ? (data as ApprovalFlowModuleRow[]) : []);
    } catch (e: unknown) {
      const msg =
        e instanceof Error ? e.message : tt('approvalCenter.definitions.modulesLoadFailed', 'Failed to load modules');
      showNotification(msg, 'error');
      setModuleRows([]);
    } finally {
      setModulesLoading(false);
    }
  }, [showNotification, tt]);

  useEffect(() => {
    void loadModules();
  }, [loadModules]);

  const moduleFlowOptions = useMemo(
    () =>
      moduleRows.map((m) => ({
        value: m.flowKey,
        label: moduleLabel(m.moduleKey, m.flowKey, tt)
      })),
    [moduleRows, tt]
  );

  const moduleLabelByFlowKey = useCallback(
    (targetFlowKey: string) => {
      const moduleRow = moduleRows.find((m) => m.flowKey === targetFlowKey);
      if (!moduleRow) return domainLabel(targetFlowKey, tt);
      return moduleLabel(moduleRow.moduleKey, moduleRow.flowKey, tt);
    },
    [moduleRows, tt]
  );

  const handleBack = useCallback(() => {
    onBack();
  }, [onBack]);

  // Safety net: if some event-capture bug keeps this component mounted after route changed,
  // force browser-level sync to the current URL so the view cannot stay stuck on this page.
  useEffect(() => {
    if (location.pathname.startsWith('/approval-center/definitions/')) return;
    const target = `${location.pathname}${location.search}${location.hash}`;
    window.location.assign(target);
  }, [location.hash, location.pathname, location.search]);

  if (!canRead) return <Navigate to="/approval-center" replace />;
  if (!flowKey) return <Navigate to="/approval-center?tab=definitions" replace />;

  return (
    <StandardSubPage
      onBack={handleBack}
      title={(
        <>{tt('approvalCenter.definitions.drawerSubtitle', 'Approval flow definition')}</>
      )}
      headerMeta={(
        <div className="flex flex-wrap items-center gap-4 mt-1 text-sm text-gray-500">
          <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
            {moduleLabelByFlowKey(flowKey)}
          </span>
          <div className="flex items-center gap-1.5">
            <GitBranch size={14} />
            <span className="font-mono text-gray-700">{flowKey}</span>
          </div>
        </div>
      )}
      headerActions={(
        <div className="flex items-center gap-2">
          {canEdit && (
            <button
              type="button"
              onClick={() => navigate(`/approval-center/bpm/designer?flowKey=${encodeURIComponent(flowKey)}&new=1`)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-200 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition-colors text-sm font-medium"
            >
              <Workflow size={15} />
              {tt('approvalCenter.definitions.designInBpm', 'Design in BPM Editor')}
            </button>
          )}
          {canEdit && editControls && !editControls.editing ? (
            <button
              type="button"
              onClick={editControls.startEdit}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-200 text-blue-700 bg-blue-50 hover:bg-blue-100 transition-colors text-sm font-medium"
            >
              <Pencil size={15} />
              {tt('common.edit', 'Edit')}
            </button>
          ) : null}
        </div>
      )}
    >
      <LeaveApprovalFlowPreview
        flowKey={flowKey}
        tt={tt}
        canEdit={canEdit}
        autoEdit={isNewFlow}
        moduleFlowOptions={moduleFlowOptions}
        moduleSelectionLabel={moduleLabelByFlowKey(flowKey)}
        modulesLoading={modulesLoading}
        onSelectFlowKey={(nextFlowKey) => {
          const nextSearch = new URLSearchParams(detailSearchParams);
          if (!isNewFlow) nextSearch.delete('new');
          const nextQuery = nextSearch.toString();
          navigate(
            `/approval-center/definitions/${encodeURIComponent(nextFlowKey)}${nextQuery ? `?${nextQuery}` : ''}`,
            { state: location.state }
          );
        }}
        onAfterPublish={() => {
          if (!isNewFlow) return;
          replaceDetailSearchParams((next) => {
            next.delete('new');
          });
        }}
        onEditControlsChange={setEditControls}
      />
    </StandardSubPage>
  );
};

export default ApprovalFlowDefinitionDetailPage;
