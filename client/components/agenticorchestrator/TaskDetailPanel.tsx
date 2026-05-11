import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, MessageSquare, FileText, FolderTree } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import { interpolateLocale } from '../../utils/interpolateLocale';
import { useDsphereWebSocket } from '../../hooks/useDsphereWebSocket';
import { useClaudeRunnerCredentialStatus } from '../../hooks/useClaudeRunnerCredentialStatus';
import {
  CliRuntimeOnlineIndicator,
  CliRuntimeOsIcon,
  cliRuntimeDeviceDisplayName,
  isCliRuntimeStatusOnline,
  normalizeCliRuntimeOsType,
} from '../uicontrols/CLIRuntimeSelect';
import type { CLIRuntimeOption } from '../uicontrols/CLIRuntimeSelect';
import { UiButton } from '../uicontrols';
import UserNameAvatar from '../uicontrols/UserNameAvatar';
import { getVibeAgentLogoUrl } from '../uicontrols/VibeAgentBrand';
import { mapRunnersToCliOptions, mapVibeAgentsToCodeOptions } from './NewTaskDialog/orchestratorFormUtils';
import TaskChatStream from './TaskChatStream';
import TaskChatInput from './TaskChatInput';
import TaskArtifactPreview from './TaskArtifactPreview';
import TaskWorkspaceFiles from './TaskWorkspaceFiles';
import TaskKnowledgeSourcesHint from './TaskKnowledgeSourcesHint';
import type {
  GetOrchestratorTaskDetailResponse,
  OrchestratorRun,
  OrchestratorTaskMessage,
  OrchestratorTaskStatus,
  WsTaskEvent,
} from './types';

/**
 * TaskDetailPanel — right-hand pane of the dsphere orchestrator home page.
 *
 * Data path:
 *   - Reads ['agenticorchestrator','task', taskId] via React Query, backed by
 *     api.dsphereOrchestrator.getTaskDetail (Task 8 SP1 server route).
 *   - useDsphereWebSocket subscribes to the selected task. A custom onEvent
 *     handler invalidates detail/messages queries on status/agent-message
 *     frames AND captures task.preparing.progress for the transient step
 *     line under the status badge (FU-T6-PROGRESS-01 / FU-T5-01).
 *
 * Layout:
 *   - Header (title + status badge + updated_at + optional "Preparing: step")
 *   - Tab bar: Chat | Artifacts.
 *   - Chat tab: TaskChatStream (flex-1) + TaskChatInput pinned to bottom.
 *   - Artifacts tab: TaskArtifactPreview.
 */

interface TaskDetailPanelProps {
  taskId: string | null;
}

const STATUS_STYLE: Record<OrchestratorTaskStatus, string> = {
  pending: 'bg-gray-100 text-gray-700 border-gray-200',
  preparing: 'bg-blue-100 text-blue-700 border-blue-200 animate-pulse',
  agent_running: 'bg-blue-100 text-blue-700 border-blue-200 animate-pulse',
  agent_exited: 'bg-orange-100 text-orange-700 border-orange-200',
  archived: 'bg-green-100 text-green-700 border-green-200',
  cancelled: 'bg-red-100 text-red-700 border-red-200',
  failed: 'bg-red-100 text-red-700 border-red-200',
};

const TERMINAL_STATUSES = new Set<OrchestratorTaskStatus>([
  'archived',
  'cancelled',
  'failed',
]);

// Mirror the server's FOLLOWUP_ALLOWED set (dspherecli.orchestrator.service.js).
// preparing / agent_running are rejected because they race with an in-flight
// run; disabling the chat input in those states keeps the 409 out of the UI.
const FOLLOWUP_ALLOWED_STATUSES = new Set<OrchestratorTaskStatus>([
  'agent_exited',
  'pending',
]);

type TabId = 'chat' | 'files' | 'artifacts';

// The runner throws this exact string when config.claudeApiKey is empty at
// spawn time (claudeStreamExecutor.js). Match conservatively so we do not
// incorrectly claim "credential missing" when a different claudeApiKey-
// shaped error fires — match the "required" clause that is unique to our
// spawn-time guard.
const CLAUDE_API_KEY_REQUIRED_RE = /claudeApiKey\s+is\s+required/i;

