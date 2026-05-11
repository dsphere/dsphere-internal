/**
 * BPM Properties Panel
 * 
 * Properties editor for the flow, selected node, or selected edge.
 */

import React, { useMemo } from 'react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { BpmGraphJson, BpmNode, BpmEdge } from '../../../../services/api/bpm';
import type { SystemRole, SalesMember } from '../../../../types';
import StandardCombox from '../../../uicontrols/StandardCombox';
import MemberMultiSelect, { Member } from '../../../uicontrols/MemberMultiSelect';
import { formatRoleDisplayLabel } from '../../../../utils/formatRoleDisplayLabel';

export interface ApprovalFlowModule {
  moduleKey: string;
  flowKey: string;
  workflowType: string;
}

interface BpmPropertiesPanelProps {
  isNew: boolean;
  name: string;
  setName: (name: string) => void;
  description: string;
  setDescription: (description: string) => void;
  flowKey: string;
  setFlowKey?: (flowKey: string) => void;
  selectedNode: BpmNode | null;
  selectedEdge: BpmEdge | null;
  graphJson: BpmGraphJson;
  onGraphChange: (graph: BpmGraphJson) => void;
  roles?: SystemRole[];
  members?: SalesMember[];
  modules?: ApprovalFlowModule[];
  usedFlowKeys?: string[];
}

