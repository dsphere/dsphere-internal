import React from 'react';
import { Sparkles, X } from 'lucide-react';
import UiButton from './UiButton';

export type ReplayStatusEntry = {
    id: string;
    title: string;
    subtitle?: string;
    status: 'running' | 'failed' | 'succeeded';
    completedCount?: number;
    totalCount?: number;
    queuedCount?: number;
    runningCount?: number;
    failedCount?: number;
    message?: string;
};

interface ReplayStatusPopupProps {
    isOpen: boolean;
    onClose: () => void;
    mode: 'single' | 'multiple';
    entries: ReplayStatusEntry[];
    t: (key: string) => string;
}

const ReplayStatusPopup: React.FC<ReplayStatusPopupProps> = ({
    isOpen,
    onClose,
    mode,
    entries,
    t
}) => {
    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
            <div className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-fade-in" onClick={onClose} />
            <div className="relative w-[92vw] max-w-[860px] max-h-[84vh] overflow-hidden rounded-2xl border border-blue-100/60 bg-white/95 shadow-2xl ring-1 ring-black/5 animate-scale-in">
                <div className="flex items-center justify-between border-b border-blue-100 px-5 py-3 bg-gradient-to-r from-purple-50 to-blue-50">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center shadow-sm">
                            <Sparkles size={16} className="text-white" />
                        </div>
                        <div>
                            <h3 className="text-base font-bold text-gray-900">{t('qa.replay.popupTitle') || 'Replay Workflow Status'}</h3>
                            <p className="text-xs text-gray-600">
                                {mode === 'single' ? (t('qa.replay.modeSingle') || 'Single test case mode') : (t('qa.replay.modeMultiple') || 'Multiple test cases mode')}
                            </p>
                        </div>
                    </div>
                    <UiButton type="button" className="p-2 rounded-full text-gray-500 hover:text-gray-700 hover:bg-white/60 transition-colors" onClick={onClose}>
                        <X size={16} />
                    </UiButton>
                </div>
                <div className="max-h-[66vh] overflow-y-auto px-5 py-4 space-y-3 bg-gradient-to-b from-white to-blue-50/20">
                    {entries.length === 0 ? (
                        <div className="text-sm text-gray-500 rounded-xl border border-dashed border-blue-200 bg-white/70 px-4 py-5">
                            {t('qa.replay.empty') || 'No replay tasks yet.'}
                        </div>
                    ) : entries.map((entry) => (
                        <div key={entry.id} className="rounded-xl border border-gray-200/80 bg-white/90 px-3.5 py-3 shadow-sm">
                            <div className="flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                    <div className="text-sm font-semibold text-gray-900 truncate">{entry.title}</div>
                                    {entry.subtitle ? (
                                        <div className="text-xs text-gray-500 truncate mt-0.5">{entry.subtitle}</div>
                                    ) : null}
                                    {(entry.totalCount || 0) > 0 ? (
                                        <div className="text-xs text-gray-500 mt-0.5">{entry.completedCount || 0}/{entry.totalCount || 0} {t('qa.execution.stepsExpected') || 'steps'}</div>
                                    ) : null}
                                </div>
                                <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${entry.status === 'succeeded' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : entry.status === 'failed' ? 'bg-red-50 text-red-700 border-red-200' : 'bg-blue-50 text-blue-700 border-blue-200'}`}>
                                    {entry.status === 'succeeded' ? (t('qa.replay.succeeded') || 'Succeeded') : entry.status === 'failed' ? (t('qa.replay.failed') || 'Failed') : (t('qa.replay.running') || 'Running')}
                                </span>
                            </div>
                            {entry.queuedCount != null || entry.runningCount != null || entry.failedCount != null ? (
                                <div className="mt-2 text-[11px] text-gray-500">
                                    {t('qa.replay.queued') || 'Queued'}: {entry.queuedCount || 0} · {t('qa.replay.running') || 'Running'}: {entry.runningCount || 0} · {t('qa.replay.failed') || 'Failed'}: {entry.failedCount || 0}
                                </div>
                            ) : null}
                            {entry.message ? (
                                <div className="mt-2 text-[11px] text-red-600 rounded-md bg-red-50 border border-red-100 px-2 py-1">{entry.message}</div>
                            ) : null}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};

export default ReplayStatusPopup;
