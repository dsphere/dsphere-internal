import React from 'react';
import { ChevronDown, ChevronRight, ExternalLink } from 'lucide-react';
import { AgenticWorkspaceExecution } from '../../types';
import { buildInlineOssPreviewUrl } from '../../utils/previewEncryptedFile';
import { useLanguage } from '../../contexts/useLanguage';
import AiChatbotMessageBubble from '../aichat/AiChatbotMessageBubble';
import type { Message } from '../aichat/types';

const URL_REGEX = /(https?:\/\/[^\s]+)/g;
const ARTIFACT_LINE_RE = /^Artifact:\s*(.+)$/i;
const ARTIFACT_URL_RE = /(https?:\/\/[^\s]+|\/api\/[^\s]+)/i;
const MARKDOWN_URL_RE = /\.md(\b|$)/i;
const ANSI_ESCAPE_RE = /\x1B\[[0-?]*[ -/]*[@-~]/g;
const LEADING_RELAY_PREFIX_RE = /^\[(\d{2}:\d{2}:\d{2})\]\s*\[[^\]]+\]\s*/;
const AGENTIC_WORKFLOW_STEP_RE = /^\[AgenticWorkflow\]\[Step\s+\d+\s*\/\s*\d+\]\s+.+$/i;
const TOOL_HEADER_RE = /^(Bash|Shell|ReadFile|Read|Write|Edit|Glob|rg|SemanticSearch|WebSearch|WebFetch|ApplyPatch|TodoWrite|Await)\b(?!\s*result:)/i;
const TOOL_RESULT_RE = /^(Bash|Shell|ReadFile|Read|Write|Edit|Glob|rg|SemanticSearch|WebSearch|WebFetch|ApplyPatch|TodoWrite|Await)\s+result:\s*(.*)$/i;

const normalizeExecutionLogLine = (line: string) => {
    const raw = String(line || '');
    if (!raw.trim()) return '';
    let cleaned = raw.replace(ANSI_ESCAPE_RE, '');
    cleaned = cleaned.replace(/\u001b/g, '');
    cleaned = cleaned.replace(LEADING_RELAY_PREFIX_RE, '');
    cleaned = cleaned.replace(/^\[(info|warn|warning|error|debug)\]\s*/i, '');
    cleaned = cleaned.replace(/^\[(jobexecutor|runner|relay)\]\s*/i, '');
    cleaned = cleaned.replace(/\s+/g, ' ').trim();
    return cleaned;
};

const humanizeExecutionLogLine = (line: string) => {
    const cleaned = normalizeExecutionLogLine(line);
    if (!cleaned) return '';
    if (AGENTIC_WORKFLOW_STEP_RE.test(cleaned)) return '';
    if (/^(task_start|task_end|step_start|step_end)\b/i.test(cleaned)) return '';
    if (ARTIFACT_LINE_RE.test(cleaned)) return cleaned;
    if (/^Executed:\s*\d+/i.test(cleaned)) {
        const count = cleaned.match(/^Executed:\s*(\d+)/i)?.[1] || '0';
        return `Executed ${count} planned step${count === '1' ? '' : 's'}.`;
    }
    if (/^Result:\s*/i.test(cleaned)) {
        const value = cleaned.replace(/^Result:\s*/i, '').trim().toLowerCase();
        if (value === 'success') return 'Execution finished successfully.';
        if (value === 'failed') return 'Execution finished with failure.';
        if (value === 'cancelled') return 'Execution was cancelled.';
        return `Execution result: ${cleaned.replace(/^Result:\s*/i, '').trim()}.`;
    }
    if (/^Execution Plan\b/i.test(cleaned)) {
        const detail = cleaned.replace(/^Execution Plan\b/i, '').trim();
        return detail ? `Prepared execution plan ${detail}.` : 'Prepared execution plan.';
    }
    if (/^Step\s+\d+/i.test(cleaned)) {
        const match = cleaned.match(/^Step\s+(\d+)\s*(.*)$/i);
        const index = match?.[1] || '?';
        const body = String(match?.[2] || '').replace(/^[:\-]+/, '').trim();
        if (!body) return `Step ${index}.`;
        if (/\bcoding-agent\b/i.test(body)) return `Step ${index}: Run coding agent task.`;
        if (/^git\b/i.test(body)) return `Step ${index}: Run ${body}.`;
        return `Step ${index}: ${body}.`;
    }
    if (/^(Error|ERROR)\b/.test(cleaned)) return cleaned.replace(/^ERROR\b/, 'Error');
    return cleaned;
};

const isMarkdownArtifactUrl = (value: string) => {
    const text = String(value || '').trim();
    if (!text) return false;
    if (MARKDOWN_URL_RE.test(text)) return true;
    try {
        const parsed = new URL(text, window.location.origin);
        const key = decodeURIComponent(parsed.searchParams.get('key') || '');
        if (MARKDOWN_URL_RE.test(key)) return true;
        const pathname = decodeURIComponent(parsed.pathname || '');
        if (MARKDOWN_URL_RE.test(pathname)) return true;
    } catch {
        // Ignore parse errors and fallback to direct text checks only.
    }
    try {
        const decoded = decodeURIComponent(text);
        return MARKDOWN_URL_RE.test(decoded);
    } catch {
        return false;
    }
};

