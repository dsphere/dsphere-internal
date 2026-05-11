import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Play, Square, RefreshCcw } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';

interface RunnerControlPanelProps {
    compact?: boolean;
    hideActions?: boolean;
}

const RunnerControlPanel: React.FC<RunnerControlPanelProps> = ({ compact = false, hideActions = false }) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const [loading, setLoading] = useState(false);
    const [status, setStatus] = useState<any>(null);
    const isElectron = Boolean(window?.desktopRunner);

    const loadStatus = useCallback(async () => {
        if (!window?.desktopRunner) return;
        try {
            const nextStatus = await window.desktopRunner.status();
            setStatus(nextStatus || null);
        } catch (error) {
            console.error('Failed to load runner status:', error);
        }
    }, []);

    useEffect(() => {
        void loadStatus();
        if (!window?.desktopRunner) return undefined;
        const timer = window.setInterval(() => {
            void loadStatus();
        }, 5000);
        return () => window.clearInterval(timer);
    }, [loadStatus]);

    const handleStart = async () => {
        if (!window?.desktopRunner) return;
        try {
            setLoading(true);
            await window.desktopRunner.start();
            await loadStatus();
            showNotification('Runner started', 'success');
        } catch (error) {
            showNotification((error as Error)?.message || 'Failed to start runner', 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleStop = async () => {
        if (!window?.desktopRunner) return;
        try {
            setLoading(true);
            await window.desktopRunner.stop();
            await loadStatus();
            showNotification('Runner stopped', 'success');
        } catch (error) {
            showNotification((error as Error)?.message || 'Failed to stop runner', 'error');
        } finally {
            setLoading(false);
        }
    };

    const runnerState = useMemo(() => {
        const started = Boolean(status?.started);
        const busy = status?.heartbeatStatus?.lastStatus === 'busy' || Boolean(status?.pollerStatus?.currentJob);
        if (!started) return 'offline';
        if (busy) return 'busy';
        return 'online';
    }, [status]);

    if (!isElectron) return null;

    return (
        <div className={`rounded-lg border border-gray-200 bg-white ${compact ? 'p-3' : 'p-4'} flex flex-wrap items-center gap-3`}>
            <span className="text-sm font-semibold text-gray-800">{t('qa.runner.title') || 'Desktop Runner'}</span>
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${
                runnerState === 'busy'
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : runnerState === 'online'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-gray-100 text-gray-700 border-gray-200'
            }`}>
                {runnerState}
            </span>
            <span className="text-xs text-gray-500">
                {status?.runnerAgentId ? `agent: ${String(status.runnerAgentId).slice(0, 8)}...` : 'agent: -'}
            </span>
            <span className="text-xs text-gray-500">
                {status?.config?.userRole ? `role: ${status.config.userRole}` : ''}
            </span>
            {!hideActions ? (
                <div className="ml-auto inline-flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => void loadStatus()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-gray-300 text-gray-700 hover:bg-gray-50"
                        disabled={loading}
                    >
                        <RefreshCcw size={12} />
                        {t('common.refresh') || 'Refresh'}
                    </button>
                    <button
                        type="button"
                        onClick={() => void handleStart()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-emerald-200 text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
                        disabled={loading || Boolean(status?.started)}
                    >
                        {loading ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
                        {t('common.start') || 'Start'}
                    </button>
                    <button
                        type="button"
                        onClick={() => void handleStop()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-60"
                        disabled={loading || !status?.started}
                    >
                        {loading ? <Loader2 size={12} className="animate-spin" /> : <Square size={12} />}
                        {t('common.stop') || 'Stop'}
                    </button>
                </div>
            ) : null}
        </div>
    );
};

export default RunnerControlPanel;
