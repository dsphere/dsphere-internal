import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronRight, ChevronDown, File as FileIcon, Folder, RefreshCw } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { interpolateLocale } from '../../utils/interpolateLocale';
import { UiButton } from '../uicontrols';
import type {
  ListWorkspaceFilesResponse,
  ReadWorkspaceFileResponse,
  WorkspaceFileEntry,
} from './types';

/**
 * Read-only workspace file browser for a dsphere task.
 *
 * Data path:
 *   - Directory listings via api.dsphereOrchestrator.listWorkspaceFiles.
 *     Lazily loaded per-path so large workspaces don't fan out on open.
 *   - File content via api.dsphereOrchestrator.readWorkspaceFile. Server
 *     already flags binary / truncated files; we render a placeholder for
 *     those.
 *
 * Not shown: .git, node_modules, .claude, .dsphere-run (server-side filter).
 */

interface TaskWorkspaceFilesProps {
  taskId: string;
}

interface DirNodeState {
  loaded: boolean;
  loading: boolean;
  expanded: boolean;
  entries: WorkspaceFileEntry[] | null;
  error: string | null;
  /** Set when API returns 409 workspace_not_ready — expected if files live only on the runner. */
  errorIsWorkspaceNotReady?: boolean;
}

function joinPath(dir: string, name: string): string {
  return dir === '' ? name : `${dir}/${name}`;
}

function formatSize(bytes: number | null): string {
  if (bytes == null) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function extractErrorMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err);
}

/** Legacy 409 from GET …/files (older API); listing now returns 200 + workspaceReady:false. */
function isWorkspaceNotReadyError(err: unknown): boolean {
  const e = err as { status?: number; data?: { error?: string; errorCode?: string } };
  if (e?.data?.errorCode === 'WORKSPACE_NOT_READY') return true;
  return e?.status === 409 && e?.data?.error === 'workspace_not_ready';
}