const detectClaudeApiKeyFailure = (messages: OrchestratorTaskMessage[] | undefined): boolean => {
  if (!Array.isArray(messages)) return false;
  return messages.some((m) => {
    const text = String(m?.content_json?.text ?? '');
    if (CLAUDE_API_KEY_REQUIRED_RE.test(text)) return true;
    // Some paths surface the error inside content_json.raw — quick string-ify
    // scan covers that without hard-coding every possible shape.
    try {
      const rawString = JSON.stringify(m?.content_json?.raw ?? null);
      if (CLAUDE_API_KEY_REQUIRED_RE.test(rawString)) return true;
    } catch {
      // ignore JSON.stringify failures (e.g. cyclic refs) — fall through
    }
    return false;
  });
};

function formatTimestamp(iso: string | undefined | null): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return String(iso);
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return String(iso);
  }
}

/**
 * Pick the most relevant "active run" for a task so TaskChatInput can attach
 * follow-ups to the correct run once Task 8 wires the endpoint. Prefers a
 * currently-running run, falling back to the most recently-created one.
 */
function pickActiveRunId(runs: OrchestratorRun[] | undefined): string | null {
  if (!runs || runs.length === 0) return null;
  const running = runs.find((r) => r.status === 'running' || r.status === 'queued');
  if (running) return running.id;
  // Fallback: most recent by created_at.
  const sorted = [...runs].sort((a, b) => {
    const ta = Date.parse(a.created_at || '') || 0;
    const tb = Date.parse(b.created_at || '') || 0;
    return tb - ta;
  });
  return sorted[0]?.id ?? null;
}

function appendRealtimeAgentMessage(
  detail: GetOrchestratorTaskDetailResponse,
  event: Extract<WsTaskEvent, { type: 'task.agent.message' }>,
): GetOrchestratorTaskDetailResponse {
  const payload = event.payload;
  if (!payload || typeof payload.seq !== 'number') return detail;

  const existing = Array.isArray(detail.messages) ? detail.messages : [];
  if (existing.some((m) => m.seq === payload.seq)) {
    return detail;
  }

  const fallbackRunId = detail.task?.current_run_id
    || (Array.isArray(detail.runs) && detail.runs.length > 0 ? detail.runs[detail.runs.length - 1].id : '')
    || '';

  const syntheticMessage: OrchestratorTaskMessage = {
    id: -Math.abs(payload.seq),
    tenant_id: detail.task?.tenant_id ?? null,
    user_id: detail.task?.user_id ?? '',
    task_id: event.taskId,
    run_id: fallbackRunId,
    seq: payload.seq,
    msg_type: payload.msgType,
    content_json: payload.contentJson || {},
    created_at: event.timestamp || new Date().toISOString(),
  };

  const nextMessages = [...existing, syntheticMessage].sort((a, b) => a.seq - b.seq);
  return {
    ...detail,
    messages: nextMessages,
  };
}

/** User-facing agent backend label (matches Code Agent picker vocabulary). */
function formatAgentTypeLabel(
  t: (key: string) => string,
  raw: string | null | undefined,
): string {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'claude_code') return t('dsphere.orchestrator.agentType.claudeCode');
  if (s === 'cursor') return t('dsphere.orchestrator.agentType.cursor');
  if (!s) return '';
  return s
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function normalizeAgentLogoUrl(raw: string | null | undefined): string {
  const v = String(raw || '').trim();
  if (!v) return '';
  if (!v.startsWith('/')) return v;
  if (typeof window === 'undefined') return v;
  return `${window.location.origin}${v}`;
}

function runtimeDisplayFromRunnerRow(
  runner: Record<string, unknown> | undefined,
  cliRuntimeId: string,
  userNameFallback: string,
  userAvatarFallback: string | null | undefined,
  t: (key: string) => string,
): {
  label: string;
  ownerName: string;
  ownerAvatarUrl: string | null | undefined;
  cliOption: CLIRuntimeOption | null;
} {
  const ownerFallbackName = String(userNameFallback || '').trim() || t('dsphere.orchestrator.common.unknownUser');
  if (!runner) {
    const id = String(cliRuntimeId || '').trim();
    const label = id.length > 12 ? `${id.slice(0, 8)}…` : id || '—';
    return {
      label,
      ownerName: ownerFallbackName,
      ownerAvatarUrl: userAvatarFallback,
      cliOption: null,
    };
  }
  const [opt] = mapRunnersToCliOptions([runner], userNameFallback, userAvatarFallback);
  const deviceLabel = cliRuntimeDeviceDisplayName(opt).trim();
  const label = deviceLabel
    || `${String(cliRuntimeId).trim().slice(0, 8)}${String(cliRuntimeId).trim().length > 8 ? '…' : ''}`;
  const ownerName = String(opt?.userName || '').trim() || ownerFallbackName;
  const ownerAvatarUrl = opt?.userAvatarUrl || userAvatarFallback;
  return { label, ownerName, ownerAvatarUrl, cliOption: opt };
}

