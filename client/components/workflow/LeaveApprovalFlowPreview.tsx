import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, GitBranch, Layers } from 'lucide-react';
import { api } from '../../services/api';
import bpmApi, { type BpmDefinition, type BpmGraphJson } from '../../services/api/bpm';
import { useNotification } from '../../contexts/useNotification';
import type { SalesMember, SystemRole } from '../../types';
import ComboBox from '../uicontrols/ComboBox';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StandardDrawer from '../uicontrols/StandardDrawer';
import LeaveApprovalFlowStepEditor, {
  type ApprovalFlowStepDraft,
  defaultStep
} from './LeaveApprovalFlowStepEditor';
import ApprovalStepsWorkflowCanvas, { mapApprovalStepsToCanvasNodes } from './ApprovalStepsWorkflowCanvas';

function mapApproverDirectoryToMembers(
  rows: Array<{ id: number; name: string; email?: string | null; avatarUrl?: string | null }>
): SalesMember[] {
  return rows.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email ?? undefined,
    avatarUrl: u.avatarUrl ?? undefined,
    activeClients: 0,
    totalRevenue: 0
  })) as unknown as SalesMember[];
}

type StepTemplate = {
  kind?: string;
  maxDepth?: number;
  roleKey?: string;
  userId?: number;
  /** Some DB/JSON paths expose snake_case */
  user_id?: number;
};

const buildNodeId = (prefix: string, index: number): string => `${prefix}_${index + 1}`;

function legacyStepsToGraph(flowKey: string, rawSteps: StepTemplate[]): BpmGraphJson {
  const steps = Array.isArray(rawSteps) ? rawSteps : [];
  const nodes: BpmGraphJson['nodes'] = [{ id: 'start', type: 'start', label: 'Start' }];
  const edges: BpmGraphJson['edges'] = [];
  let prevId = 'start';

  steps.forEach((step, idx) => {
    const kind = String(step?.kind || '').trim();
    const nodeId = buildNodeId('step', idx);
    if (kind === 'supervisor_chain') {
      nodes.push({
        id: nodeId,
        type: 'supervisor_task',
        label: `Supervisor ${idx + 1}`,
        config: { maxDepth: Math.min(20, Math.max(1, Number(step.maxDepth) || 10)) }
      });
    } else if (kind === 'fixed_user') {
      const userId = Number(step.userId ?? step.user_id);
      nodes.push({
        id: nodeId,
        type: 'user_task',
        label: `Approver ${idx + 1}`,
        config: { assigneeUserId: Number.isFinite(userId) && userId > 0 ? Math.floor(userId) : null }
      });
    } else {
      nodes.push({
        id: nodeId,
        type: 'role_task',
        label: `Role ${idx + 1}`,
        config: { assigneeRole: String(step.roleKey || '').trim() }
      });
    }
    edges.push({
      id: buildNodeId('edge', idx),
      sourceNodeId: prevId,
      targetNodeId: nodeId,
      type: 'sequence'
    });
    prevId = nodeId;
  });

  nodes.push({ id: 'end', type: 'end', label: 'End' });
  edges.push({
    id: `edge_${steps.length + 1}`,
    sourceNodeId: prevId,
    targetNodeId: 'end',
    type: 'sequence'
  });

  void flowKey;
  return { nodes, edges };
}

function graphToLegacySteps(graph?: BpmGraphJson | null): StepTemplate[] {
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return [];
  const nodeMap = new Map(graph.nodes.map((node) => [node.id, node]));
  const outgoing = new Map<string, Array<{ targetNodeId: string }>>();
  for (const edge of graph.edges) {
    if (!outgoing.has(edge.sourceNodeId)) outgoing.set(edge.sourceNodeId, []);
    outgoing.get(edge.sourceNodeId)?.push({ targetNodeId: edge.targetNodeId });
  }
  const startNode = graph.nodes.find((node) => node.type === 'start');
  if (!startNode) return [];

  const steps: StepTemplate[] = [];
  const visited = new Set<string>();
  let currentId: string | undefined = startNode.id;
  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const node = nodeMap.get(currentId);
    if (!node) break;
    if (node.type === 'user_task') {
      const userId = Number((node.config as { assigneeUserId?: unknown })?.assigneeUserId);
      steps.push({ kind: 'fixed_user', userId: Number.isFinite(userId) ? userId : undefined });
    } else if (node.type === 'role_task') {
      const roleKey = String((node.config as { assigneeRole?: unknown })?.assigneeRole || '').trim();
      steps.push({ kind: 'role', roleKey });
    } else if (node.type === 'supervisor_task') {
      const maxDepth = Number((node.config as { maxDepth?: unknown })?.maxDepth);
      steps.push({ kind: 'supervisor_chain', maxDepth: Number.isFinite(maxDepth) ? maxDepth : 10 });
    }
    if (node.type === 'end') break;
    const next = outgoing.get(currentId) || [];
    currentId = next[0]?.targetNodeId;
  }
  return steps;
}

