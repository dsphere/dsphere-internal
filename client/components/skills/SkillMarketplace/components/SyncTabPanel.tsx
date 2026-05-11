import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, DownloadCloud, Loader2, Play, RefreshCw, Square, XCircle } from 'lucide-react';
import { api } from '../../../../services/api';
import { useNotification } from '../../../../contexts/useNotification';
import PlainTextInput from '../../../uicontrols/PlainTextInput';
import UiButton from '../../../uicontrols/UiButton';
import type { SkillMarketplaceSyncJobStatus, SkillMarketplaceSyncLogRow } from '../../../../services/api/skillMarketplaceExt';

/**
 * SyncTabPanel — manual trigger + recent sync log view (Task 7).
 *
 * Manual trigger POSTs to /skill-marketplace/skills/sync; log feed reads
 * /skill-marketplace/skills/sync/logs?limit=10.
 */

const SyncTabPanel: React.FC = () => {
  const queryClient = useQueryClient();
  const { showNotification } = useNotification();
  const [skillUrl, setSkillUrl] = useState('');
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [stageHistory, setStageHistory] = useState<Array<{ stage: string; message: string; progress: number }>>([]);
  const notifyGuardRef = useRef<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery<{ data: SkillMarketplaceSyncLogRow[]; total: number }>({
    queryKey: ['skillMarketplace', 'syncLogs'],
    queryFn: () => api.skillMarketplaceExt.listSyncLogs(10),
    retry: false,
  });

  const syncMutation = useMutation<
    Awaited<ReturnType<typeof api.skillMarketplaceExt.startSyncJob>>,
    unknown,
    string
  >({
    mutationFn: (url: string) => api.skillMarketplaceExt.startSyncJob(url),
    onSuccess: (result) => {
      setActiveJobId(result.jobId);
      notifyGuardRef.current = null;
      setStageHistory([{ stage: 'queued', message: 'Sync queued', progress: 0 }]);
    },
    onError: (err: unknown) => {
      showNotification(`Sync failed: ${String((err as Error)?.message || err)}`, 'error');
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'syncLogs'] });
    },
  });

  const syncJobQuery = useQuery<SkillMarketplaceSyncJobStatus>({
    queryKey: ['skillMarketplace', 'syncJob', activeJobId],
    queryFn: () => api.skillMarketplaceExt.getSyncJobStatus(String(activeJobId)),
    enabled: Boolean(activeJobId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === 'completed' || status === 'failed' || status === 'cancelled' ? false : 700;
    },
    retry: false,
  });
  const cancelMutation = useMutation({
    mutationFn: (jobId: string) => api.skillMarketplaceExt.cancelSyncJob(jobId),
    onSuccess: () => {
      showNotification('Cancellation requested', 'warning');
    },
    onError: (err: unknown) => {
      showNotification(`Failed to cancel sync: ${String((err as Error)?.message || err)}`, 'error');
    },
  });


  const currentJob = syncJobQuery.data;

  useEffect(() => {
    if (!currentJob) return;
    setStageHistory((prev) => {
      const nextItem = {
        stage: currentJob.stage,
        message: currentJob.message,
        progress: currentJob.progress,
      };
      if (prev.length <= 0) return [nextItem];
      const last = prev[prev.length - 1];
      // Same stage: update the existing line in place (no new line).
      if (last.stage === nextItem.stage) {
        const next = [...prev];
        next[next.length - 1] = nextItem;
        return next;
      }
      // New stage: append a new line.
      return [...prev, nextItem].slice(-8);
    });
  }, [currentJob]);

  useEffect(() => {
    if (!activeJobId || !currentJob) return;
    const guardKey = `${activeJobId}:${currentJob.status}`;
    if (notifyGuardRef.current === guardKey) return;
    if (currentJob.status === 'completed') {
      const detail = currentJob.result?.skillName ? ` (${currentJob.result.skillName})` : '';
      showNotification(`Sync complete${detail}`, 'success');
      setSkillUrl('');
      setActiveJobId(null);
      notifyGuardRef.current = guardKey;
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'syncLogs'] });
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'skills'] });
    } else if (currentJob.status === 'failed') {
      showNotification(`Sync failed: ${currentJob.error?.message || currentJob.message || 'Unknown error'}`, 'error');
      setActiveJobId(null);
      notifyGuardRef.current = guardKey;
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'syncLogs'] });
    } else if (currentJob.status === 'cancelled') {
      showNotification('Sync cancelled', 'warning');
      setActiveJobId(null);
      notifyGuardRef.current = guardKey;
    }
  }, [activeJobId, currentJob, queryClient, showNotification]);

  const rows = data?.data ?? [];
  const isSyncing = syncMutation.isPending || Boolean(activeJobId && currentJob?.status !== 'completed' && currentJob?.status !== 'failed' && currentJob?.status !== 'cancelled');
  const canSync = skillUrl.trim().length > 0 && !isSyncing;
  const progressPercent = Math.max(0, Math.min(100, Number(currentJob?.progress || 0)));

  const syncButtonLabel = useMemo(() => {
    if (!isSyncing) return 'Sync now';
    if (!currentJob) return 'Starting...';
    if (currentJob.status === 'queued') return 'Queued...';
    if (currentJob.status === 'cancel_requested') return 'Cancelling...';
    return `${currentJob.message || 'Syncing...'} (${progressPercent}%)`;
  }, [currentJob, isSyncing, progressPercent]);

  return (
    <div className="p-5 space-y-4">
      <div>
        <h3 className="mb-2 text-sm font-semibold text-gray-700">Sync a skill</h3>
        <p className="mb-3 text-xs text-gray-500">
          Paste a skills.sh URL (e.g. <span className="font-mono">https://skills.sh/org/repo/skill-name</span>).
        </p>
        <div className="flex gap-2">
          <PlainTextInput
            className="flex-1 rounded border border-gray-300 px-2 py-1.5 text-sm"
            placeholder="https://skills.sh/..."
            value={skillUrl}
            onChange={(e) => setSkillUrl(e.target.value)}
          />
          <UiButton
            className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            disabled={!canSync}
            onClick={() => syncMutation.mutate(skillUrl)}
          >
            {isSyncing ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
            {syncButtonLabel}
          </UiButton>
          {isSyncing && activeJobId ? (
            <UiButton
              className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={cancelMutation.isPending || currentJob?.status === 'cancel_requested'}
              onClick={() => cancelMutation.mutate(activeJobId)}
            >
              <Square size={14} />
              {currentJob?.status === 'cancel_requested' ? 'Cancelling...' : 'Cancel Sync'}
            </UiButton>
          ) : null}
        </div>
        {isSyncing ? (
          <div className="mt-3 space-y-2">
            <div className="h-2 w-full overflow-hidden rounded bg-gray-200">
              <div
                className="h-full rounded bg-indigo-600 transition-all duration-500"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-gray-600">
              <span className="inline-flex items-center gap-1">
                <DownloadCloud size={12} />
                {currentJob?.message || 'Preparing sync'}
              </span>
              <span>{progressPercent}%</span>
            </div>
            {stageHistory.length > 0 ? (
              <div className="max-h-24 overflow-y-auto rounded border border-gray-200 bg-gray-50 px-2 py-1">
                {stageHistory.map((item, index) => {
                  const isLast = index === stageHistory.length - 1;
                  return (
                    <div key={`${item.stage}-${index}`} className="flex items-center gap-2 py-0.5 text-[11px] text-gray-600">
                      {isLast ? (
                        <Loader2 size={11} className="animate-spin text-indigo-600" />
                      ) : (
                        <CheckCircle2 size={11} className="text-green-600" />
                      )}
                      <span className="truncate">{item.message}</span>
                      <span className="ml-auto text-gray-400">{item.progress}%</span>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        ) : null}
        {currentJob?.status === 'failed' ? (
          <div className="mt-2 inline-flex items-center gap-1 text-xs text-red-600">
            <XCircle size={12} />
            {currentJob.error?.message || currentJob.message}
          </div>
        ) : null}
        {currentJob?.status === 'cancel_requested' ? (
          <div className="mt-2 inline-flex items-center gap-1 text-xs text-amber-700">
            <Loader2 size={12} className="animate-spin" />
            Cancellation requested. Waiting for current step to stop...
          </div>
        ) : null}
        {currentJob?.status === 'cancelled' ? (
          <div className="mt-2 inline-flex items-center gap-1 text-xs text-amber-700">
            <Square size={12} />
            Sync cancelled.
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-700">Recent sync activity</h3>
        <UiButton
          className="inline-flex items-center gap-1 rounded border border-gray-300 bg-white px-2 py-1 text-xs text-gray-700 hover:bg-gray-50"
          onClick={() => void refetch()}
        >
          <RefreshCw size={12} />
          Refresh
        </UiButton>
      </div>

      {isLoading ? (
        <div className="p-4 text-sm text-gray-500">Loading sync logs...</div>
      ) : error ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <div className="font-semibold">Failed to load sync logs</div>
          <div className="mt-1 text-xs">{String((error as Error)?.message || error)}</div>
        </div>
      ) : rows.length === 0 ? (
        <div className="p-4 text-sm text-gray-500">No sync activity yet.</div>
      ) : (
        <div className="overflow-x-auto rounded-md border border-gray-200">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
              <tr>
                <th className="px-3 py-2 text-left">when</th>
                <th className="px-3 py-2 text-left">source</th>
                <th className="px-3 py-2 text-left">trigger</th>
                <th className="px-3 py-2 text-right">added</th>
                <th className="px-3 py-2 text-right">updated</th>
                <th className="px-3 py-2 text-right">ms</th>
                <th className="px-3 py-2 text-left">errors</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {rows.map((row) => {
                const errorsArray = Array.isArray(row.errors_json)
                  ? row.errors_json
                  : (row.errors_json && typeof row.errors_json === 'string'
                    ? (() => {
                        try {
                          const parsed = JSON.parse(row.errors_json);
                          return Array.isArray(parsed) ? parsed : [parsed];
                        } catch {
                          return [row.errors_json];
                        }
                      })()
                    : (row.errors_json ? [row.errors_json] : []));
                const hasErrors = errorsArray.length > 0;
                const isCancelled = errorsArray.some((item) => {
                  if (!item) return false;
                  const code = String((item as { code?: string })?.code || '').toLowerCase();
                  const message = String((item as { message?: string })?.message || item || '').toLowerCase();
                  return code === 'cancelled' || message.includes('cancel');
                });
                return (
                  <tr key={row.id}>
                    <td className="px-3 py-2 text-xs text-gray-700">
                      {row.synced_at ? new Date(row.synced_at).toLocaleString() : '-'}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-gray-700">{row.repo_url}</td>
                    <td className="px-3 py-2 text-xs">{row.triggered_by}</td>
                    <td className="px-3 py-2 text-right font-mono">{row.skills_added}</td>
                    <td className="px-3 py-2 text-right font-mono">{row.skills_updated}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-gray-500">
                      {row.duration_ms ?? '-'}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {isCancelled ? (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-700">cancelled</span>
                      ) : hasErrors ? (
                        <span className="rounded bg-red-100 px-2 py-0.5 text-red-700">failed</span>
                      ) : (
                        <span className="rounded bg-green-100 px-2 py-0.5 text-green-700">ok</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default SyncTabPanel;