function codeAgentDisplayFromRows(
  agents: unknown[] | undefined,
  vibeCodeAgentId: string | undefined,
  agentTypeFallback: string | null | undefined,
  t: (key: string) => string,
): { label: string; logoUrl: string; alt: string } {
  const id = String(vibeCodeAgentId || '').trim();
  const typeFallback = formatAgentTypeLabel(t, agentTypeFallback);
  const options = mapVibeAgentsToCodeOptions(Array.isArray(agents) ? agents : []);
  const opt = id ? options.find((o) => String(o.id).trim() === id) : undefined;
  const agentTypeRaw = String(opt?.agentType || agentTypeFallback || '').trim();
  const brandFallback = normalizeAgentLogoUrl(getVibeAgentLogoUrl(agentTypeRaw));
  const codeAgentWord = t('dsphere.orchestrator.agentType.codeAgentAlt');

  if (!id) {
    const label = typeFallback || '—';
    return {
      label,
      logoUrl: brandFallback,
      alt: typeFallback || codeAgentWord,
    };
  }
  if (!opt) {
    const label = typeFallback || (id.length > 12 ? `${id.slice(0, 8)}…` : id);
    return {
      label,
      logoUrl: brandFallback,
      alt: label,
    };
  }
  const name = String(opt.name || '').trim();
  const typeLabel = formatAgentTypeLabel(t, agentTypeRaw || agentTypeFallback);
  let label: string;
  if (name && typeLabel) label = `${name} (${typeLabel})`;
  else if (name) label = name;
  else label = typeLabel || '—';
  const customLogo = normalizeAgentLogoUrl(opt.logoUrl);
  const logoUrl = customLogo || brandFallback;
  const alt = name || typeLabel || codeAgentWord;
  return { label, logoUrl, alt };
}

