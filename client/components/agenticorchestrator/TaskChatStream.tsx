import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Wrench } from 'lucide-react';
import { UiButton } from '../uicontrols';
import { getVibeAgentBrandMeta } from '../uicontrols/VibeAgentBrand';
import { useLanguage } from '../../contexts/useLanguage';
import { interpolateLocale } from '../../utils/interpolateLocale';
import { collapseAssistantStream } from './taskChatCollapse';
import type {
  CanonicalMessageKind,
  OrchestratorAgentType,
  OrchestratorMessageContent,
  OrchestratorMessageMetrics,
  OrchestratorTaskMessage,
} from './types';

/**
 * TaskChatStream — render a task's ao_task_messages as a chat-style stream.
 * Pure presentation. The parent fetches messages via React Query (Task 7) and
 * passes them in. The component owns auto-scroll-to-bottom and per-message
 * "expand long content" state.
 *
 * Rendering contract (iteration 01-multi-agent-normalizer):
 *   - NEW rows written by the daemon carry `content_json.kind` — canonical
 *     routing via CanonicalMessageBubble.
 *   - LEGACY rows (pre-iteration) lack `.kind`; fall through to
 *     LegacyMessageBubble which preserves the SDK-wire-shape parser that
 *     the FU-T8-UI-CHAT-RAW-JSON fix introduced.
 */

interface TaskChatStreamProps {
  taskId: string;
  messages: OrchestratorTaskMessage[];
  isLoading?: boolean;
  agentType?: OrchestratorAgentType;
}

const TOOL_RESULT_TRUNCATE = 600;

function readField(content: OrchestratorMessageContent | null | undefined, key: string): string {
  if (!content) return '';
  const value = (content as Record<string, unknown>)[key];
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function safeStringify(content: unknown): string {
  try {
    return JSON.stringify(content, null, 2);
  } catch {
    return String(content);
  }
}

interface ContentBlock {
  type?: string;
  text?: string;
  name?: string;
  input?: unknown;
  content?: unknown;
  tool_use_id?: string;
}

function extractAssistantBlocks(content: OrchestratorMessageContent): ContentBlock[] {
  const message = (content as { message?: { content?: unknown } }).message;
  const blocks = message?.content;
  return Array.isArray(blocks) ? (blocks as ContentBlock[]) : [];
}

function joinAssistantText(blocks: ContentBlock[]): string {
  return blocks
    .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text as string)
    .join('');
}

function stringifyToolResultContent(raw: unknown): string {
  if (typeof raw === 'string') return raw;
  if (Array.isArray(raw)) {
    return raw
      .map((block) => {
        if (block && typeof block === 'object') {
          const b = block as ContentBlock;
          if (typeof b.text === 'string') return b.text;
        }
        return typeof block === 'string' ? block : safeStringify(block);
      })
      .join('\n');
  }
  return safeStringify(raw);
}

interface AgentBadgeProps {
  agentType?: OrchestratorAgentType | null;
}

