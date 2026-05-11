import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronRight, ChevronDown, ExternalLink, File as FileIcon, FileText, Folder, Loader2, Maximize2, Minimize2, RefreshCw } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useLanguage } from '../../contexts/useLanguage';
import { timeAgo } from '../../utils/dateFormatters';
import { buildInlineOssPreviewUrl } from '../../utils/previewEncryptedFile';
import { AgenticWorkspaceExecution } from '../../types';
import { EXECUTION_STATUS_BADGE, capitalizeStatus } from './constants';
import { UiButton } from '../uicontrols';
import { resolveFilePreviewKind, resolveExtension } from '../uicontrols/FileUrlPreviewTrigger';

interface TaskArtifactsTabProps {
  executions: AgenticWorkspaceExecution[];
  onRefresh?: () => void;
}

interface ParsedArtifact {
  url: string;
  displayName: string;
  isMarkdown: boolean;
}

type InlinePreviewKind = 'markdown' | 'text' | 'pdf' | 'image' | 'office' | 'other';
type ColorizableTextExt = 'json' | 'js' | 'jsx' | 'ts' | 'tsx';

const ARTIFACT_LINE_RE = /^Artifact:\s*(.+)$/i;
const ARTIFACT_URL_RE = /(https?:\/\/[^\s]+|\/api\/[^\s]+)/i;
const MARKDOWN_URL_RE = /\.md(\b|$)/i;
const COLORIZE_EXTENSIONS = new Set<ColorizableTextExt>(['json', 'js', 'jsx', 'ts', 'tsx']);

const extractArtifactsFromLog = (runningLog: string): ParsedArtifact[] => {
  const lines = String(runningLog || '').split('\n');
  const artifacts: ParsedArtifact[] = [];
  const seenUrls = new Set<string>();

  for (const line of lines) {
    const cleaned = line.replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, '').trim();
    const match = cleaned.match(ARTIFACT_LINE_RE);
    if (!match) continue;

    const body = String(match[1] || '').trim();
    const urlMatch = body.match(ARTIFACT_URL_RE);
    if (!urlMatch) continue;

    const url = urlMatch[0];
    if (seenUrls.has(url)) continue;
    seenUrls.add(url);

    let displayName = 'Artifact';
    try {
      const parsed = new URL(url, window.location.origin);
      const key = decodeURIComponent(parsed.searchParams.get('key') || '');
      if (key) {
        const filename = key.split('/').pop() || key;
        displayName = filename;
      } else {
        const pathname = decodeURIComponent(parsed.pathname || '');
        const filename = pathname.split('/').pop() || pathname;
        displayName = filename || 'Artifact';
      }
    } catch {
      displayName = url.split('/').pop() || 'Artifact';
    }

    const isMarkdown = MARKDOWN_URL_RE.test(url) || MARKDOWN_URL_RE.test(displayName);
    artifacts.push({ url, displayName, isMarkdown });
  }

  return artifacts;
};

const resolveInlinePreviewKind = (artifact: ParsedArtifact): InlinePreviewKind => {
  if (artifact.isMarkdown) return 'markdown';
  const kind = resolveFilePreviewKind(artifact.displayName, artifact.url);
  if (kind === 'text') return 'text';
  if (kind === 'pdf') return 'pdf';
  if (kind === 'image') return 'image';
  if (kind === 'office') return 'office';
  return 'other';
};

const TOKEN_RE = /\/\/.*$|\/\*.*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b(?:true|false|null|undefined)\b|[{}\[\]():,]/g;