function stepsToDraft(raw: StepTemplate[]): ApprovalFlowStepDraft[] {
  return raw.map((s) => {
    const kind = String(s?.kind || '').trim();
    if (kind === 'supervisor_chain') {
      return {
        kind: 'supervisor_chain',
        maxDepth: Math.min(20, Math.max(1, Number(s.maxDepth) || 10))
      };
    }
    if (kind === 'fixed_user') {
      const uid = Number(s.userId ?? s.user_id);
      return {
        kind: 'fixed_user',
        userId: Number.isFinite(uid) && uid > 0 ? Math.floor(uid) : 0
      };
    }
    return { kind: 'role', roleKey: String(s.roleKey || '').trim() };
  });
}

function draftToPayload(draft: ApprovalFlowStepDraft[]): StepTemplate[] {
  return draft.map((s) => {
    if (s.kind === 'supervisor_chain') {
      return { kind: 'supervisor_chain', maxDepth: s.maxDepth ?? 10 };
    }
    if (s.kind === 'fixed_user') {
      const uid = Math.floor(Number(s.userId));
      return {
        kind: 'fixed_user',
        userId: Number.isFinite(uid) && uid > 0 ? uid : 0
      };
    }
    return { kind: 'role', roleKey: String(s.roleKey || '').trim() };
  });
}

export interface LeaveApprovalFlowPreviewProps {
  /** e.g. "leave" — matches BPM definition flowKey */
  flowKey?: string;
  tt: (key: string, fallback: string) => string;
  /** When true, privileged HR admins can edit and save flow steps. */
  canEdit?: boolean;
  /** When true, automatically open edit drawer after load (use for brand-new flow keys). */
  autoEdit?: boolean;
  /** Called after saving successfully (e.g. parent removes `new=1`). */
  onAfterPublish?: () => void;
  /** Flow module options shown in edit drawer module selector. */
  moduleFlowOptions?: Array<{ value: string; label: string }>;
  moduleSelectionLabel?: string;
  modulesLoading?: boolean;
  onSelectFlowKey?: (nextFlowKey: string) => void;
  /** Expose drawer controls so page header can trigger edit. */
  onEditControlsChange?: (controls: {
    editing: boolean;
    saving: boolean;
    startEdit: () => void;
    cancelEdit: () => void;
    saveEdit: () => void;
  }) => void;
}

