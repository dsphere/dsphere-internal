import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Sparkles } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { StandardDrawer, PlainTextInput, UiSelect, ConfirmDialog } from '../../uicontrols';
import LLMCombox from '../../uicontrols/LLMCombox';
import type { LLMComboxOption } from '../../uicontrols/LLMCombox';
import CLIRuntimeSelect from '../../uicontrols/CLIRuntimeSelect';
import CodeAgentSelect from '../../uicontrols/CodeAgentSelect';
import ProductLineMultiSelect from '../../uicontrols/ProductLineMultiSelect';
import { useAuth } from '../../../contexts/useAuth';
import { useNotification } from '../../../contexts/useNotification';
import { useLanguage } from '../../../contexts/useLanguage';
import { api } from '../../../services/api';
import { useSelectableModels } from '../../../hooks/useSelectableModels';
import type { ProductLine } from '../../../types';
import type {
  CreateOrchestratorTaskResponse,
  OrchestratorInteractionMode,
  OrchestratorTask,
  OrchestratorTaskType,
} from '../types';
import {
  mapRunnersToCliOptions,
  mapVibeAgentsToCodeOptions,
  selectableModelsToLlmOptions,
} from './orchestratorFormUtils';
import { filterRunnerAgentsForCliRuntimeSelect } from '../../../utils/runnerAgentsForCliRuntimeSelect';
import { interpolateLocale } from '../../../utils/interpolateLocale';

interface NewTaskDialogProps {
  open: boolean;
  onClose: () => void;
  taskToEdit?: OrchestratorTask | null;
  onCreated?: (task: CreateOrchestratorTaskResponse) => void;
  onUpdated?: (taskId: string) => void;
}

interface FormState {
  title: string;
  taskType: OrchestratorTaskType;
  goal: string;
  cliRuntimeId: string;
  vibeCodeAgentId: string;
  productLineId: string;
  modelId: string;
  interactionMode: OrchestratorInteractionMode;
}

const EMPTY_FORM: FormState = {
  title: '',
  taskType: 'prd.refine',
  goal: '',
  cliRuntimeId: '',
  vibeCodeAgentId: '',
  productLineId: '',
  modelId: '',
  interactionMode: 'web',
};

const cardSection = 'rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-4';
const sectionLabel = 'text-xs font-semibold uppercase tracking-wide text-gray-500';

function buildFormFromOrchestratorTask(taskToEdit: OrchestratorTask | null | undefined): FormState {
  if (!taskToEdit) {
    return { ...EMPTY_FORM };
  }
  const spec = (taskToEdit.spec_json || {}) as Record<string, unknown>;
  const goal = typeof spec.goal === 'string' ? spec.goal : '';
  const modelId = typeof spec.model_id === 'string' ? spec.model_id : '';
  const productLineId = typeof spec.product_line_id === 'string'
    ? spec.product_line_id
    : typeof spec.product_line_id === 'number'
      ? String(spec.product_line_id)
      : '';
  const vibeCodeAgentId = typeof spec.vibe_code_agent_id === 'string' ? spec.vibe_code_agent_id : '';
  const cliRuntimeId = String(taskToEdit.cli_runtime_id || '').trim();
  return {
    title: String(taskToEdit.title || ''),
    taskType: (taskToEdit.task_type || 'prd.refine') as OrchestratorTaskType,
    goal,
    cliRuntimeId,
    vibeCodeAgentId,
    productLineId,
    modelId,
    interactionMode: (taskToEdit.interaction_mode || 'web') as OrchestratorInteractionMode,
  };
}

function formStatesEqual(a: FormState, b: FormState): boolean {
  return (
    a.title === b.title
    && a.taskType === b.taskType
    && a.goal === b.goal
    && a.cliRuntimeId === b.cliRuntimeId
    && a.vibeCodeAgentId === b.vibeCodeAgentId
    && a.productLineId === b.productLineId
    && a.modelId === b.modelId
    && a.interactionMode === b.interactionMode
  );
}

