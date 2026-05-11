import React, { useCallback, useEffect, useState } from 'react';
import { GitBranch, Loader2, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useNotification } from '../../contexts/useNotification';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import bpmApi, { BpmDefinition } from '../../services/api/bpm';

function formatTs(raw: string | null | undefined): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString();
}

export interface ApprovalFlowDefinitionsTabProps {
  tt: (key: string, fallback: string) => string;
  canEdit: boolean;
}

const ApprovalFlowDefinitionsTab: React.FC<ApprovalFlowDefinitionsTabProps> = ({ tt, canEdit }) => {
  const navigate = useNavigate();
  const { showNotification } = useNotification();
  const [loading, setLoading] = useState(true);
  const [definitions, setDefinitions] = useState<BpmDefinition[]>([]);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await bpmApi.listDefinitions();
      setDefinitions(res.definitions || []);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : tt('approvalCenter.definitions.loadFailed', 'Failed to load flow definitions');
      showNotification(msg, 'error');
      setDefinitions([]);
    } finally {
      setLoading(false);
    }
  }, [showNotification, tt]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleOpenDesigner = (definitionId?: string) => {
    if (definitionId) {
      navigate(`/approval-center/bpm/designer/${definitionId}`);
    } else {
      navigate('/approval-center/bpm/designer?new=1');
    }
  };

  const getModuleLabel = (flowKey: string): string => {
    const moduleKey = `approvalCenter.definitions.module.${flowKey}`;
    const moduleLabel = tt(moduleKey, '');
    if (moduleLabel) return moduleLabel;
    
    const domainKey = `approvalCenter.definitions.domain.${flowKey}`;
    const domainLabel = tt(domainKey, '');
    if (domainLabel) return domainLabel;
    
    return flowKey;
  };

  return (
    <StandardCardList
      title={tt('approvalCenter.definitions.heading', 'Flow Definitions')}
      subtitle={tt(
        'approvalCenter.definitions.subtitle',
        'Visual BPM workflow definitions with versioning and validation.'
      )}
      titleIcon={<GitBranch className="text-indigo-600" size={20} />}
      headerActions={
        canEdit ? (
          <button
            type="button"
            onClick={() => handleOpenDesigner()}
            className={STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary}
          >
            <Plus size={16} />
            {tt('approvalCenter.definitions.newFlowDefinition', 'New Flow Definition')}
          </button>
        ) : undefined
      }
    >
      {loading ? (
        <div className="flex items-center justify-center py-16 text-gray-500">
          <Loader2 className="animate-spin mr-2" size={18} />
          {tt('common.loading', 'Loading...')}
        </div>
      ) : definitions.length === 0 ? (
        <div className="py-16 text-center text-gray-500">
          <GitBranch size={48} className="mx-auto mb-3 opacity-30" />
          <p className="text-lg font-medium mb-1">{tt('approvalCenter.definitions.empty', 'No flow definitions yet')}</p>
          <p className="text-sm">{tt('approvalCenter.definitions.emptyHint', 'Create your first BPM flow definition to get started.')}</p>
        </div>
      ) : (
        <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                <th scope="col" className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{tt('approvalCenter.definitions.column.name', 'Name')}</th>
                <th scope="col" className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{tt('approvalCenter.definitions.column.module', 'Module')}</th>
                <th scope="col" className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{tt('approvalCenter.definitions.column.description', 'Description')}</th>
                <th scope="col" className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{tt('approvalCenter.definitions.column.status', 'Status')}</th>
                <th scope="col" className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{tt('approvalCenter.definitions.column.updated', 'Updated')}</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-100">
              {definitions.map((def) => {
                const hasActiveVersion = def.versions && def.versions.length > 0;
                return (
                  <tr
                    key={def.id}
                    className="group hover:bg-indigo-50/30 cursor-pointer"
                    onClick={() => handleOpenDesigner(def.id)}
                  >
                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-800 font-medium`}>
                      {def.name || def.flow_key}
                    </td>
                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-600`}>
                      {getModuleLabel(def.flow_key)}
                    </td>
                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-500 max-w-xs truncate`}>
                      {def.description || '—'}
                    </td>
                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm`}>
                      {hasActiveVersion ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                          {tt('approvalCenter.definitions.statusPublished', 'Published')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
                          {tt('approvalCenter.definitions.statusDraft', 'Draft')}
                        </span>
                      )}
                    </td>
                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-600`}>
                      {formatTs(def.updated_at)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </StandardCardList>
  );
};

export default ApprovalFlowDefinitionsTab;