const TaskDetailPanel: React.FC<TaskDetailPanelProps> = ({ taskId }) => {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<TabId>('chat');
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { data: credStatus } = useClaudeRunnerCredentialStatus();

  const { data, isLoading, error } = useQuery<GetOrchestratorTaskDetailResponse>({
    queryKey: ['agenticorchestrator', 'task', taskId],
    queryFn: () => api.dsphereOrchestrator.getTaskDetail(taskId as string),
    enabled: !!taskId,
    // The stub throws deterministically; don't hammer it.
    retry: false,
  });

  const { data: runnerAgentRows = [] } = useQuery({
    queryKey: ['agenticorchestrator', 'taskDetailRunnerAgents', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const rows = await api.listRunnerAgents(String(user.id));
      return Array.isArray(rows) ? rows : [];
    },
    enabled: !!taskId && !!user?.id,
    retry: false,
    staleTime: 60_000,
  });

  const { data: vibeCodeAgentRows = [] } = useQuery({
    queryKey: ['agenticorchestrator', 'taskDetailVibeCodeAgents'],
    queryFn: async () => {
      const rows = await api.listVibeCodeAgents();
      return Array.isArray(rows) ? rows : [];
    },
    enabled: !!taskId,
    retry: false,
    staleTime: 60_000,
  });

  // FU-T6-PROGRESS-01: transient UI slice for workspace preparer milestones
  // (task.preparing.progress). The server-side producer lives in
  // dspherecli.orchestrator.service.js#appendOrchestratorMessage — when the
  // daemon sends msg_type='progress', the hub emits a dedicated event we
  // capture here. Cleared whenever the task id changes or we see a
  // status-change away from 'preparing'.
  const [preparingStep, setPreparingStep] = useState<string | null>(null);
  const lastMessageReconcileAtRef = React.useRef(0);

  useEffect(() => {
    // New task selection → clear any stale progress line from the last task.
    setPreparingStep(null);
  }, [taskId]);

  // Subscribe to per-task events. Replacing the default onEvent means we must
  // preserve the cache-invalidation behaviour the hook normally provides (see
  // hook lines 184–193). We invalidate the same query keys explicitly and
  // additionally capture task.preparing.progress for transient UI.
  const handleEvent = useCallback((ev: WsTaskEvent) => {
    if (ev.type === 'task.status_changed') {
      queryClient.invalidateQueries({ queryKey: ['agenticorchestrator', 'tasks'] });
      queryClient.invalidateQueries({ queryKey: ['agenticorchestrator', 'task', ev.taskId] });
      // Progress line is only meaningful while status === 'preparing'. Any
      // transition away (agent_running / archived / failed / ...) clears it.
      if (ev.payload?.status && ev.payload.status !== 'preparing') {
        setPreparingStep(null);
      }
    } else if (ev.type === 'task.agent.message') {
      // Realtime UX: append the incoming message directly from WS payload so
      // each tool/skill/action line appears instantly in chat.
      queryClient.setQueryData<GetOrchestratorTaskDetailResponse | undefined>(
        ['agenticorchestrator', 'task', ev.taskId],
        (prev) => (prev ? appendRealtimeAgentMessage(prev, ev) : prev),
      );

      // Keep eventual consistency with DB-backed ids/rows, but throttle
      // refetches so we don't collapse frequent per-action updates into one.
      const now = Date.now();
      if (now - lastMessageReconcileAtRef.current > 2500) {
        lastMessageReconcileAtRef.current = now;
        queryClient.invalidateQueries({ queryKey: ['agenticorchestrator', 'task', ev.taskId] });
      }
    } else if (ev.type === 'task.preparing.progress') {
      const step = ev.payload?.step ?? null;
      if (typeof step === 'string' && step.length > 0) {
        setPreparingStep(step);
      }
    }
  }, [queryClient]);

  useDsphereWebSocket({
    taskIds: taskId ? [taskId] : [],
    enabled: !!taskId,
    onEvent: handleEvent,
  });

  const activeRunId = useMemo(() => pickActiveRunId(data?.runs), [data?.runs]);

  if (!taskId) {
    return (
      <div className="flex items-center justify-center h-full text-sm text-gray-400 bg-gray-50">
        {t('dsphere.orchestrator.detail.selectTask')}
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full text-sm text-gray-500 bg-white">
        {t('dsphere.orchestrator.detail.loadingTask')}
      </div>
    );
  }

  if (error) {
    // Real network/5xx path: surface a non-scary placeholder instead of crashing.
    const message = error instanceof Error ? error.message : String(error);
    return (
      <div className="flex flex-col items-center justify-center h-full px-6 text-center bg-white">
        <div className="text-sm font-medium text-gray-700 mb-1">
          {t('dsphere.orchestrator.detail.loadFailed')}
        </div>
        <div className="text-xs text-gray-400 max-w-md break-words">{message}</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex items-center justify-center h-full text-sm text-gray-400 bg-white">
        {t('dsphere.orchestrator.detail.noTaskData')}
      </div>
    );
  }

  const { task, messages = [], artifacts = [] } = data;
  const specJson = (task.spec_json || {}) as Record<string, unknown>;
  const vibeCodeAgentId =
    typeof specJson.vibe_code_agent_id === 'string' ? specJson.vibe_code_agent_id : undefined;
  const cliRuntimeId = String(task.cli_runtime_id || '').trim();
  const userNameFallback = String(user?.name || '').trim() || t('dsphere.orchestrator.common.unknownUser');
  const runnerRow = cliRuntimeId
    ? (runnerAgentRows.find((r) => String((r as Record<string, unknown>)?.id ?? '').trim() === cliRuntimeId) as
        | Record<string, unknown>
        | undefined)
    : undefined;
  const runtimeHeader = cliRuntimeId
    ? runtimeDisplayFromRunnerRow(runnerRow, cliRuntimeId, userNameFallback, user?.avatarUrl, t)
    : {
        label: '—',
        ownerName: userNameFallback,
        ownerAvatarUrl: user?.avatarUrl ?? null,
        cliOption: null as CLIRuntimeOption | null,
      };
  const codeAgentHeader = codeAgentDisplayFromRows(vibeCodeAgentRows, vibeCodeAgentId, task.agent_type, t);
  const status = task.status;
  const statusStyle = STATUS_STYLE[status] ?? 'bg-gray-100 text-gray-700 border-gray-200';
  const statusLabel = t(`dsphere.orchestrator.status.${status}`) || String(status);
  const isTerminal = TERMINAL_STATUSES.has(status);
  const followUpAllowed = FOLLOWUP_ALLOWED_STATUSES.has(status);
  // Only show the progress line while the task is actively preparing; it
  // becomes noise once we flip into agent_running / archived.
  const showPreparingStep = status === 'preparing' && !!preparingStep;

  // Post-failure diagnostic: if the task failed AND at least one message
  // carries the runner's "claudeApiKey is required" spawn-time error, show
  // an actionable banner so the user can go fix the credential instead of
  // scrolling chat to hunt for the cause.
  const credentialFailureDetected = status === 'failed' && detectClaudeApiKeyFailure(messages);
  const credentialHintState = credStatus?.state ?? null;
  const credentialHintBody = (() => {
    if (!credentialFailureDetected) return null;
    if (credentialHintState === 'missing' || !credentialHintState) {
      return t('dsphere.orchestrator.detail.credentialMissingBody');
    }
    if (credentialHintState === 'inactive') {
      const { provider, modelName } = credStatus?.matched ?? {};
      return interpolateLocale(t('dsphere.orchestrator.detail.credentialInactiveBody'), {
        provider: String(provider ?? ''),
        modelName: String(modelName ?? ''),
      });
    }
    if (credentialHintState === 'no-key') {
      const { provider, modelName } = credStatus?.matched ?? {};
      return interpolateLocale(t('dsphere.orchestrator.detail.credentialNoKeyBody'), {
        provider: String(provider ?? ''),
        modelName: String(modelName ?? ''),
      });
    }
    // state === 'ok' but we still saw the failure — probably a stale task
    // that predates the current binding. Tell the user that rather than
    // claiming the credential is broken.
    return t('dsphere.orchestrator.detail.credentialOkButStale');
  })();

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Header */}
      <div className="border-b border-gray-200 px-4 py-3 bg-white">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-gray-900 truncate" title={task.title}>
              {task.title}
            </h2>
            <div
              className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500"
              data-testid="task-runtime-agent-line"
            >
              <span
                className="flex items-center gap-2 min-w-0 max-w-full flex-wrap"
                title={interpolateLocale(t('dsphere.orchestrator.detail.titleRuntime'), {
                  label: runtimeHeader.label,
                })}
                data-testid="task-detail-runtime-row"
              >
                <span className="text-gray-400 shrink-0">{t('dsphere.orchestrator.detail.runtime')}</span>
                {runtimeHeader.cliOption ? (
                  <>
                    <CliRuntimeOnlineIndicator
                      online={isCliRuntimeStatusOnline(runtimeHeader.cliOption.status)}
                    />
                    <UserNameAvatar
                      name={runtimeHeader.ownerName}
                      avatarUrl={runtimeHeader.ownerAvatarUrl || undefined}
                      avatarSize={22}
                      textClassName="text-sm font-medium text-gray-900"
                    />
                    <span className="text-gray-400" aria-hidden>
                      -
                    </span>
                    <CliRuntimeOsIcon
                      os={normalizeCliRuntimeOsType(runtimeHeader.cliOption.osType)}
                      size={16}
                    />
                    <span
                      className={`text-sm font-medium truncate min-w-0 max-w-[220px] sm:max-w-[320px] ${
                        isCliRuntimeStatusOnline(runtimeHeader.cliOption.status)
                          ? 'text-gray-700'
                          : 'text-gray-400'
                      }`}
                    >
                      {runtimeHeader.label}
                    </span>
                  </>
                ) : (
                  <>
                    <UserNameAvatar
                      name={runtimeHeader.ownerName}
                      avatarUrl={runtimeHeader.ownerAvatarUrl || undefined}
                      avatarSize={22}
                      textClassName="text-sm font-medium text-gray-900"
                    />
                    <span className="text-sm font-medium text-gray-700 truncate min-w-0 max-w-[220px]">
                      {runtimeHeader.label}
                    </span>
                  </>
                )}
              </span>
              <span className="text-gray-300 hidden sm:inline self-center" aria-hidden>
                ·
              </span>
              <span
                className="flex items-center gap-1.5 min-w-0 max-w-full"
                title={interpolateLocale(t('dsphere.orchestrator.detail.titleCodeAgent'), {
                  label: codeAgentHeader.label,
                })}
              >
                <span className="text-gray-400 shrink-0">{t('dsphere.orchestrator.detail.codeAgent')}</span>
                <span className="inline-flex shrink-0" data-testid="task-detail-code-agent-logo">
                  {codeAgentHeader.logoUrl ? (
                    <img
                      src={codeAgentHeader.logoUrl}
                      alt={codeAgentHeader.alt}
                      className="w-[18px] h-[18px] rounded object-cover border border-gray-200 bg-white"
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <span className="w-[18px] h-[18px] rounded bg-gray-100 border border-gray-200" aria-hidden />
                  )}
                </span>
                <span className="font-medium text-gray-700 truncate">{codeAgentHeader.label}</span>
              </span>
            </div>
            <div className="mt-1 text-[11px] text-gray-400">
              {interpolateLocale(t('dsphere.orchestrator.detail.updated'), {
                time: formatTimestamp(task.updated_at),
              })}
            </div>
            {showPreparingStep && (
              <div
                className="mt-1 text-[11px] text-blue-500 truncate"
                aria-live="polite"
                data-testid="preparing-step"
                title={interpolateLocale(t('dsphere.orchestrator.detail.preparingStep'), {
                  step: preparingStep || '',
                })}
              >
                {interpolateLocale(t('dsphere.orchestrator.detail.preparingStep'), { step: preparingStep || '' })}
              </div>
            )}
          </div>
          <span
            className={`shrink-0 inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusStyle}`}
          >
            {statusLabel}
          </span>
        </div>
      </div>

      {/* Failure diagnostic for the "claudeApiKey is required" case — surfaces
          the remediation path inline, so the user does not have to correlate
          the runner log with the admin page themselves. */}
      {credentialFailureDetected ? (
        <div
          role="alert"
          data-testid="claude-credential-failure-hint"
          className="flex items-start gap-2 border-b border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <div className="font-medium">
              {t('dsphere.orchestrator.detail.credentialFailureTitle')}
            </div>
            {credentialHintBody ? (
              <div className="mt-1 text-red-700">{credentialHintBody}</div>
            ) : null}
            <a
              href="/settings?tab=AI_MODELS"
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center text-xs font-medium text-red-700 underline hover:text-red-900"
            >
              {t('dsphere.orchestrator.detail.openAiModelSettings')}
            </a>
          </div>
        </div>
      ) : null}

      {/* Knowledge sources — surfaces what gets auto-mounted into the
          workspace per tenant. Collapsed by default; empty state drives a
          discovery link to /technical-center/knowledge-sources. */}
      <TaskKnowledgeSourcesHint />

      {/* Tab bar */}
      <div className="flex items-center border-b border-gray-200 bg-gray-50 px-2">
        <UiButton
          onClick={() => setActiveTab('chat')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors border-b-2 -mb-px ${
            activeTab === 'chat'
              ? 'border-blue-500 text-blue-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <MessageSquare size={14} />
          {t('dsphere.orchestrator.detail.tabChat')}
        </UiButton>
        <UiButton
          onClick={() => setActiveTab('files')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors border-b-2 -mb-px ${
            activeTab === 'files'
              ? 'border-blue-500 text-blue-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <FolderTree size={14} />
          {t('dsphere.orchestrator.detail.tabFiles')}
        </UiButton>
        <UiButton
          onClick={() => setActiveTab('artifacts')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors border-b-2 -mb-px ${
            activeTab === 'artifacts'
              ? 'border-blue-500 text-blue-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <FileText size={14} />
          {t('dsphere.orchestrator.detail.tabArtifacts')}
        </UiButton>
      </div>

      {/* Tab body */}
      {activeTab === 'chat' ? (
        <div className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-auto">
            <TaskChatStream taskId={task.id} messages={messages} />
          </div>
          <TaskChatInput
            taskId={task.id}
            activeRunId={activeRunId}
            disabled={!followUpAllowed}
            statusLabel={statusLabel}
            onSubmit={() => {
              // Follow-up can leave status as "pending" (pending -> pending),
              // so proactively refresh detail even if no visible status change.
              queryClient.invalidateQueries({ queryKey: ['agenticorchestrator', 'task', task.id] });
              queryClient.invalidateQueries({ queryKey: ['agenticorchestrator', 'tasks'] });
            }}
          />
        </div>
      ) : activeTab === 'files' ? (
        <div className="flex-1 min-h-0 overflow-hidden">
          <TaskWorkspaceFiles taskId={task.id} />
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-hidden">
          <TaskArtifactPreview taskId={task.id} artifacts={artifacts} />
        </div>
      )}
    </div>
  );
};

export default TaskDetailPanel;