const NewTaskDialog: React.FC<NewTaskDialogProps> = ({
  open,
  onClose,
  taskToEdit = null,
  onCreated,
  onUpdated,
}) => {
  const { user } = useAuth();
  const { showNotification } = useNotification();
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [productLines, setProductLines] = useState<ProductLine[]>([]);
  const [runnerAgents, setRunnerAgents] = useState<any[]>([]);
  const [codeAgents, setCodeAgents] = useState<any[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(false);
  /** Snapshot when the drawer opens; unsaved = form differs from this (not "any field non-empty"). */
  const baselineFormRef = useRef<FormState | null>(null);

  const { data: selectable, isLoading: modelsLoading } = useSelectableModels('claude_code');

  const codeAgentOptions = useMemo(() => mapVibeAgentsToCodeOptions(codeAgents), [codeAgents]);
  const selectedAgent = useMemo(
    () => codeAgentOptions.find((a) => a.id === form.vibeCodeAgentId) || null,
    [codeAgentOptions, form.vibeCodeAgentId],
  );
  const selectedAgentType = String(selectedAgent?.agentType || '').trim().toLowerCase();
  const isClaudeAgent = selectedAgentType === 'claude_code';
  const cursorLocksTerminal = selectedAgentType === 'cursor';

  const llmOptions: LLMComboxOption[] = useMemo(
    () => selectableModelsToLlmOptions(selectable?.items || []),
    [selectable?.items],
  );

  const selectedModelMeta = useMemo(() => {
    if (!isClaudeAgent || !form.modelId || !selectable?.items) return null;
    return selectable.items.find((i) => i.id === form.modelId) || null;
  }, [isClaudeAgent, form.modelId, selectable?.items]);

  const modelIncompatible = Boolean(
    isClaudeAgent && form.modelId && selectable && selectedModelMeta && !selectedModelMeta.compatible
  );
  const modelIncompatibleReason = modelIncompatible
    ? (selectedModelMeta?.incompatible_reason
        || t('dsphere.orchestrator.newTask.modelNotInList'))
    : '';

  const taskTypeOptions: Array<{ value: OrchestratorTaskType; label: string }> = useMemo(
    () => [
      { value: 'prd.refine', label: t('dsphere.orchestrator.newTask.taskTypePrdRefine') },
      { value: 'arch.design', label: t('dsphere.orchestrator.newTask.taskTypeArchDesign') },
    ],
    [t],
  );

  const loadOptions = useCallback(async () => {
    if (!open) return;
    setOptionsLoading(true);
    try {
      const [plList, runnerList, agentList] = await Promise.all([
        api.getProductLines().catch(() => []),
        user?.id ? api.listRunnerAgents(String(user.id)).catch(() => []) : Promise.resolve([]),
        api.listVibeCodeAgents().catch(() => []),
      ]);
      setProductLines(Array.isArray(plList) ? plList : []);
      setRunnerAgents(Array.isArray(runnerList) ? runnerList : []);
      const rawAgents = Array.isArray(agentList) ? agentList : [];
      setCodeAgents(rawAgents);
    } catch {
      showNotification(t('dsphere.orchestrator.newTask.loadOptionsFailed'), 'error');
    } finally {
      setOptionsLoading(false);
    }
  }, [open, showNotification, t, user?.id]);

  useEffect(() => {
    void loadOptions();
  }, [loadOptions]);

  const runtimeOptions = useMemo(
    () => mapRunnersToCliOptions(
      filterRunnerAgentsForCliRuntimeSelect(runnerAgents),
      String(user?.name || '').trim() || t('dsphere.orchestrator.common.unknownUser'),
      user?.avatarUrl,
    ),
    [runnerAgents, user?.name, user?.avatarUrl, t],
  );

  const reset = () => setForm(EMPTY_FORM);
  const baseline = baselineFormRef.current;
  const isDirty = Boolean(open && baseline && !formStatesEqual(form, baseline));

  const [unavailableExpanded, setUnavailableExpanded] = useState(false);
  const unavailableModels = useMemo(
    () => (isClaudeAgent && selectable ? selectable.items.filter((i) => !i.compatible) : []),
    [isClaudeAgent, selectable],
  );
  const isEditMode = Boolean(taskToEdit?.id);

  useLayoutEffect(() => {
    if (!open) {
      baselineFormRef.current = null;
      return;
    }
    const seed = buildFormFromOrchestratorTask(taskToEdit ?? null);
    baselineFormRef.current = seed;
    setForm(seed);
  }, [open, taskToEdit?.id]);

  const handleCloseRequest = () => {
    if (submitting) return;
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    reset();
    onClose();
  };

  const handleConfirmDiscard = () => {
    setConfirmDiscardOpen(false);
    reset();
    onClose();
  };

  const validate = (): string | null => {
    const title = form.title.trim();
    if (!title) return t('dsphere.orchestrator.newTask.validationTitleRequired');
    if (title.length > 200) return t('dsphere.orchestrator.newTask.validationTitleMax');
    if (!form.taskType) return t('dsphere.orchestrator.newTask.validationTaskTypeRequired');
    if (!form.goal.trim()) return t('dsphere.orchestrator.newTask.validationGoalRequired');
    if (!form.cliRuntimeId.trim()) {
      return t('dsphere.orchestrator.newTask.cliRuntimeRequired');
    }
    if (!form.vibeCodeAgentId.trim()) {
      return t('dsphere.orchestrator.newTask.codeAgentRequired');
    }
    if (cursorLocksTerminal && form.interactionMode === 'terminal') {
      return t('dsphere.orchestrator.newTask.validationCursorWebOnly');
    }
    if (isClaudeAgent && !form.modelId) {
      return t('dsphere.orchestrator.newTask.modelRequired');
    }
    if (isClaudeAgent && modelIncompatible) {
      return t('dsphere.orchestrator.newTask.modelIncompatible');
    }
    return null;
  };

  const handleSubmit = async () => {
    const error = validate();
    if (error) {
      showNotification(error, 'warning');
      return;
    }
    if (!user) {
      showNotification(t('dsphere.orchestrator.newTask.notSignedIn'), 'error');
      return;
    }
    setSubmitting(true);
    try {
      const selectedPl = productLines.find((p) => String(p.id) === String(form.productLineId));
      const specJson: Record<string, unknown> = {
        goal: form.goal.trim(),
      };
      if (isClaudeAgent) {
        specJson.model_id = form.modelId;
      }
      if (form.productLineId.trim() && selectedPl) {
        specJson.product_line_id = String(selectedPl.id);
        specJson.product_line = String(selectedPl.name || '').trim() || undefined;
      }

      const response = await api.dsphereOrchestrator.createTask({
        user_id: user.id,
        task_type: form.taskType,
        title: form.title.trim(),
        spec_json: specJson,
        interaction_mode: form.interactionMode,
        cli_runtime_id: form.cliRuntimeId.trim(),
        vibe_code_agent_id: form.vibeCodeAgentId.trim(),
      });

      showNotification(t('dsphere.orchestrator.newTask.taskCreated'), 'success');
      queryClient.invalidateQueries({ queryKey: ['agenticorchestrator', 'tasks'] });
      onCreated?.(response);
      reset();
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      showNotification(
        interpolateLocale(t('dsphere.orchestrator.newTask.createFailed'), { message }),
        'error',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async () => {
    const error = validate();
    if (error) {
      showNotification(error, 'warning');
      return;
    }
    if (!taskToEdit?.id) {
      showNotification(t('dsphere.orchestrator.newTask.taskIdMissing'), 'error');
      return;
    }
    setSubmitting(true);
    try {
      const selectedPl = productLines.find((p) => String(p.id) === String(form.productLineId));
      const specJson: Record<string, unknown> = {
        goal: form.goal.trim(),
      };
      if (isClaudeAgent) {
        specJson.model_id = form.modelId;
      }
      if (form.productLineId.trim() && selectedPl) {
        specJson.product_line_id = String(selectedPl.id);
        specJson.product_line = String(selectedPl.name || '').trim() || undefined;
      }

      await api.dsphereOrchestrator.updateTask(taskToEdit.id, {
        task_type: form.taskType,
        title: form.title.trim(),
        spec_json: specJson,
        interaction_mode: form.interactionMode,
        cli_runtime_id: form.cliRuntimeId.trim(),
        vibe_code_agent_id: form.vibeCodeAgentId.trim(),
      });

      showNotification(t('dsphere.orchestrator.newTask.taskUpdated'), 'success');
      queryClient.invalidateQueries({ queryKey: ['agenticorchestrator', 'tasks'] });
      queryClient.invalidateQueries({ queryKey: ['agenticorchestrator', 'task', taskToEdit.id] });
      onUpdated?.(taskToEdit.id);
      reset();
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      showNotification(
        interpolateLocale(t('dsphere.orchestrator.newTask.updateFailed'), { message }),
        'error',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const submitDisabled =
    submitting
    || !form.title.trim()
    || !form.goal.trim()
    || !form.cliRuntimeId.trim()
    || !form.vibeCodeAgentId.trim()
    || optionsLoading
    || (isClaudeAgent && !form.modelId)
    || (isClaudeAgent && modelsLoading)
    || (isClaudeAgent && modelIncompatible);

  return (
    <>
      <StandardDrawer
        isOpen={open}
        onClose={handleCloseRequest}
        title={isEditMode
          ? t('dsphere.orchestrator.editTask.title')
          : t('dsphere.orchestrator.newTask.title')}
        subtitle={isEditMode
          ? t('dsphere.orchestrator.editTask.subtitle')
          : t('dsphere.orchestrator.newTask.subtitle')}
        headerIcon={<Sparkles size={18} />}
        footerRightActions={[
          {
            id: 'cancel-new-task',
            label: t('dsphere.orchestrator.newTask.cancel'),
            variant: 'secondary',
            onClick: handleCloseRequest,
            disabled: submitting,
          },
          {
            id: 'submit-new-task',
            label: submitting
              ? (isEditMode
                ? t('dsphere.orchestrator.newTask.saving')
                : t('dsphere.orchestrator.newTask.creating'))
              : (isEditMode
                ? t('dsphere.orchestrator.newTask.saveChanges')
                : t('dsphere.orchestrator.newTask.createTask')),
            variant: 'primary',
            onClick: () => { void (isEditMode ? handleUpdate() : handleSubmit()); },
            disabled: submitDisabled,
          },
        ]}
      >
        <div className="space-y-5">
          <div className={cardSection}>
            <p className={sectionLabel}>{t('dsphere.orchestrator.newTask.sectionTask')}</p>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('dsphere.orchestrator.newTask.titleLabel')}
                {' '}
                <span className="text-red-500">*</span>
              </label>
              <PlainTextInput
                type="text"
                value={form.title}
                onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
                placeholder={t('dsphere.orchestrator.newTask.titlePlaceholder')}
                maxLength={200}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('dsphere.orchestrator.newTask.taskType')}
                {' '}
                <span className="text-red-500">*</span>
              </label>
              <UiSelect
                value={form.taskType}
                onChange={(event) => setForm((prev) => ({ ...prev, taskType: event.target.value as OrchestratorTaskType }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
              >
                {taskTypeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </UiSelect>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('dsphere.orchestrator.newTask.goal')}
                {' '}
                <span className="text-red-500">*</span>
              </label>
              <textarea
                value={form.goal}
                onChange={(event) => setForm((prev) => ({ ...prev, goal: event.target.value }))}
                placeholder={t('dsphere.orchestrator.newTask.goalPlaceholder')}
                rows={5}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-none"
              />
            </div>
          </div>

          <div className={cardSection}>
            <p className={sectionLabel}>{t('dsphere.orchestrator.newTask.sectionRunner')}</p>
            <div>
              <CLIRuntimeSelect
                runtimes={runtimeOptions}
                selectedIds={form.cliRuntimeId ? [form.cliRuntimeId] : []}
                onChange={(ids) => setForm((prev) => ({ ...prev, cliRuntimeId: String(ids[0] || '') }))}
                selectionMode="single"
                label={t('technical.sourceProjects.field.cliRuntime')}
                placeholder={t('technical.sourceProjects.field.cliRuntimePlaceholder')}
                disabled={optionsLoading}
              />
              {runtimeOptions.length < 1 ? (
                <p className="mt-2 text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-md px-2.5 py-1.5">
                  {t('technical.sourceProjects.field.cliRuntimeEmptyHint')}
                </p>
              ) : null}
            </div>
            <div>
              <CodeAgentSelect
                agents={codeAgentOptions}
                selectedIds={form.vibeCodeAgentId ? [form.vibeCodeAgentId] : []}
                onChange={(ids) => {
                  const id = String(ids[0] || '');
                  const ag = codeAgentOptions.find((a) => a.id === id);
                  const at = String(ag?.agentType || '').trim().toLowerCase();
                  setForm((prev) => ({
                    ...prev,
                    vibeCodeAgentId: id,
                    interactionMode: at === 'cursor' ? 'web' : prev.interactionMode,
                  }));
                }}
                selectionMode="single"
                label={t('dsphere.orchestrator.newTask.codeAgent')}
                placeholder={t('dsphere.orchestrator.newTask.codeAgentPlaceholder')}
                disabled={optionsLoading}
              />
            </div>
            {!isClaudeAgent && form.vibeCodeAgentId ? (
              <div
                role="note"
                data-testid="cursor-login-hint"
                className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800"
              >
                <AlertTriangle size={14} className="shrink-0 mt-0.5 text-blue-600" />
                <div className="flex-1">
                  <div className="font-medium">{t('dsphere.orchestrator.newTask.cursorHintTitle')}</div>
                  <div className="mt-1 text-blue-700">
                    {t('dsphere.orchestrator.newTask.cursorHintBodyBefore')}
                    {' '}
                    <code className="px-1 py-0.5 rounded bg-blue-100 text-blue-900 font-mono">cursor-agent login</code>
                    {' '}
                    {t('dsphere.orchestrator.newTask.cursorHintBodyAfter')}
                  </div>
                </div>
              </div>
            ) : null}
            <div>
              <p className={`${sectionLabel} mb-2`}>{t('dsphere.orchestrator.newTask.interactionMode')}</p>
              <div className="flex gap-4 items-center">
                <label className="inline-flex items-center gap-1.5 text-sm text-gray-700">
                  <input
                    data-testid="interaction-mode-web"
                    type="radio"
                    name="interaction-mode"
                    value="web"
                    checked={form.interactionMode === 'web'}
                    onChange={() => setForm((prev) => ({ ...prev, interactionMode: 'web' }))}
                  />
                  {t('dsphere.orchestrator.newTask.modeWeb')}
                </label>
                <label
                  className={`inline-flex items-center gap-1.5 text-sm ${cursorLocksTerminal ? 'text-gray-400 cursor-not-allowed' : 'text-gray-700'}`}
                  title={cursorLocksTerminal ? t('dsphere.orchestrator.newTask.cursorWebOnlyV1') : undefined}
                >
                  <input
                    data-testid="interaction-mode-terminal"
                    type="radio"
                    name="interaction-mode"
                    value="terminal"
                    disabled={cursorLocksTerminal}
                    checked={form.interactionMode === 'terminal'}
                    onChange={() => setForm((prev) => ({ ...prev, interactionMode: 'terminal' }))}
                  />
                  {t('dsphere.orchestrator.newTask.modeTerminal')}
                </label>
              </div>
              {cursorLocksTerminal ? (
                <p className="mt-1 text-xs text-gray-500" data-testid="cursor-terminal-hint">
                  {t('dsphere.orchestrator.newTask.cursorWebOnlyV1')}
                </p>
              ) : null}
            </div>
          </div>

          <div className={cardSection}>
            <p className={sectionLabel}>{t('dsphere.orchestrator.newTask.sectionModelScope')}</p>
            {isClaudeAgent ? (
              <div>
                <p className="block text-sm font-medium text-gray-700 mb-1">
                  {t('dsphere.orchestrator.newTask.modelLabel')}
                  {' '}
                  <span className="text-red-500">*</span>
                </p>
                <div data-testid="model-select">
                  <LLMCombox
                  mode="single"
                  value={form.modelId}
                  onChange={(v) => setForm((prev) => ({ ...prev, modelId: Array.isArray(v) ? (v[0] || '') : v }))}
                  options={llmOptions}
                  placeholder={modelsLoading
                    ? t('dsphere.orchestrator.newTask.loadingModels')
                    : t('dsphere.orchestrator.newTask.selectModel')}
                  className="w-full"
                  disabled={modelsLoading}
                  showOptionMeta
                />
                </div>
                {unavailableModels.length > 0 ? (
                  <div
                    data-testid="unavailable-models-hint"
                    className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <AlertTriangle size={14} className="shrink-0 text-amber-600" />
                        <span>
                          {interpolateLocale(t('dsphere.orchestrator.newTask.unavailableModels'), {
                            n: String(unavailableModels.length),
                          })}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <button
                          type="button"
                          onClick={() => setUnavailableExpanded((v) => !v)}
                          className="text-amber-800 underline hover:text-amber-900"
                        >
                          {unavailableExpanded
                            ? t('dsphere.orchestrator.newTask.collapse')
                            : t('dsphere.orchestrator.newTask.expand')}
                        </button>
                        <a
                          href="/settings?tab=AI_MODELS"
                          target="_blank"
                          rel="noreferrer"
                          className="text-amber-800 underline hover:text-amber-900"
                        >
                          {t('dsphere.orchestrator.newTask.openAiModelSettingsAction')}
                        </a>
                      </div>
                    </div>
                    {unavailableExpanded ? (
                      <ul className="mt-2 space-y-1 pl-5 list-disc text-amber-800">
                        {unavailableModels.map((m) => (
                          <li key={m.id}>
                            <span className="font-medium">
                              {m.provider}
                              {' '}
                              /
                              {m.model_name}
                            </span>
                            {m.incompatible_reason ? (
                              <span className="text-amber-700">
                                {' '}
                                —
                                {m.incompatible_reason}
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : null}
                {modelIncompatible ? (
                  <div
                    role="alert"
                    data-testid="model-incompatible-banner"
                    className="mt-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800"
                  >
                    <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                    <div className="flex-1">
                    <div className="font-medium">{t('dsphere.orchestrator.newTask.modelIncompatibleHeading')}</div>
                    <div className="mt-1 text-red-700">{modelIncompatibleReason}</div>
                      <a
                        href="/settings?tab=AI_MODELS"
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center text-red-700 underline hover:text-red-900"
                      >
                        {t('dsphere.orchestrator.newTask.openAiModelSettings')}
                      </a>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
            <div>
              <ProductLineMultiSelect
                productLines={productLines}
                selectedIds={form.productLineId ? [form.productLineId] : []}
                onChange={(ids) => setForm((prev) => ({ ...prev, productLineId: String(ids[0] || '') }))}
                selectionMode="single"
                label={t('dsphere.orchestrator.newTask.productLine')}
                placeholder={t('dsphere.orchestrator.newTask.productLinePlaceholder')}
              />
            </div>
          </div>
        </div>
      </StandardDrawer>
      <ConfirmDialog
        isOpen={confirmDiscardOpen}
        variant="warning"
        title={t('dsphere.orchestrator.newTask.discardTitle')}
        message={t('dsphere.orchestrator.newTask.discardMessage')}
        confirmText={t('dsphere.orchestrator.newTask.discard')}
        cancelText={t('dsphere.orchestrator.newTask.keepEditing')}
        onConfirm={handleConfirmDiscard}
        onCancel={() => setConfirmDiscardOpen(false)}
      />
    </>
  );
};

export default NewTaskDialog;