const renderLineWithLinks = (line: string) => {
    const parts = String(line || '').split(URL_REGEX);
    return parts.map((part, index) => {
        if (!/^https?:\/\/[^\s]+$/.test(part)) {
            if (/^\/api\/oss\/proxy\?/.test(part) || /^\/api\//.test(part)) {
                const proxied = buildInlineOssPreviewUrl(part);
                return (
                    <a
                        key={`api-${index}`}
                        href={proxied}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-600 underline hover:text-blue-700"
                        onClick={(event) => event.stopPropagation()}
                    >
                        {part}
                    </a>
                );
            }
            return <React.Fragment key={`txt-${index}`}>{part}</React.Fragment>;
        }
        const proxied = buildInlineOssPreviewUrl(part);
        return (
            <a
                key={`url-${index}`}
                href={proxied}
                target="_blank"
                rel="noreferrer"
                className="text-blue-600 underline hover:text-blue-700"
                onClick={(event) => event.stopPropagation()}
            >
                {part}
            </a>
        );
    });
};

const extractFirstUrl = (text: string) => {
    const matched = String(text || '').match(ARTIFACT_URL_RE);
    return matched ? matched[0] : '';
};

const renderExecutionLogLine = (
    line: string,
    onOpenMarkdownPreview: (url: string, title?: string) => void
) => {
    const friendlyLine = humanizeExecutionLogLine(line);
    if (!friendlyLine) return null;
    const artifactMatch = String(friendlyLine || '').match(ARTIFACT_LINE_RE);
    if (!artifactMatch) return renderLineWithLinks(friendlyLine);
    const artifactBody = String(artifactMatch[1] || '').trim();
    const artifactUrl = extractFirstUrl(artifactBody);
    const proxiedArtifactUrl = artifactUrl ? buildInlineOssPreviewUrl(artifactUrl) : '';
    const isMarkdownArtifact = isMarkdownArtifactUrl(proxiedArtifactUrl) || isMarkdownArtifactUrl(artifactUrl);
    return (
        <span className="inline-flex items-center gap-2 text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-2 py-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                Artifact:
            </span>
            <span className="break-all">
                {isMarkdownArtifact ? artifactBody : renderLineWithLinks(artifactBody)}
            </span>
            {artifactUrl ? (
                isMarkdownArtifact ? (
                    <button
                        type="button"
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-amber-800 bg-amber-100 hover:bg-amber-200 transition-colors"
                        onClick={(event) => {
                            event.stopPropagation();
                            onOpenMarkdownPreview(proxiedArtifactUrl, 'Artifact Markdown Preview');
                        }}
                    >
                        <ExternalLink size={11} />
                        Open Artifact
                    </button>
                ) : (
                    <a
                        href={proxiedArtifactUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-amber-800 bg-amber-100 hover:bg-amber-200 transition-colors"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <ExternalLink size={11} />
                        Open Artifact
                    </a>
                )
            ) : null}
        </span>
    );
};

type ParsedExecutionLogItem =
    | { type: 'tool'; title: string; lines: string[] }
    | { type: 'line'; line: string };

const parseExecutionLogItems = (runningLog: string) => {
    const rawLines = String(runningLog || '').split('\n');
    const items: ParsedExecutionLogItem[] = [];
    let currentToolItem: ParsedExecutionLogItem | null = null;
    rawLines.forEach((line) => {
        const cleaned = normalizeExecutionLogLine(line);
        const friendly = humanizeExecutionLogLine(cleaned);
        if (!friendly) return;

        const isToolHeader = TOOL_HEADER_RE.test(friendly);
        if (isToolHeader) {
            if (currentToolItem && currentToolItem.type === 'tool') {
                items.push(currentToolItem);
            }
            currentToolItem = {
                type: 'tool',
                title: friendly,
                lines: []
            };
            return;
        }

        if (currentToolItem && currentToolItem.type === 'tool') {
            currentToolItem.lines.push(friendly);
            return;
        }

        items.push({ type: 'line', line: friendly });
    });

    if (currentToolItem && currentToolItem.type === 'tool') {
        items.push(currentToolItem);
    }
    return items;
};

const isJsonLikeLine = (line: string) => {
    const text = String(line || '').trim();
    return text.startsWith('{') || text.startsWith('[') || text.startsWith('}') || text.startsWith(']');
};

interface ExecutionParsedLogProps {
    execution: AgenticWorkspaceExecution;
    onOpenMarkdownPreview: (url: string, title?: string) => void;
}

const buildAssistantMessage = (content: string): Message => ({
    role: 'assistant',
    content: String(content || '').trim() || ' '
});

export const ExecutionParsedLog: React.FC<ExecutionParsedLogProps> = ({ execution, onOpenMarkdownPreview }) => {
    const { t } = useLanguage();
    const tr = (key: string, fallback: string) => {
        const value = t(key);
        return value && value !== key ? value : fallback;
    };
    const items = parseExecutionLogItems(execution.runningLog || '');
    return (
        <>
            {items.map((item, index) => {
                if (item.type === 'line') {
                    const rendered = renderExecutionLogLine(item.line, onOpenMarkdownPreview);
                    if (!rendered) return null;
                    return (
                        <AiChatbotMessageBubble
                            key={`line-${index}`}
                            message={buildAssistantMessage(item.line)}
                            cliAssistantMode={false}
                            contentRenderer={() => (
                                <div className="whitespace-pre-wrap break-words">{rendered}</div>
                            )}
                        />
                    );
                }

                const [firstResultLine, ...restLines] = item.lines;
                const hasResultHeader = TOOL_RESULT_RE.test(String(firstResultLine || ''));
                const firstResultText = hasResultHeader
                    ? String(firstResultLine || '').replace(TOOL_RESULT_RE, '$1 result: $2')
                    : '';
                const detailLines = hasResultHeader ? restLines : item.lines;
                const codeLikeLines = detailLines.filter((line) => isJsonLikeLine(line) || /^\s*["'}\],]/.test(line));
                const textLines = detailLines.filter((line) => !codeLikeLines.includes(line));

                return (
                    <AiChatbotMessageBubble
                        key={`tool-${index}`}
                        message={buildAssistantMessage(`${item.title}\n${detailLines.join('\n')}`)}
                        cliAssistantMode={false}
                        contentRenderer={() => (
                            <details className="rounded-xl border border-gray-200 bg-gray-50 overflow-hidden group" open>
                                <summary className="cursor-pointer select-none list-none px-3 py-2.5 hover:bg-gray-100 transition-colors">
                                    <div className="flex items-center gap-2">
                                        <ChevronRight size={13} className="text-gray-400 group-open:hidden shrink-0" />
                                        <ChevronDown size={13} className="text-gray-400 hidden group-open:block shrink-0" />
                                        <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{tr('agenticworkspace.executionLogRenderer.toolLabel', 'Tool')}</span>
                                        <span className="text-sm font-medium text-gray-700">{item.title}</span>
                                    </div>
                                </summary>
                                <div className="px-3 pb-3 space-y-2">
                                    {firstResultText ? (
                                        <div className="rounded-md border border-gray-200 bg-white px-2.5 py-1.5 text-xs text-gray-600 whitespace-pre-wrap break-words">
                                            {firstResultText}
                                        </div>
                                    ) : null}
                                    {textLines.map((line, textIndex) => {
                                        const rendered = renderExecutionLogLine(line, onOpenMarkdownPreview);
                                        if (!rendered) return null;
                                        return (
                                            <div
                                                key={`tool-text-${index}-${textIndex}`}
                                                className="rounded-md border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-700 whitespace-pre-wrap break-words leading-6"
                                            >
                                                {rendered}
                                            </div>
                                        );
                                    })}
                                    {codeLikeLines.length > 0 ? (
                                        <pre className="rounded-md border border-gray-200 bg-white px-3 py-2 text-xs text-gray-700 overflow-x-auto whitespace-pre-wrap break-words">
                                            {codeLikeLines.join('\n')}
                                        </pre>
                                    ) : null}
                                </div>
                            </details>
                        )}
                    />
                );
            })}
        </>
    );
};

interface ExecutionStructuredProgressRowsProps {
    execution: AgenticWorkspaceExecution;
    className?: string;
}

export const ExecutionStructuredProgressRows: React.FC<ExecutionStructuredProgressRowsProps> = ({ execution, className = 'space-y-2 mb-2' }) => {
    const rowsRaw = Array.isArray(execution.progressRows) ? execution.progressRows : [];
    const seen = new Set<string>();
    const rows = [...rowsRaw]
        .sort((a, b) => {
            const ai = Number.isFinite(Number(a?.index)) ? Number(a.index) : Number.MAX_SAFE_INTEGER;
            const bi = Number.isFinite(Number(b?.index)) ? Number(b.index) : Number.MAX_SAFE_INTEGER;
            if (ai !== bi) return ai - bi;
            return Number(a?.step || 0) - Number(b?.step || 0);
        })
        .filter((row) => {
            const key = `${Number(row?.step || 0)}|${String(row?.message || '').trim()}`;
            if (!key || seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    if (rows.length === 0) return null;
    return (
        <div className={className}>
            {rows.map((row, index) => (
                <AiChatbotMessageBubble
                    key={`${row.step}-${row.total}-${row.index}-${index}`}
                    message={buildAssistantMessage(row.message)}
                    cliAssistantMode={false}
                    contentRenderer={() => (
                        <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2">
                            <div className="text-[11px] font-semibold uppercase tracking-wide text-blue-600">
                                Progress {row.step}/{row.total}
                            </div>
                            <div className="mt-1 text-sm leading-6 text-blue-900 whitespace-pre-wrap break-words">
                                {row.message}
                            </div>
                        </div>
                    )}
                />
            ))}
        </div>
    );
};