const AgentBadge: React.FC<AgentBadgeProps> = ({ agentType }) => {
  if (!agentType) return null;
  const meta = getVibeAgentBrandMeta(agentType);
  return (
    <span
      data-testid="agent-badge"
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium border ${meta.className}`}
      title={meta.displayName}
    >
      {meta.logoUrl ? (
        <img src={meta.logoUrl} alt="" className="w-3 h-3" />
      ) : null}
      <span>{meta.displayName}</span>
    </span>
  );
};

// ---------------------------------------------------------------------------
// Canonical bubble — routes on content_json.kind (iteration 01 contract).
// ---------------------------------------------------------------------------

interface CanonicalBubbleProps {
  message: OrchestratorTaskMessage;
  expanded: boolean;
  onToggleExpand: () => void;
  fallbackAgentType?: OrchestratorAgentType;
  t: (key: string) => string;
}

const CanonicalMessageBubble: React.FC<CanonicalBubbleProps> = ({
  message,
  expanded,
  onToggleExpand,
  fallbackAgentType,
  t,
}) => {
  const content = message.content_json || ({} as OrchestratorMessageContent);
  const kind = content.kind as CanonicalMessageKind;
  const agentType = (content.agentType || fallbackAgentType) as OrchestratorAgentType | undefined;
  const text = typeof content.text === 'string' ? content.text : '';

  if (kind === 'assistant_text') {
    return (
      <div className="flex justify-start">
        <div className="max-w-[80%] rounded-lg bg-blue-50 border border-blue-100 px-3 py-2 text-sm text-gray-800">
          <div className="flex justify-end mb-1">
            <AgentBadge agentType={agentType} />
          </div>
          <div className="whitespace-pre-wrap break-words">
            {text || <span className="text-gray-400 italic">{t('dsphere.orchestrator.chat.emptyAssistant')}</span>}
          </div>
        </div>
      </div>
    );
  }

  if (kind === 'tool_call') {
    const name = content.name || 'tool';
    return (
      <div className="flex justify-start">
        <div className="inline-flex items-center gap-1.5 rounded-md bg-yellow-50 border border-yellow-200 px-2 py-1 text-xs font-mono text-yellow-800">
          <Wrench size={12} className="shrink-0" />
          <span>
            {t('dsphere.orchestrator.chat.toolPrefix')}
            {' '}
            {name}
          </span>
          <AgentBadge agentType={agentType} />
        </div>
      </div>
    );
  }

  if (kind === 'tool_result') {
    const body = text;
    const isLong = body.length > TOOL_RESULT_TRUNCATE;
    const display = expanded || !isLong ? body : `${body.slice(0, TOOL_RESULT_TRUNCATE)}…`;
    return (
      <div className="flex justify-start">
        <div className="max-w-[80%] rounded-lg bg-gray-100 border border-gray-200 px-3 py-2 text-xs font-mono text-gray-700">
          <div className="flex justify-between items-center mb-1">
            <span className="text-[10px] uppercase tracking-wide text-gray-500">
              {t('dsphere.orchestrator.chat.toolResult')}
            </span>
            <AgentBadge agentType={agentType} />
          </div>
          <div className="whitespace-pre-wrap break-words">{display}</div>
          {isLong ? (
            <div className="mt-2">
              <UiButton
                onClick={onToggleExpand}
                className="text-[11px] text-blue-600 hover:underline"
              >
                {expanded
                  ? t('dsphere.orchestrator.chat.collapse')
                  : t('dsphere.orchestrator.chat.showMore')}
              </UiButton>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  if (kind === 'system_info') {
    const subtype = content.subtype;
    const label = subtype
      ? interpolateLocale(t('dsphere.orchestrator.chat.systemSubtype'), { sub: String(subtype) })
      : t('dsphere.orchestrator.chat.system');
    return (
      <div className="flex justify-center">
        <span className="text-[11px] text-gray-400 italic">{label}</span>
      </div>
    );
  }

  if (kind === 'final_answer') {
    const metrics: OrchestratorMessageMetrics = content.metrics || {};
    const subtype = content.subtype;
    const isError = metrics.isError === true || subtype === 'error';
    const tone = isError
      ? 'bg-red-50 border-red-200 text-red-800'
      : 'bg-green-50 border-green-200 text-green-800';
    const labelTone = isError ? 'text-red-700' : 'text-green-700';
    const resLabel = (() => {
      const r = t('dsphere.orchestrator.chat.result');
      return subtype ? `${r} · ${subtype}` : r;
    })();
    return (
      <div className="flex justify-start">
        <div className={`max-w-[80%] rounded-lg border px-3 py-2 text-sm ${tone}`}>
          <div className="flex justify-between items-center mb-1">
            <span className={`text-[10px] uppercase tracking-wide ${labelTone}`}>
              {resLabel}
            </span>
            <AgentBadge agentType={agentType} />
          </div>
          <div className="whitespace-pre-wrap break-words">
            {text || <span className="opacity-60 italic">{t('dsphere.orchestrator.chat.emptyResult')}</span>}
          </div>
          {(typeof metrics.costUsd === 'number' || typeof metrics.durationMs === 'number') ? (
            <div className="mt-2 text-[10px] opacity-70 font-mono">
              {typeof metrics.durationMs === 'number' ? `${(metrics.durationMs / 1000).toFixed(1)}s` : ''}
              {typeof metrics.durationMs === 'number' && typeof metrics.costUsd === 'number' ? ' · ' : ''}
              {typeof metrics.costUsd === 'number' ? `$${metrics.costUsd.toFixed(4)}` : ''}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  if (kind === 'raw') {
    return (
      <div className="flex justify-start">
        <pre className="max-w-[80%] rounded-md bg-gray-50 border border-gray-200 px-3 py-2 text-xs font-mono text-gray-700 whitespace-pre-wrap break-words">
          <div className="flex justify-end mb-1">
            <AgentBadge agentType={agentType} />
          </div>
          {safeStringify(content.raw ?? content)}
        </pre>
      </div>
    );
  }

  // Forward-compat — unknown canonical kind. Render as JSON dump.
  return (
    <div className="flex justify-start">
      <pre className="max-w-[80%] rounded-md bg-gray-50 border border-gray-200 px-3 py-2 text-xs font-mono text-gray-600 whitespace-pre-wrap break-words">
        <span className="text-[10px] uppercase tracking-wide text-gray-400">
          {interpolateLocale(t('dsphere.orchestrator.chat.unknownKind'), { kind: String(kind) })}
        </span>
        {'\n'}
        {safeStringify(content)}
      </pre>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Legacy bubble — for rows written BEFORE iteration 01. Reads the SDK wire
// shape directly (Claude Code stream-json frames stored as-is). Keep in sync
// with orchestratorRuntime pre-iteration contract (see FU-T8-UI-CHAT-RAW-JSON).
// ---------------------------------------------------------------------------

interface LegacyBubbleProps {
  message: OrchestratorTaskMessage;
  expanded: boolean;
  onToggleExpand: () => void;
  t: (key: string) => string;
}

const LegacyMessageBubble: React.FC<LegacyBubbleProps> = ({ message, expanded, onToggleExpand, t }) => {
  const content = message.content_json || ({} as OrchestratorMessageContent);

  if (message.msg_type === 'user') {
    const text = readField(content, 'text') || readField(content, 'message') || safeStringify(content);
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] rounded-lg bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 px-3 py-2 text-sm text-gray-800 dark:text-gray-100 whitespace-pre-wrap break-words">
          {text || <span className="text-gray-400 italic">{t('dsphere.orchestrator.chat.emptyUser')}</span>}
        </div>
      </div>
    );
  }

  if (message.msg_type === 'progress') {
    const text = readField(content, 'step') || readField(content, 'text') || readField(content, 'message');
    return (
      <div className="flex justify-center">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-gray-500 italic">
          <Loader2 size={12} className="shrink-0 animate-spin" />
          <span>{text || t('dsphere.orchestrator.chat.progressFallback')}</span>
        </div>
      </div>
    );
  }

  const innerType = (content.type as string | undefined) || message.msg_type;
  const routeType = message.msg_type || innerType;

  if (routeType === 'assistant') {
    const blocks = extractAssistantBlocks(content);
    const text = joinAssistantText(blocks) || readField(content, 'text');
    return (
      <div className="flex justify-start">
        <div className="max-w-[80%] rounded-lg bg-blue-50 border border-blue-100 px-3 py-2 text-sm text-gray-800 whitespace-pre-wrap break-words">
          {text || <span className="text-gray-400 italic">{t('dsphere.orchestrator.chat.emptyAssistant')}</span>}
        </div>
      </div>
    );
  }

  if (routeType === 'tool_use') {
    const blocks = extractAssistantBlocks(content);
    const toolUse = blocks.find((b) => b && b.type === 'tool_use');
    const name =
      toolUse?.name || readField(content, 'name') || readField(content, 'tool') || 'tool';
    return (
      <div className="flex justify-start">
        <div className="inline-flex items-center gap-1.5 rounded-md bg-yellow-50 border border-yellow-200 px-2 py-1 text-xs font-mono text-yellow-800">
          <Wrench size={12} className="shrink-0" />
          <span>
            {t('dsphere.orchestrator.chat.toolPrefix')}
            {' '}
            {name}
          </span>
        </div>
      </div>
    );
  }

  if (routeType === 'tool_result') {
    const blocks = extractAssistantBlocks(content);
    const toolResult = blocks.find((b) => b && b.type === 'tool_result');
    const body = toolResult
      ? stringifyToolResultContent(toolResult.content)
      : readField(content, 'text') || readField(content, 'output') || safeStringify(content);
    const isLong = body.length > TOOL_RESULT_TRUNCATE;
    const display = expanded || !isLong ? body : `${body.slice(0, TOOL_RESULT_TRUNCATE)}…`;
    return (
      <div className="flex justify-start">
        <div className="max-w-[80%] rounded-lg bg-gray-100 border border-gray-200 px-3 py-2 text-xs font-mono text-gray-700 whitespace-pre-wrap break-words">
          <div className="text-[10px] uppercase tracking-wide text-gray-500 mb-1">
            {t('dsphere.orchestrator.chat.toolResult')}
          </div>
          {display}
          {isLong ? (
            <div className="mt-2">
              <UiButton
                onClick={onToggleExpand}
                className="text-[11px] text-blue-600 hover:underline"
              >
                {expanded
                  ? t('dsphere.orchestrator.chat.collapse')
                  : t('dsphere.orchestrator.chat.showMore')}
              </UiButton>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  if (routeType === 'system') {
    const subtype = readField(content, 'subtype');
    const label = subtype
      ? interpolateLocale(t('dsphere.orchestrator.chat.systemSubtype'), { sub: String(subtype) })
      : t('dsphere.orchestrator.chat.system');
    return (
      <div className="flex justify-center">
        <span className="text-[11px] text-gray-400 italic">{label}</span>
      </div>
    );
  }

  if (routeType === 'result') {
    const text =
      readField(content, 'result') ||
      readField(content, 'text') ||
      readField(content, 'summary');
    const subtype = readField(content, 'subtype');
    const isError = (content as { is_error?: boolean }).is_error === true;
    const cost = (content as { total_cost_usd?: number }).total_cost_usd;
    const durationMs = (content as { duration_ms?: number }).duration_ms;
    const tone = isError
      ? 'bg-red-50 border-red-200 text-red-800'
      : 'bg-green-50 border-green-200 text-green-800';
    const labelTone = isError ? 'text-red-700' : 'text-green-700';
    const resL = (() => {
      const r = t('dsphere.orchestrator.chat.result');
      return subtype ? `${r} · ${subtype}` : r;
    })();
    return (
      <div className="flex justify-start">
        <div className={`max-w-[80%] rounded-lg border px-3 py-2 text-sm whitespace-pre-wrap break-words ${tone}`}>
          <div className={`text-[10px] uppercase tracking-wide mb-1 ${labelTone}`}>
            {resL}
          </div>
          {text || <span className="opacity-60 italic">{t('dsphere.orchestrator.chat.emptyResult')}</span>}
          {(typeof cost === 'number' || typeof durationMs === 'number') ? (
            <div className="mt-2 text-[10px] opacity-70 font-mono">
              {typeof durationMs === 'number' ? `${(durationMs / 1000).toFixed(1)}s` : ''}
              {typeof durationMs === 'number' && typeof cost === 'number' ? ' · ' : ''}
              {typeof cost === 'number' ? `$${cost.toFixed(4)}` : ''}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  if (routeType === 'raw') {
    const text = readField(content, 'text') || safeStringify(content);
    return (
      <div className="flex justify-start">
        <pre className="max-w-[80%] rounded-md bg-gray-50 border border-gray-200 px-3 py-2 text-xs font-mono text-gray-700 whitespace-pre-wrap break-words">
          {text}
        </pre>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <pre className="max-w-[80%] rounded-md bg-gray-50 border border-gray-200 px-3 py-2 text-xs font-mono text-gray-600 whitespace-pre-wrap break-words">
        <span className="text-[10px] uppercase tracking-wide text-gray-400">
          {interpolateLocale(t('dsphere.orchestrator.chat.unknownType'), {
            type: String(innerType ?? 'unknown'),
          })}
        </span>
        {'\n'}
        {safeStringify(content)}
      </pre>
    </div>
  );
};

const TaskChatStream: React.FC<TaskChatStreamProps> = ({
  taskId,
  messages,
  isLoading = false,
  agentType,
}) => {
  void taskId;
  const { t } = useLanguage();
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [expandedMap, setExpandedMap] = useState<Record<number, boolean>>({});

  const ordered = useMemo(() => {
    // Workspace-prep progress milestones (start/clone_skills/link_knowledge/…)
    // are already surfaced ephemerally via the `task.preparing.progress` WS
    // event in TaskDetailPanel's header. Rendering them in the chat stream
    // leaves behind stale spinning rows in history on every follow-up.
    const sorted = [...messages]
      .filter((m) => m.msg_type !== 'progress')
      .sort((a, b) => a.seq - b.seq);
    // Claude Code stream-json is a delta stream (empty + full assistant_text
    // frames per reply, plus a duplicate final_answer). Collapse to one
    // logical bubble per reply. Pure function; see taskChatCollapse.ts.
    return collapseAssistantStream(sorted);
  }, [messages]);

  useEffect(() => {
    if (bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [ordered.length]);

  if (isLoading && ordered.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-sm text-gray-500">
        {t('dsphere.orchestrator.chat.loading')}
      </div>
    );
  }

  if (!isLoading && ordered.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-sm text-gray-400">
        {t('dsphere.orchestrator.chat.noMessages')}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 p-3 overflow-y-auto h-full">
      {ordered.map((message) => {
        const content = message.content_json || {};
        const isCanonical = typeof (content as OrchestratorMessageContent).kind === 'string';
        if (isCanonical) {
          return (
            <CanonicalMessageBubble
              key={message.id}
              message={message}
              expanded={Boolean(expandedMap[message.id])}
              onToggleExpand={() =>
                setExpandedMap((prev) => ({ ...prev, [message.id]: !prev[message.id] }))
              }
              fallbackAgentType={agentType}
              t={t}
            />
          );
        }
        return (
          <LegacyMessageBubble
            key={message.id}
            message={message}
            expanded={Boolean(expandedMap[message.id])}
            onToggleExpand={() =>
              setExpandedMap((prev) => ({ ...prev, [message.id]: !prev[message.id] }))
            }
            t={t}
          />
        );
      })}
      <div ref={bottomRef} />
    </div>
  );
};

export default TaskChatStream;