const TaskWorkspaceFiles: React.FC<TaskWorkspaceFilesProps> = ({ taskId }) => {
  const { t } = useLanguage();
  // Map keyed by directory path (root = ''). Each entry is the listing state.
  const [dirs, setDirs] = useState<Record<string, DirNodeState>>({});
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<ReadWorkspaceFileResponse | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const loadDir = useCallback(
    async (dir: string): Promise<void> => {
      setDirs((prev) => ({
        ...prev,
        [dir]: {
          ...(prev[dir] || { expanded: true, entries: null, error: null, loaded: false }),
          loading: true,
          expanded: true,
          error: null,
          errorIsWorkspaceNotReady: undefined,
        },
      }));
      try {
        const resp: ListWorkspaceFilesResponse = await api.dsphereOrchestrator.listWorkspaceFiles(
          taskId,
          dir,
        );
        if (resp.workspaceReady === false) {
          setDirs((prev) => ({
            ...prev,
            [dir]: {
              loaded: false,
              loading: false,
              expanded: true,
              entries: null,
              error: t('dsphere.orchestrator.files.workspaceNotOnServer'),
              errorIsWorkspaceNotReady: true,
            },
          }));
          return;
        }
        setDirs((prev) => ({
          ...prev,
          [dir]: {
            loaded: true,
            loading: false,
            expanded: true,
            entries: resp.entries,
            error: null,
          },
        }));
      } catch (err) {
        const errorIsWorkspaceNotReady = isWorkspaceNotReadyError(err);
        setDirs((prev) => ({
          ...prev,
          [dir]: {
            loaded: false,
            loading: false,
            expanded: true,
            entries: null,
            error: extractErrorMessage(err),
            errorIsWorkspaceNotReady,
          },
        }));
      }
    },
    [taskId, t],
  );

  // Reset state + load root on task change.
  useEffect(() => {
    setDirs({});
    setSelectedFile(null);
    setFileContent(null);
    setFileError(null);
    loadDir('');
  }, [taskId, loadDir]);

  const handleToggleDir = useCallback(
    (dir: string) => {
      const cur = dirs[dir];
      if (!cur || !cur.loaded) {
        loadDir(dir);
        return;
      }
      setDirs((prev) => ({
        ...prev,
        [dir]: { ...prev[dir], expanded: !prev[dir].expanded },
      }));
    },
    [dirs, loadDir],
  );

  const handleSelectFile = useCallback(
    async (filePath: string) => {
      setSelectedFile(filePath);
      setFileContent(null);
      setFileError(null);
      setFileLoading(true);
      try {
        const resp = await api.dsphereOrchestrator.readWorkspaceFile(taskId, filePath);
        setFileContent(resp);
      } catch (err) {
        setFileError(extractErrorMessage(err));
      } finally {
        setFileLoading(false);
      }
    },
    [taskId],
  );

  const handleRefresh = useCallback(() => {
    setDirs({});
    setSelectedFile(null);
    setFileContent(null);
    setFileError(null);
    loadDir('');
  }, [loadDir]);

  const rootState = dirs[''];

  const renderEntries = (dir: string, depth: number): React.ReactNode => {
    const state = dirs[dir];
    if (!state) return null;
    if (state.loading) {
      return (
        <li
          className="pl-6 py-1 text-[11px] text-gray-400 italic"
          style={{ paddingLeft: `${depth * 12 + 24}px` }}
        >
          {t('dsphere.orchestrator.files.loadingList')}
        </li>
      );
    }
    if (state.error) {
      const warn = Boolean(state.errorIsWorkspaceNotReady);
      return (
        <li
          className={`pl-6 py-1 text-[11px] ${warn ? 'text-amber-800' : 'text-red-500'}`}
          style={{ paddingLeft: `${depth * 12 + 24}px` }}
        >
          {state.error}
        </li>
      );
    }
    if (!state.entries || state.entries.length === 0) {
      return (
        <li
          className="pl-6 py-1 text-[11px] text-gray-400 italic"
          style={{ paddingLeft: `${depth * 12 + 24}px` }}
        >
          {t('dsphere.orchestrator.files.emptyDir')}
        </li>
      );
    }
    return state.entries.map((entry) => {
      const childPath = joinPath(dir, entry.name);
      if (entry.type === 'dir') {
        const childState = dirs[childPath];
        const expanded = Boolean(childState?.expanded);
        return (
          <React.Fragment key={childPath}>
            <li>
              <UiButton
                onClick={() => handleToggleDir(childPath)}
                className="flex items-center gap-1 w-full text-left text-xs py-1 hover:bg-gray-50"
                style={{ paddingLeft: `${depth * 12 + 8}px` }}
              >
                {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                <Folder size={12} className="text-blue-500 shrink-0" />
                <span className="truncate">{entry.name}</span>
              </UiButton>
            </li>
            {expanded ? renderEntries(childPath, depth + 1) : null}
          </React.Fragment>
        );
      }
      const isSelected = selectedFile === childPath;
      return (
        <li key={childPath}>
          <UiButton
            onClick={() => handleSelectFile(childPath)}
            className={`flex items-center gap-1 w-full text-left text-xs py-1 hover:bg-gray-50 ${
              isSelected ? 'bg-blue-50 text-blue-700' : ''
            }`}
            style={{ paddingLeft: `${depth * 12 + 24}px` }}
          >
            <FileIcon size={12} className="text-gray-500 shrink-0" />
            <span className="truncate flex-1">{entry.name}</span>
            <span className="text-[10px] text-gray-400 shrink-0">{formatSize(entry.size)}</span>
          </UiButton>
        </li>
      );
    });
  };

  const previewBody = useMemo(() => {
    if (!selectedFile) {
      return (
        <div className="flex items-center justify-center h-full text-sm text-gray-400">
          {t('dsphere.orchestrator.files.selectPreview')}
        </div>
      );
    }
    if (fileLoading) {
      return (
        <div className="flex items-center justify-center h-full text-sm text-gray-400">
          {t('dsphere.orchestrator.files.loading')}
        </div>
      );
    }
    if (fileError) {
      return <div className="p-3 text-sm text-red-500">{fileError}</div>;
    }
    if (!fileContent) return null;
    if (fileContent.truncated) {
      return (
        <div className="p-3 text-sm text-gray-500 italic">
          {interpolateLocale(t('dsphere.orchestrator.files.tooLarge'), { size: formatSize(fileContent.size) })}
        </div>
      );
    }
    if (fileContent.binary) {
      return (
        <div className="p-3 text-sm text-gray-500 italic">
          {interpolateLocale(t('dsphere.orchestrator.files.binary'), { size: formatSize(fileContent.size) })}
        </div>
      );
    }
    return (
      <pre className="p-3 text-xs font-mono text-gray-800 whitespace-pre-wrap break-words">
        {fileContent.text || ''}
      </pre>
    );
  }, [selectedFile, fileLoading, fileError, fileContent, t]);

  return (
    <div className="flex h-full min-h-0">
      {/* Left: tree */}
      <div className="w-64 shrink-0 border-r border-gray-200 flex flex-col min-h-0">
        <div className="flex items-center justify-between px-2 py-1 border-b border-gray-200 bg-gray-50">
          <span className="text-[11px] font-medium text-gray-600">
            {t('dsphere.orchestrator.files.workspace')}
          </span>
          <UiButton
            onClick={handleRefresh}
            className="p-1 text-gray-500 hover:text-gray-700"
            title={t('dsphere.orchestrator.files.refresh')}
          >
            <RefreshCw size={12} />
          </UiButton>
        </div>
        <div className="flex-1 overflow-auto">
          {rootState?.error ? (
            <div
              className={`p-3 text-xs leading-relaxed ${
                rootState.errorIsWorkspaceNotReady ? 'text-amber-900 bg-amber-50 border border-amber-100 rounded-md m-2' : 'text-red-500'
              }`}
            >
              {rootState.error}
            </div>
          ) : rootState?.loading && !rootState.entries ? (
            <div className="p-3 text-xs text-gray-400 italic">{t('dsphere.orchestrator.files.loading')}</div>
          ) : (
            <ul className="py-1">{renderEntries('', 0)}</ul>
          )}
        </div>
      </div>
      {/* Right: file preview */}
      <div className="flex-1 min-w-0 flex flex-col">
        {selectedFile ? (
          <div className="px-3 py-1 border-b border-gray-200 bg-gray-50 text-[11px] font-mono text-gray-600 truncate">
            {selectedFile}
          </div>
        ) : null}
        <div className="flex-1 overflow-auto min-h-0">{previewBody}</div>
      </div>
    </div>
  );
};

export default TaskWorkspaceFiles;