const BpmPropertiesPanel: React.FC<BpmPropertiesPanelProps> = ({
  isNew,
  name,
  setName,
  description,
  setDescription,
  flowKey,
  setFlowKey,
  selectedNode,
  selectedEdge,
  graphJson,
  onGraphChange,
  roles = [],
  members = [],
  modules = [],
  usedFlowKeys = []
}) => {
  const { t } = useLanguage();
  
  // Module options for StandardCombox
  const moduleOptions = useMemo(() => {
    const getModuleLabel = (mod: ApprovalFlowModule) => {
      const labelKey = `approvalCenter.definitions.module.${mod.moduleKey}`;
      const label = t(labelKey);
      if (label && label !== labelKey) return label;
      const domainKey = `approvalCenter.definitions.domain.${mod.flowKey}`;
      const domainLabel = t(domainKey);
      if (domainLabel && domainLabel !== domainKey) return domainLabel;
      return mod.flowKey;
    };
    const usedSet = new Set(usedFlowKeys);
    const alreadyInUseLabel = t('bpmDesigner.properties.alreadyInUse') || '(already in use)';
    return modules.map(mod => {
      const isUsed = usedSet.has(mod.flowKey);
      const baseLabel = getModuleLabel(mod);
      return {
        value: mod.flowKey,
        label: isUsed ? `${baseLabel} ${alreadyInUseLabel}` : baseLabel,
        disabled: isUsed
      };
    });
  }, [modules, t, usedFlowKeys]);
  
  // Role options for StandardCombox
  const roleOptions = useMemo(() => 
    roles.map(r => ({
      value: r.name,
      label: formatRoleDisplayLabel(r)
    })),
    [roles]
  );
  
  // Member rows for MemberMultiSelect
  const memberRows: Member[] = useMemo(() => 
    members.map(m => ({
      id: m.id,
      name: m.name || `#${m.id}`,
      avatarUrl: m.avatarUrl,
      email: m.email,
      title: m.title,
      teamName: m.teamName
    })),
    [members]
  );
  
  const updateNodeConfig = (key: string, value: unknown) => {
    if (!selectedNode) return;
    onGraphChange({
      ...graphJson,
      nodes: graphJson.nodes.map(n =>
        n.id === selectedNode.id
          ? { ...n, config: { ...n.config, [key]: value } }
          : n
      )
    });
  };

  const updateNodeLabel = (label: string) => {
    if (!selectedNode) return;
    onGraphChange({
      ...graphJson,
      nodes: graphJson.nodes.map(n =>
        n.id === selectedNode.id ? { ...n, label } : n
      )
    });
  };

  const updateEdgeLabel = (label: string) => {
    if (!selectedEdge) return;
    onGraphChange({
      ...graphJson,
      edges: graphJson.edges.map(e =>
        e.id === selectedEdge.id ? { ...e, label } : e
      )
    });
  };

  const updateEdgeType = (type: 'sequence' | 'conditional' | 'default') => {
    if (!selectedEdge) return;
    onGraphChange({
      ...graphJson,
      edges: graphJson.edges.map(e =>
        e.id === selectedEdge.id ? { ...e, type } : e
      )
    });
  };

  // Node-specific config UI
  if (selectedNode) {
    return (
      <div className="space-y-4">
        <div className="text-sm font-semibold text-gray-700 pb-2 border-b border-gray-200">
          {t('bpmDesigner.properties.nodeTitle') || 'Node Properties'}
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              {t('bpmDesigner.properties.nodeId') || 'Node ID'}
            </label>
            <input
              type="text"
              value={selectedNode.id}
              disabled
              className="w-full px-3 py-1.5 text-sm border border-gray-200 rounded bg-gray-50 text-gray-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              {t('bpmDesigner.properties.nodeType') || 'Type'}
            </label>
            <input
              type="text"
              value={selectedNode.type}
              disabled
              className="w-full px-3 py-1.5 text-sm border border-gray-200 rounded bg-gray-50 text-gray-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              {t('bpmDesigner.properties.nodeLabel') || 'Label'}
            </label>
            <input
              type="text"
              value={selectedNode.label || ''}
              onChange={(e) => updateNodeLabel(e.target.value)}
              className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
            />
          </div>

          {/* User Task Config */}
          {selectedNode.type === 'user_task' && (
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">
                {t('bpmDesigner.properties.assigneeUserId') || 'Assignee Users'}
              </label>
              <MemberMultiSelect
                members={memberRows}
                selectedIds={
                  selectedNode.config?.assigneeUserIds 
                    ? (selectedNode.config.assigneeUserIds as (number | string)[])
                    : selectedNode.config?.assigneeUserId 
                      ? [selectedNode.config.assigneeUserId as number]
                      : []
                }
                onChange={(ids) => updateNodeConfig('assigneeUserIds', ids.length > 0 ? ids : null)}
                placeholder={t('bpmDesigner.properties.selectAssignees') || 'Select assignees...'}
                triggerClassName="min-h-[38px] px-3 py-1.5 text-sm"
              />
            </div>
          )}

          {/* Role Task Config */}
          {selectedNode.type === 'role_task' && (
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">
                {t('bpmDesigner.properties.assigneeRole') || 'Assignee Role'}
              </label>
              <StandardCombox
                options={roleOptions}
                value={String(selectedNode.config?.assigneeRole || '')}
                onChange={(value) => updateNodeConfig('assigneeRole', value || null)}
                placeholder={t('bpmDesigner.properties.selectRole') || 'Select a role...'}
                className="text-sm"
              />
            </div>
          )}

          {/* Supervisor Task Config */}
          {selectedNode.type === 'supervisor_task' && (
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">
                {t('bpmDesigner.properties.maxDepth') || 'Max Chain Depth'}
              </label>
              <input
                type="number"
                min="1"
                max="20"
                value={String(selectedNode.config?.maxDepth || 1)}
                onChange={(e) => updateNodeConfig('maxDepth', parseInt(e.target.value) || 1)}
                className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
            </div>
          )}

          {/* Gateway Config */}
          {['parallel_gateway', 'inclusive_gateway'].includes(selectedNode.type) && (
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">
                {t('bpmDesigner.properties.joinBehavior') || 'Join Behavior'}
              </label>
              <select
                value={String(selectedNode.config?.joinBehavior || 'wait_all')}
                onChange={(e) => updateNodeConfig('joinBehavior', e.target.value)}
                className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              >
                <option value="wait_all">{t('bpmDesigner.properties.waitAll') || 'Wait for All'}</option>
                <option value="wait_one">{t('bpmDesigner.properties.waitOne') || 'Wait for One'}</option>
                <option value="wait_n">{t('bpmDesigner.properties.waitN') || 'Wait for N'}</option>
              </select>
            </div>
          )}

          {/* Timer Event Config */}
          {selectedNode.type === 'timer_event' && (
            <>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  {t('bpmDesigner.properties.timerType') || 'Timer Type'}
                </label>
                <select
                  value={String(selectedNode.config?.timerType || 'duration')}
                  onChange={(e) => updateNodeConfig('timerType', e.target.value)}
                  className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                >
                  <option value="duration">{t('bpmDesigner.properties.duration') || 'Duration'}</option>
                  <option value="date">{t('bpmDesigner.properties.date') || 'Date'}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  {t('bpmDesigner.properties.durationMs') || 'Duration (ms)'}
                </label>
                <input
                  type="number"
                  value={String(selectedNode.config?.duration || 86400000)}
                  onChange={(e) => updateNodeConfig('duration', parseInt(e.target.value) || 86400000)}
                  className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>
            </>
          )}

          {/* End Node Config */}
          {selectedNode.type === 'end' && (
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">
                {t('bpmDesigner.properties.resultStatus') || 'Result Status'}
              </label>
              <select
                value={String(selectedNode.config?.resultStatus || 'APPROVED')}
                onChange={(e) => updateNodeConfig('resultStatus', e.target.value)}
                className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              >
                <option value="APPROVED">{t('bpmDesigner.properties.approved') || 'Approved'}</option>
                <option value="REJECTED">{t('bpmDesigner.properties.rejected') || 'Rejected'}</option>
                <option value="CANCELLED">{t('bpmDesigner.properties.cancelled') || 'Cancelled'}</option>
              </select>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Edge properties
  if (selectedEdge) {
    return (
      <div className="space-y-4">
        <div className="text-sm font-semibold text-gray-700 pb-2 border-b border-gray-200">
          {t('bpmDesigner.properties.edgeTitle') || 'Edge Properties'}
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              {t('bpmDesigner.properties.edgeId') || 'Edge ID'}
            </label>
            <input
              type="text"
              value={selectedEdge.id}
              disabled
              className="w-full px-3 py-1.5 text-sm border border-gray-200 rounded bg-gray-50 text-gray-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              {t('bpmDesigner.properties.edgeType') || 'Type'}
            </label>
            <select
              value={selectedEdge.type}
              onChange={(e) => updateEdgeType(e.target.value as 'sequence' | 'conditional' | 'default')}
              className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
            >
              <option value="sequence">{t('bpmDesigner.properties.sequence') || 'Sequence'}</option>
              <option value="conditional">{t('bpmDesigner.properties.conditional') || 'Conditional'}</option>
              <option value="default">{t('bpmDesigner.properties.default') || 'Default'}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              {t('bpmDesigner.properties.edgeLabel') || 'Label'}
            </label>
            <input
              type="text"
              value={selectedEdge.label || ''}
              onChange={(e) => updateEdgeLabel(e.target.value)}
              className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
            />
          </div>
        </div>
      </div>
    );
  }

  // Flow-level properties
  return (
    <div className="space-y-4">
      <div className="text-sm font-semibold text-gray-700 pb-2 border-b border-gray-200">
        {t('bpmDesigner.properties.flowTitle') || 'Flow Properties'}
      </div>

      <div className="space-y-3">
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">
            {t('bpmDesigner.properties.module') || 'Module'}
            {isNew && <span className="text-red-500 ml-0.5">*</span>}
          </label>
          {moduleOptions.length > 0 ? (
            <StandardCombox
              options={moduleOptions}
              value={flowKey}
              onChange={(value) => setFlowKey?.(value as string)}
              placeholder={t('bpmDesigner.properties.selectModule') || 'Select module...'}
              disabled={!setFlowKey}
              className="text-sm"
            />
          ) : (
            <input
              type="text"
              value={flowKey}
              onChange={(e) => setFlowKey?.(e.target.value)}
              disabled={!setFlowKey}
              className={`w-full px-3 py-1.5 text-sm border rounded focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 ${
                setFlowKey ? 'border-gray-300' : 'border-gray-200 bg-gray-50 text-gray-500'
              }`}
              placeholder="e.g., leave, expense"
            />
          )}
          <p className="mt-1 text-xs text-gray-400">
            {t('bpmDesigner.properties.moduleHint') || 'The module this flow definition applies to'}
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">
            {t('bpmDesigner.properties.name') || 'Name'}
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
            placeholder={t('bpmDesigner.properties.namePlaceholder') || 'Flow display name'}
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">
            {t('bpmDesigner.properties.description') || 'Description'}
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 resize-none"
            placeholder={t('bpmDesigner.properties.descriptionPlaceholder') || 'Optional description'}
          />
        </div>

        <div className="pt-2 text-xs text-gray-500">
          <p>{t('bpmDesigner.properties.hint') || 'Select a node or edge to edit its properties.'}</p>
        </div>
      </div>
    </div>
  );
};

export default BpmPropertiesPanel;