const renderHighlightedLine = (line: string, ext: ColorizableTextExt): React.ReactNode[] => {
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let index = 0;

  for (const match of line.matchAll(TOKEN_RE)) {
    const token = match[0];
    const start = match.index ?? 0;
    const end = start + token.length;

    if (start > cursor) {
      nodes.push(<span key={`plain-${index}-${cursor}`} className="text-gray-100">{line.slice(cursor, start)}</span>);
    }

    let tokenClass = 'text-gray-300';
    if (/^\/\//.test(token) || /^\/\*/.test(token)) {
      tokenClass = 'text-gray-500';
    } else if (/^["'`]/.test(token)) {
      if (ext === 'json' && line.slice(end).trimStart().startsWith(':')) {
        tokenClass = 'text-cyan-300';
      } else {
        tokenClass = 'text-emerald-300';
      }
    } else if (/^\d/.test(token)) {
      tokenClass = 'text-amber-300';
    } else if (/^(true|false|null|undefined)$/.test(token)) {
      tokenClass = 'text-violet-300';
    } else if (/^[{}\[\]():,]$/.test(token)) {
      tokenClass = 'text-gray-400';
    }

    nodes.push(<span key={`tok-${index}-${start}`} className={tokenClass}>{token}</span>);
    cursor = end;
    index += 1;
  }

  if (cursor < line.length) {
    nodes.push(<span key={`tail-${cursor}`} className="text-gray-100">{line.slice(cursor)}</span>);
  }

  if (nodes.length === 0) {
    nodes.push(<span key="empty" className="text-gray-100" />);
  }
  return nodes;
};

const renderHighlightedText = (content: string, ext: ColorizableTextExt): React.ReactNode => {
  const lines = String(content || '').split('\n');
  return lines.map((line, lineIndex) => (
    <React.Fragment key={`line-${lineIndex}`}>
      {renderHighlightedLine(line, ext)}
      {lineIndex < lines.length - 1 ? '\n' : null}
    </React.Fragment>
  ));
};

interface ExecutionWithArtifacts {
  execution: AgenticWorkspaceExecution;
  artifacts: ParsedArtifact[];
}

const TaskArtifactsTab: React.FC<TaskArtifactsTabProps> = ({
  executions,
  onRefresh,
}) => {
  const { t } = useLanguage();
  const tr = (key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  };

  const [expandedExecutions, setExpandedExecutions] = useState<Set<string>>(new Set());
  const [selectedArtifact, setSelectedArtifact] = useState<{ executionId: string; artifact: ParsedArtifact } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [markdownContent, setMarkdownContent] = useState('');
  const [textContent, setTextContent] = useState('');
  const [imageFit, setImageFit] = useState<'contain' | 'cover'>('contain');
  const [pdfToolbar, setPdfToolbar] = useState(true);
  const [pdfFitMode, setPdfFitMode] = useState<'width' | 'page'>('width');
  const [previewFullscreen, setPreviewFullscreen] = useState(false);

  const executionsWithArtifacts = useMemo<ExecutionWithArtifacts[]>(() => {
    return executions
      .map((exec) => ({
        execution: exec,
        artifacts: extractArtifactsFromLog(exec.runningLog || ''),
      }))
      .filter((item) => item.artifacts.length > 0)
      .sort((a, b) => {
        const dateA = new Date(a.execution.startedAt || a.execution.createdAt || 0).getTime();
        const dateB = new Date(b.execution.startedAt || b.execution.createdAt || 0).getTime();
        return dateB - dateA;
      });
  }, [executions]);

  const totalArtifacts = useMemo(() => {
    return executionsWithArtifacts.reduce((sum, item) => sum + item.artifacts.length, 0);
  }, [executionsWithArtifacts]);

  useEffect(() => {
    if (executionsWithArtifacts.length > 0 && expandedExecutions.size === 0) {
      setExpandedExecutions(new Set([executionsWithArtifacts[0].execution.id]));
    }
  }, [executionsWithArtifacts]);

  const handleToggleExecution = useCallback((executionId: string) => {
    setExpandedExecutions((prev) => {
      const next = new Set(prev);
      if (next.has(executionId)) {
        next.delete(executionId);
      } else {
        next.add(executionId);
      }
      return next;
    });
  }, []);

  const handleArtifactClick = useCallback((executionId: string, artifact: ParsedArtifact) => {
    setSelectedArtifact({ executionId, artifact });
    setImageFit('contain');
    setPdfToolbar(true);
    setPdfFitMode('width');
  }, []);

  const selectedPreviewKind = useMemo<InlinePreviewKind>(() => {
    if (!selectedArtifact) return 'other';
    return resolveInlinePreviewKind(selectedArtifact.artifact);
  }, [selectedArtifact]);

  const selectedInlineUrl = useMemo(() => {
    if (!selectedArtifact) return '';
    return buildInlineOssPreviewUrl(selectedArtifact.artifact.url, selectedArtifact.artifact.displayName);
  }, [selectedArtifact]);

  const selectedTextExtension = useMemo(() => {
    if (!selectedArtifact) return '';
    return resolveExtension(selectedArtifact.artifact.displayName, selectedArtifact.artifact.url);
  }, [selectedArtifact]);

  const shouldColorizeText = useMemo(
    () => COLORIZE_EXTENSIONS.has(selectedTextExtension as ColorizableTextExt),
    [selectedTextExtension]
  );

  const selectedPdfUrl = useMemo(() => {
    if (selectedPreviewKind !== 'pdf' || !selectedInlineUrl) return '';
    const view = pdfFitMode === 'width' ? 'FitH' : 'Fit';
    const toolbar = pdfToolbar ? '1' : '0';
    return `${selectedInlineUrl}#toolbar=${toolbar}&navpanes=0&view=${view}`;
  }, [selectedPreviewKind, selectedInlineUrl, pdfFitMode, pdfToolbar]);

  useEffect(() => {
    if (!selectedArtifact) {
      setPreviewLoading(false);
      setPreviewError(null);
      setMarkdownContent('');
      setTextContent('');
      setPreviewFullscreen(false);
      return;
    }
    setPreviewLoading(true);
    setPreviewError(null);
    setMarkdownContent('');
    setTextContent('');
  }, [selectedArtifact]);

  useEffect(() => {
    if (!previewFullscreen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewFullscreen]);

  useEffect(() => {
    if (!selectedArtifact || (selectedPreviewKind !== 'markdown' && selectedPreviewKind !== 'text')) return;
    let cancelled = false;
    void fetch(selectedInlineUrl, { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(
            tr('agenticworkspace.taskDetail.artifacts.loadFileFailedWithCode', 'Failed to load file ({code})')
              .replace('{code}', String(response.status))
          );
        }
        const text = await response.text();
        if (cancelled) return;
        const raw = String(text || '');
        if (selectedPreviewKind === 'markdown') {
          setMarkdownContent(raw);
        } else {
          const ext = resolveExtension(selectedArtifact.artifact.displayName, selectedArtifact.artifact.url);
          if (ext === 'json') {
            try {
              const parsed = JSON.parse(raw);
              setTextContent(JSON.stringify(parsed, null, 2));
            } catch {
              setTextContent(raw);
            }
          } else {
            setTextContent(raw);
          }
        }
        setPreviewLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setPreviewError(String((err as { message?: string })?.message || tr('agenticworkspace.taskDetail.artifacts.loadFileFailed', 'Failed to load file')));
        setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedArtifact, selectedPreviewKind, selectedInlineUrl]);

  const handleOpenArtifact = useCallback((artifact: ParsedArtifact) => {
    const proxiedUrl = buildInlineOssPreviewUrl(artifact.url);
    window.open(proxiedUrl, '_blank', 'noopener,noreferrer');
  }, []);

  if (executionsWithArtifacts.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full py-12 text-center">
        <FileText size={32} className="text-gray-200 mb-3" />
        <p className="text-sm text-gray-400">
          {tr('agenticworkspace.taskDetail.artifacts.empty', 'No artifacts generated yet.')}
        </p>
        <p className="text-xs text-gray-400 mt-1">
          {tr('agenticworkspace.taskDetail.artifacts.emptyHint', 'Artifacts will appear here after executions complete.')}
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      {/* Left: Execution catalog */}
      <div className="w-64 shrink-0 border-r border-gray-200 flex flex-col min-h-0">
        <div className="flex items-center justify-between px-2 py-1 border-b border-gray-200 bg-gray-50">
          <span className="text-[11px] font-medium text-gray-600">
            {tr('agenticworkspace.taskDetail.artifacts.catalog', 'Workspace')}
          </span>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-gray-400">
              {tr('agenticworkspace.taskDetail.artifacts.fileCount', '{count} files').replace('{count}', String(totalArtifacts))}
            </span>
            {onRefresh && (
              <UiButton
                onClick={onRefresh}
                className="p-1 text-gray-500 hover:text-gray-700"
                title={tr('agenticworkspace.taskDetail.artifacts.refresh', 'Refresh')}
              >
                <RefreshCw size={12} />
              </UiButton>
            )}
          </div>
        </div>
        <div className="flex-1 overflow-auto">
          <ul className="py-1">
            {executionsWithArtifacts.map((item) => {
              const isExpanded = expandedExecutions.has(item.execution.id);
              const execDate = item.execution.startedAt || item.execution.createdAt;
              return (
                <React.Fragment key={item.execution.id}>
                  <li>
                    <UiButton
                      onClick={() => handleToggleExecution(item.execution.id)}
                      className="flex items-center gap-1 w-full text-left text-xs py-1.5 px-2 hover:bg-gray-50"
                    >
                      {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      <Folder size={12} className="text-blue-500 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className={`text-[10px] font-medium px-1 py-0.5 rounded ${EXECUTION_STATUS_BADGE[item.execution.status] || 'bg-gray-100 text-gray-500'}`}>
                            {capitalizeStatus(item.execution.status)}
                          </span>
                          <span className="text-[10px] text-gray-400 truncate">
                            {execDate ? timeAgo(execDate) : '—'}
                          </span>
                        </div>
                      </div>
                      <span className="text-[10px] text-gray-400 shrink-0">
                        {item.artifacts.length}
                      </span>
                    </UiButton>
                  </li>
                  {isExpanded && item.artifacts.map((artifact, idx) => {
                    const isSelected =
                      selectedArtifact?.executionId === item.execution.id &&
                      selectedArtifact?.artifact.url === artifact.url;
                    return (
                      <li key={`${item.execution.id}-${idx}`}>
                        <UiButton
                          onClick={() => handleArtifactClick(item.execution.id, artifact)}
                          className={`flex items-center gap-1 w-full text-left text-xs py-1 hover:bg-gray-50 ${
                            isSelected ? 'bg-blue-50 text-blue-700' : ''
                          }`}
                          style={{ paddingLeft: '32px' }}
                        >
                          <FileIcon size={12} className="text-gray-500 shrink-0" />
                          <span className="truncate flex-1">{artifact.displayName}</span>
                          {artifact.isMarkdown && (
                            <span className="text-[10px] text-gray-400 shrink-0">
                              {tr('agenticworkspace.taskDetail.artifacts.markdownShort', 'MD')}
                            </span>
                          )}
                        </UiButton>
                      </li>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </ul>
        </div>
      </div>

      {/* Right: Artifact preview */}
      <div
        className={previewFullscreen
          ? 'fixed inset-0 z-[90] bg-white min-h-0 flex flex-col overflow-hidden'
          : 'flex-1 min-w-0 min-h-[720px] flex flex-col overflow-hidden'}
      >
        {selectedArtifact ? (
          <>
            <div className="px-3 py-2 border-b border-gray-200 bg-gray-50 flex items-center justify-between">
              <span className="text-[11px] font-mono text-gray-600 truncate">
                {selectedArtifact.artifact.displayName}
              </span>
              <div className="flex items-center gap-2">
                {selectedPreviewKind === 'image' && (
                  <div className="inline-flex items-center rounded border border-gray-200 bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => setImageFit('contain')}
                      className={`px-2 py-1 text-[11px] rounded ${imageFit === 'contain' ? 'bg-indigo-100 text-indigo-700' : 'text-gray-600 hover:bg-gray-100'}`}
                    >
                      {tr('agenticworkspace.taskDetail.artifacts.fit', 'Fit')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setImageFit('cover')}
                      className={`px-2 py-1 text-[11px] rounded ${imageFit === 'cover' ? 'bg-indigo-100 text-indigo-700' : 'text-gray-600 hover:bg-gray-100'}`}
                    >
                      {tr('agenticworkspace.taskDetail.artifacts.fill', 'Fill')}
                    </button>
                  </div>
                )}
                {selectedPreviewKind === 'pdf' && (
                  <div className="inline-flex items-center gap-1">
                    <div className="inline-flex items-center rounded border border-gray-200 bg-white p-0.5">
                      <button
                        type="button"
                        onClick={() => setPdfFitMode('width')}
                        className={`px-2 py-1 text-[11px] rounded ${pdfFitMode === 'width' ? 'bg-indigo-100 text-indigo-700' : 'text-gray-600 hover:bg-gray-100'}`}
                      >
                        {tr('agenticworkspace.taskDetail.artifacts.fitWidth', 'Fit Width')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPdfFitMode('page')}
                        className={`px-2 py-1 text-[11px] rounded ${pdfFitMode === 'page' ? 'bg-indigo-100 text-indigo-700' : 'text-gray-600 hover:bg-gray-100'}`}
                      >
                        {tr('agenticworkspace.taskDetail.artifacts.fitPage', 'Fit Page')}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPdfToolbar((prev) => !prev)}
                      className="px-2 py-1 text-[11px] rounded border border-gray-200 bg-white text-gray-600 hover:bg-gray-100"
                    >
                      {pdfToolbar
                        ? tr('agenticworkspace.taskDetail.artifacts.hideToolbar', 'Hide Toolbar')
                        : tr('agenticworkspace.taskDetail.artifacts.showToolbar', 'Show Toolbar')}
                    </button>
                  </div>
                )}
                <UiButton
                  onClick={() => handleOpenArtifact(selectedArtifact.artifact)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 rounded"
                >
                  <ExternalLink size={12} />
                  {tr('agenticworkspace.taskDetail.artifacts.download', 'Download')}
                </UiButton>
                <UiButton
                  onClick={() => setPreviewFullscreen((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded"
                >
                  {previewFullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                  {previewFullscreen
                    ? tr('agenticworkspace.taskDetail.artifacts.exitFullscreen', 'Exit Fullscreen')
                    : tr('agenticworkspace.taskDetail.artifacts.fullscreen', 'Fullscreen')}
                </UiButton>
              </div>
            </div>
            <div className="flex-1 min-h-0 relative bg-gray-50 overflow-hidden">
              {selectedPreviewKind === 'markdown' ? (
                <div className="absolute inset-0 overflow-auto border-t border-gray-100 bg-white">
                  {!previewLoading && !previewError && (
                    <article className="mx-auto max-w-4xl p-6 text-sm text-gray-800 leading-7 [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-gray-900 [&_h1]:mb-3 [&_h1]:mt-6 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-gray-900 [&_h2]:mb-2 [&_h2]:mt-5 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-gray-900 [&_h3]:mb-2 [&_h3]:mt-4 [&_p]:my-2 [&_ul]:list-disc [&_ul]:my-2 [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:my-2 [&_ol]:pl-6 [&_li]:my-1 [&_a]:text-blue-600 [&_a]:underline [&_a:hover]:text-blue-700 [&_blockquote]:border-l-4 [&_blockquote]:border-gray-300 [&_blockquote]:pl-3 [&_blockquote]:text-gray-600 [&_hr]:my-5 [&_hr]:border-gray-200 [&_table]:w-full [&_table]:border-collapse [&_table]:text-left [&_th]:border [&_th]:border-gray-200 [&_th]:bg-gray-50 [&_th]:px-3 [&_th]:py-2 [&_th]:font-semibold [&_td]:border [&_td]:border-gray-200 [&_td]:px-3 [&_td]:py-2 [&_code]:rounded [&_code]:bg-gray-100 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[13px] [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-gray-200 [&_pre]:bg-gray-950 [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-gray-100">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {markdownContent}
                      </ReactMarkdown>
                    </article>
                  )}
                </div>
              ) : selectedPreviewKind === 'text' ? (
                <div className="absolute inset-0 overflow-auto border-t border-gray-100 bg-gray-950">
                  {!previewLoading && !previewError && (
                    <pre className="m-0 p-4 text-[12px] leading-5 font-mono whitespace-pre-wrap break-words text-gray-100">
                      {shouldColorizeText
                        ? renderHighlightedText(textContent, selectedTextExtension as ColorizableTextExt)
                        : textContent}
                    </pre>
                  )}
                </div>
              ) : selectedPreviewKind === 'image' ? (
                <div className="absolute inset-0 bg-gray-900/95 flex items-center justify-center overflow-hidden">
                  <img
                    src={selectedInlineUrl}
                    alt={selectedArtifact.artifact.displayName}
                    className={`w-full h-full ${imageFit === 'contain' ? 'object-contain' : 'object-cover'}`}
                    onLoad={() => setPreviewLoading(false)}
                    onError={() => {
                      setPreviewLoading(false);
                      setPreviewError(tr('agenticworkspace.taskDetail.artifacts.previewFailed', 'Preview failed to load.'));
                    }}
                  />
                </div>
              ) : (
                <iframe
                  key={selectedArtifact.artifact.url}
                  src={selectedPreviewKind === 'pdf' ? selectedPdfUrl : selectedInlineUrl}
                  title={selectedArtifact.artifact.displayName}
                  className="absolute inset-0 w-full h-full border-0 bg-white"
                  onLoad={() => setPreviewLoading(false)}
                  onError={() => {
                    setPreviewLoading(false);
                    setPreviewError(tr('agenticworkspace.taskDetail.artifacts.previewFailed', 'Preview failed to load.'));
                  }}
                />
              )}
              {previewLoading && (
                <div className="absolute inset-0 flex items-center justify-center bg-white/85 text-sm text-gray-500">
                  <Loader2 size={16} className="animate-spin mr-2" />
                  {tr('agenticworkspace.taskDetail.artifacts.loadingPreview', 'Loading preview...')}
                </div>
              )}
              {previewError && !previewLoading && (
                <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
                  <div className="max-w-sm">
                    <p className="text-sm text-red-600 mb-3">{previewError}</p>
                    <UiButton
                      onClick={() => handleOpenArtifact(selectedArtifact.artifact)}
                      className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-md hover:bg-indigo-700"
                    >
                      <ExternalLink size={12} />
                      {tr('agenticworkspace.taskDetail.artifacts.openInNewTab', 'Open in new tab')}
                    </UiButton>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="flex items-center justify-center h-full text-sm text-gray-400">
            {tr('agenticworkspace.taskDetail.artifacts.selectFile', 'Select a file to preview')}
          </div>
        )}
      </div>

    </div>
  );
};

export default TaskArtifactsTab;