const LeaveApprovalFlowPreview: React.FC<LeaveApprovalFlowPreviewProps> = ({
  flowKey = 'leave',
  tt,
  canEdit = false,
  autoEdit = false,
  onAfterPublish,
  moduleFlowOptions = [],
  moduleSelectionLabel = '',
  modulesLoading = false,
  onSelectFlowKey,
  onEditControlsChange
}) => {
  const { showNotification, showApiError } = useNotification();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [steps, setSteps] = useState<StepTemplate[]>([]);
  const [editing, setEditing] = useState<boolean>(false);
  const autoEditFiredRef = useRef(false);
  const [draftSteps, setDraftSteps] = useState<ApprovalFlowStepDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [roles, setRoles] = useState<SystemRole[]>([]);
  const [members, setMembers] = useState<SalesMember[]>([]);

  const loadFlow = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await bpmApi.getActiveVersion(flowKey);
      const data = res?.data;
      setSteps(graphToLegacySteps(data?.graph_json));
    } catch (err) {
      const status = (err as any)?.status;
      if (status === 404) {
        setSteps([]);
      } else {
        setError(err instanceof Error ? err.message : tt('hr.leave.flow.error', 'Failed to load approval flow'));
      }
    } finally {
      setLoading(false);
    }
  }, [flowKey, tt]);

  useEffect(() => {
    void loadFlow();
  }, [loadFlow]);

  useEffect(() => {
    autoEditFiredRef.current = false;
    setEditing(false);
    setDraftSteps([]);
  }, [flowKey]);

  useEffect(() => {
    if (!autoEdit || !canEdit || loading || error || autoEditFiredRef.current) return;
    autoEditFiredRef.current = true;
    const base = steps.length ? stepsToDraft(steps) : [defaultStep('supervisor_chain')];
    setDraftSteps(base);
    setEditing(true);
  }, [autoEdit, canEdit, loading, error, steps]);

  useEffect(() => {
    if (!canEdit || !editing) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await api.getRoles();
        if (!cancelled) setRoles(Array.isArray(r) ? r : []);
      } catch {
        if (!cancelled) setRoles([]);
      }

      let nextMembers: SalesMember[] = [];
      try {
        const dir = await api.leave.getApprovalFlowApproverDirectory();
        if (cancelled) return;
        nextMembers = mapApproverDirectoryToMembers(Array.isArray(dir) ? dir : []);
      } catch {
        nextMembers = [];
      }
      if (nextMembers.length === 0) {
        try {
          const m = await api.getMembers();
          if (cancelled) return;
          nextMembers = Array.isArray(m) ? m : [];
        } catch {
          nextMembers = [];
        }
      }
      if (!cancelled) setMembers(nextMembers);
    })();
    return () => {
      cancelled = true;
    };
  }, [canEdit, editing]);

  const canvasNodes = useMemo(
    () => mapApprovalStepsToCanvasNodes(steps, tt, members),
    [steps, tt, members]
  );

  const startEdit = useCallback(() => {
    const base = steps.length ? stepsToDraft(steps) : [defaultStep('supervisor_chain')];
    setDraftSteps(base);
    setEditing(true);
  }, [steps]);

  const cancelEdit = useCallback(() => {
    setEditing(false);
    setDraftSteps([]);
  }, []);

  const saveEdit = useCallback(async () => {
    if (draftSteps.length === 0) {
      showNotification(tt('hr.leave.flow.validation.needStep', 'Add at least one step.'), 'warning');
      return;
    }
    for (let i = 0; i < draftSteps.length; i += 1) {
      const s = draftSteps[i];
      if (s.kind === 'role' && !String(s.roleKey || '').trim()) {
        showNotification(
          tt('hr.leave.flow.validation.roleKey', 'Each role step needs a role (step {n}).').replace(
            '{n}',
            String(i + 1)
          ),
          'warning'
        );
        return;
      }
      if (s.kind === 'fixed_user' && (!s.userId || s.userId < 1)) {
        showNotification(
          tt('hr.leave.flow.validation.user', 'Each fixed user step needs an approver (step {n}).').replace(
            '{n}',
            String(i + 1)
          ),
          'warning'
        );
        return;
      }
    }

    setSaving(true);
    try {
      const graph = legacyStepsToGraph(flowKey, draftToPayload(draftSteps));
      let definition: BpmDefinition | null = null;
      try {
        const existing = await bpmApi.getDefinitionByFlowKey(flowKey);
        definition = existing?.data || null;
      } catch (e) {
        const status = (e as any)?.status;
        if (status !== 404) throw e;
      }
      if (!definition?.id) {
        const created = await bpmApi.createDefinition({
          flowKey,
          name: `${flowKey} Approval Flow`,
          graphJson: graph
        });
        definition = created?.data || null;
      }
      if (!definition?.id) {
        throw new Error('Failed to create flow definition');
      }
      const version = await bpmApi.createVersion(definition.id, { graphJson: graph });
      await bpmApi.publishVersion(version.data.id);
      showNotification(tt('hr.leave.flow.saved', 'Approval flow saved.'), 'success');
      setEditing(false);
      setDraftSteps([]);
      await loadFlow();
      onAfterPublish?.();
    } catch (err) {
      const nested = (err as { data?: { error?: { message?: string } } })?.data?.error?.message;
      showApiError(err, nested || tt('hr.leave.flow.saveFailed', 'Failed to save approval flow'));
    } finally {
      setSaving(false);
    }
  }, [draftSteps, flowKey, loadFlow, onAfterPublish, showApiError, showNotification, tt]);

  const deleteFlow = useCallback(() => {
    if (!canEdit || saving) return;
    setDeleteConfirmOpen(true);
  }, [canEdit, saving]);

  const confirmDeleteFlow = useCallback(async () => {
    if (!canEdit || saving) return;
    setSaving(true);
    try {
      const existing = await bpmApi.getDefinitionByFlowKey(flowKey).catch((err: unknown) => {
        const status = (err as { status?: number })?.status;
        if (status === 404) return null;
        throw err;
      });
      const definitionId = (existing as { data?: BpmDefinition } | null)?.data?.id;
      if (definitionId) {
        await bpmApi.deleteDefinition(definitionId);
      }
      showNotification(tt('approvalCenter.definitions.deleted', 'Flow definition deleted.'), 'success');
      setEditing(false);
      setDraftSteps([]);
      setDeleteConfirmOpen(false);
      await loadFlow();
      onAfterPublish?.();
    } catch (err) {
      const nested = (err as { data?: { error?: { message?: string } } })?.data?.error?.message;
      showApiError(err, nested || tt('approvalCenter.definitions.deleteFailed', 'Failed to delete flow definition'));
    } finally {
      setSaving(false);
    }
  }, [canEdit, flowKey, loadFlow, onAfterPublish, saving, showApiError, showNotification, tt]);

  const startEditRef = useRef(startEdit);
  const cancelEditRef = useRef(cancelEdit);
  const saveEditRef = useRef(saveEdit);

  useEffect(() => {
    startEditRef.current = startEdit;
  }, [startEdit]);

  useEffect(() => {
    cancelEditRef.current = cancelEdit;
  }, [cancelEdit]);

  useEffect(() => {
    saveEditRef.current = saveEdit;
  }, [saveEdit]);

  const startEditStable = useCallback(() => {
    startEditRef.current();
  }, []);

  const cancelEditStable = useCallback(() => {
    cancelEditRef.current();
  }, []);

  const saveEditStable = useCallback(() => {
    void saveEditRef.current();
  }, []);

  useEffect(() => {
    if (!onEditControlsChange) return;
    onEditControlsChange({
      editing,
      saving,
      startEdit: startEditStable,
      cancelEdit: cancelEditStable,
      saveEdit: saveEditStable
    });
  }, [cancelEditStable, editing, onEditControlsChange, saveEditStable, saving, startEditStable]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-gray-500 gap-2">
        <Loader2 className="animate-spin" size={18} />
        <span>{tt('hr.leave.flow.loading', 'Loading flow…')}</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-5 my-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
    );
  }

  const showReadonlyGraph = canvasNodes.length > 0;

  return (
    <>
      <div className="px-5 py-4">
        {showReadonlyGraph ? (
          <ApprovalStepsWorkflowCanvas
            nodes={canvasNodes}
            tt={tt}
            orientation="horizontal"
            frameClassName="h-[56vh] max-h-[520px] min-h-[320px]"
          />
        ) : (
          <div className="w-full rounded-lg border border-dashed border-gray-200 bg-gray-50/90 flex items-center justify-center text-sm text-gray-500 px-3 py-12 text-center">
            {tt('hr.leave.flow.empty', 'No steps defined.')}
          </div>
        )}
      </div>

      {canEdit ? (
        <StandardDrawer
          isOpen={editing}
          onClose={cancelEditStable}
          title={tt('approvalCenter.definitions.editDrawerTitle', 'Edit Approval Flow')}
          subtitle={moduleSelectionLabel || flowKey}
          headerIcon={<GitBranch className="text-indigo-600" size={18} />}
          widthClass="MiddleDrawerWidth"
          footerLeftActions={[
            {
              id: 'cancel-edit-flow',
              label: tt('hr.leave.flow.cancel', 'Cancel'),
              onClick: cancelEditStable,
              disabled: saving,
              variant: 'secondary'
            }
          ]}
          footerDeleteAction={{
            id: 'delete-flow-definition',
            label: tt('common.delete', 'Delete'),
            onClick: deleteFlow,
            disabled: saving
          }}
          footerRightActions={[
            {
              id: 'save-edit-flow',
              label: saving ? tt('hr.leave.flow.saving', 'Saving…') : tt('hr.leave.flow.save', 'Save'),
              onClick: saveEditStable,
              disabled: saving,
              variant: 'primary'
            }
          ]}
        >
          <div className="space-y-4">
            {/* Module Selection Card */}
            <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
              <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-100 bg-gray-50/60">
                <Layers size={16} className="text-gray-400 flex-shrink-0" />
                <span className="text-sm font-medium text-gray-700">
                  {tt('approvalCenter.definitions.moduleField', 'Module')}
                </span>
              </div>
              <div className="p-4">
                <ComboBox
                  value={moduleSelectionLabel}
                  selectedOptionValue={flowKey}
                  onChange={(nextFlowKey) => {
                    if (!nextFlowKey || nextFlowKey === flowKey || !onSelectFlowKey) return;
                    onSelectFlowKey(nextFlowKey);
                  }}
                  options={moduleFlowOptions}
                  allowCustom={false}
                  placeholder={tt('approvalCenter.definitions.modulePlaceholder', 'Select module')}
                  disabled={modulesLoading || saving || !onSelectFlowKey}
                  portalList
                />
              </div>
            </div>

            {/* Steps Editor */}
            <div className="min-w-0 min-h-[min(320px,60vh)] flex flex-col">
              <LeaveApprovalFlowStepEditor
                draftSteps={draftSteps}
                onChange={setDraftSteps}
                saving={saving}
                tt={tt}
                roles={roles}
                members={members}
                showTopActions={false}
              />
            </div>
          </div>
        </StandardDrawer>
      ) : null}
      <ConfirmDialog
        isOpen={deleteConfirmOpen}
        title={tt('approvalCenter.definitions.deleteTitle', 'Delete Flow Definition')}
        message={tt('approvalCenter.definitions.deleteConfirm', 'Delete this flow definition? This action cannot be undone.')}
        variant="danger"
        confirmText={tt('common.delete', 'Delete')}
        cancelText={tt('common.cancel', 'Cancel')}
        isLoading={saving}
        onCancel={() => setDeleteConfirmOpen(false)}
        onConfirm={() => {
          void confirmDeleteFlow();
        }}
      />
    </>
  );
};

export default LeaveApprovalFlowPreview;
