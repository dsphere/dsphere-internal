import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { UiButton } from '../uicontrols';
import { useLanguage } from '../../contexts/useLanguage';
import { interpolateLocale } from '../../utils/interpolateLocale';
import type { OrchestratorArtifact } from './types';

/**
 * TaskArtifactPreview — tabbed viewer for a task's ao_artifacts. Markdown-ish
 * artifact contents are fetched on-demand from the artifact `uri` and rendered
 * as plain text (no markdown library — Task 8 / SP3 may add one).
 *
 * SP1 contract note: ao_artifacts row exposes `uri` (string|null) and
 * `inline_text` — the SP1 schema does NOT have a `storage_url` field. The
 * plan docs called it `storage_url`; we resolve to `uri` here, falling back
 * to inline_text when present.
 */

interface TaskArtifactPreviewProps {
  taskId: string;
  artifacts: OrchestratorArtifact[];
  isLoading?: boolean;
}

const RENDERABLE_KINDS = new Set<string>(['prd_md', 'arch_md', 'summary']);

interface FetchState {
  status: 'idle' | 'loading' | 'success' | 'error';
  text: string;
  error?: string;
}

const TaskArtifactPreview: React.FC<TaskArtifactPreviewProps> = ({ taskId, artifacts, isLoading = false }) => {
  const { t } = useLanguage();
  void taskId; // reserved for future per-task affordances; not needed for current rendering
  const [activeId, setActiveId] = useState<string | null>(null);
  const [fetchState, setFetchState] = useState<FetchState>({ status: 'idle', text: '' });
  const [reloadKey, setReloadKey] = useState(0);

  // Auto-pick first artifact when the list arrives or active id no longer exists.
  useEffect(() => {
    if (artifacts.length === 0) {
      setActiveId(null);
      return;
    }
    if (!activeId || !artifacts.some((a) => a.id === activeId)) {
      setActiveId(artifacts[0].id);
    }
  }, [artifacts, activeId]);

  const activeArtifact = useMemo(
    () => artifacts.find((a) => a.id === activeId) ?? null,
    [artifacts, activeId],
  );

  const kindLabel = useCallback(
    (kind: string) => {
      const k = String(kind);
      if (k === 'prd_md') return t('dsphere.orchestrator.artifact.kindPrd');
      if (k === 'arch_md') return t('dsphere.orchestrator.artifact.kindArch');
      if (k === 'summary') return t('dsphere.orchestrator.artifact.kindSummary');
      if (k === 'raw_log') return t('dsphere.orchestrator.artifact.kindLog');
      if (k === 'other') return t('dsphere.orchestrator.artifact.kindOther');
      return k;
    },
    [t],
  );

  // Fetch contents for renderable kinds.
  useEffect(() => {
    if (!activeArtifact) {
      setFetchState({ status: 'idle', text: '' });
      return;
    }
    const kind = activeArtifact.artifact_type;
    if (!RENDERABLE_KINDS.has(String(kind))) {
      setFetchState({ status: 'idle', text: '' });
      return;
    }
    // Prefer inline_text if the server already has it (avoids extra fetch).
    if (activeArtifact.inline_text) {
      setFetchState({ status: 'success', text: activeArtifact.inline_text });
      return;
    }
    if (!activeArtifact.uri) {
      setFetchState({ status: 'error', text: '', error: t('dsphere.orchestrator.artifact.noUri') });
      return;
    }

    let cancelled = false;
    setFetchState({ status: 'loading', text: '' });
    (async () => {
      try {
        const response = await fetch(activeArtifact.uri as string, { credentials: 'include' });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const body = await response.text();
        if (!cancelled) setFetchState({ status: 'success', text: body });
      } catch (err) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : String(err);
        setFetchState({ status: 'error', text: '', error: message });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeArtifact, reloadKey, t]);

  if (isLoading && artifacts.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-sm text-gray-500">
        {t('dsphere.orchestrator.artifact.loadingList')}
      </div>
    );
  }

  if (artifacts.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-sm text-gray-400">
        {t('dsphere.orchestrator.artifact.none')}
      </div>
    );
  }

  const renderBody = () => {
    if (!activeArtifact) return null;
    const kind = String(activeArtifact.artifact_type);

    if (!RENDERABLE_KINDS.has(kind)) {
      // Non-renderable: show download link.
      return (
        <div className="p-4 text-sm text-gray-700">
          {activeArtifact.uri ? (
            <a
              href={activeArtifact.uri}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 hover:underline"
            >
              {interpolateLocale(t('dsphere.orchestrator.artifact.download'), { label: kindLabel(kind) })}
            </a>
          ) : (
            <span className="text-gray-400 italic">{t('dsphere.orchestrator.artifact.noDownloadUri')}</span>
          )}
        </div>
      );
    }

    if (fetchState.status === 'loading') {
      return <div className="p-4 text-sm text-gray-500">{t('dsphere.orchestrator.chat.loading')}</div>;
    }

    if (fetchState.status === 'error') {
      return (
        <div className="p-4 text-sm text-red-600 space-y-2">
          <div>
            {interpolateLocale(t('dsphere.orchestrator.artifact.loadFailed'), { error: fetchState.error || '' })}
          </div>
          <UiButton
            onClick={() => setReloadKey((n) => n + 1)}
            className="px-3 py-1 text-xs border border-red-200 rounded-md hover:bg-red-50"
          >
            {t('dsphere.orchestrator.artifact.retry')}
          </UiButton>
        </div>
      );
    }

    return (
      <pre className="p-4 text-xs font-mono text-gray-800 whitespace-pre-wrap break-words overflow-auto h-full">
        {fetchState.text}
      </pre>
    );
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-1 border-b border-gray-200 bg-gray-50 px-2 py-1 overflow-x-auto">
        {artifacts.map((artifact) => {
          const kind = String(artifact.artifact_type);
          const label = kindLabel(kind);
          const active = artifact.id === activeId;
          return (
            <UiButton
              key={artifact.id}
              onClick={() => setActiveId(artifact.id)}
              className={`px-3 py-1 text-xs rounded-t-md transition-colors ${
                active
                  ? 'bg-white border-x border-t border-gray-200 text-gray-900 font-medium -mb-px'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {label}
            </UiButton>
          );
        })}
      </div>
      <div className="flex-1 overflow-auto bg-white">{renderBody()}</div>
    </div>
  );
};

export default TaskArtifactPreview;
