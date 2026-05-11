import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Loader2,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import { useLanguage } from '../../../contexts/useLanguage';
import { useDialog } from '../../../hooks/useDialog';
import { api } from '../../../services/api';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';

export interface DeploymentItem {
  id: string;
  application: string;
  status: string;
  externalJobId?: string;
}

export interface DeployProgressModalProps {
  isOpen: boolean;
  onClose: () => void;
  iterationId: string;
  deployments: DeploymentItem[];
  monitorUrl: string;
  onCompleted: () => void;
}

type DeployStatus = 'pending' | 'deploying' | 'success' | 'failed';

const DeployProgressModal: React.FC<DeployProgressModalProps> = ({
  isOpen,
  onClose,
  deployments: initialDeployments,
  monitorUrl,
  onCompleted,
}) => {
  const { t } = useLanguage();
  const { dialogConfig, showError, closeDialog } = useDialog();
  const [statuses, setStatuses] = useState<Map<string, DeployStatus>>(new Map());
  const [confirming, setConfirming] = useState(false);
  const [forceConfirmOpen, setForceConfirmOpen] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!isOpen || initialDeployments.length === 0) return;
    const initial = new Map<string, DeployStatus>();
    initialDeployments.forEach((d) => {
      initial.set(d.id, (d.status as DeployStatus) || 'pending');
    });
    setStatuses(initial);
  }, [isOpen, initialDeployments]);

  const pollAll = useCallback(async () => {
    const updates = new Map(statuses);
    let changed = false;
    for (const dep of initialDeployments) {
      const current = updates.get(dep.id);
      if (current === 'success' || current === 'failed') continue;
      try {
        const result = await api.getDeployStatus(dep.id);
        const s = (result?.status || 'pending') as DeployStatus;
        if (s !== current) {
          updates.set(dep.id, s);
          changed = true;
        }
      } catch {
        // silent
      }
    }
    if (changed) setStatuses(new Map(updates));
  }, [initialDeployments, statuses]);

  useEffect(() => {
    if (!isOpen || initialDeployments.length === 0) return;

    const poll = () => void pollAll();
    const timer = setTimeout(poll, 500);
    intervalRef.current = setInterval(poll, 8000);

    return () => {
      clearTimeout(timer);
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [isOpen, initialDeployments.length, pollAll]);

  const statusValues = Array.from(statuses.values());
  const doneCount = statusValues.filter((s) => s === 'success' || s === 'failed').length;
  const successCount = statusValues.filter((s) => s === 'success').length;
  const failedCount = statusValues.filter((s) => s === 'failed').length;
  const total = initialDeployments.length;
  const allDone = doneCount === total && total > 0;
  const allSuccess = successCount === total && total > 0;
  const hasFailed = failedCount > 0;

  const handleConfirmComplete = async () => {
    if (initialDeployments.length === 0) return;
    setConfirming(true);
    try {
      await api.confirmDeployComplete(initialDeployments[0].id);
      onCompleted();
      onClose();
    } catch (e: unknown) {
      const err = e as { data?: { message?: string }; message?: string };
      showError(
        err?.data?.message || err?.message || t('iteration.deploy.error.triggerFailed')
      );
    } finally {
      setConfirming(false);
    }
  };

  const handleForceConfirm = () => {
    setForceConfirmOpen(false);
    void handleConfirmComplete();
  };

  const getStatusIcon = (status: DeployStatus) => {
    switch (status) {
      case 'pending':
        return <Clock size={16} className="text-amber-500" />;
      case 'deploying':
        return <Loader2 size={16} className="text-blue-500 animate-spin" />;
      case 'success':
        return <CheckCircle2 size={16} className="text-green-500" />;
      case 'failed':
        return <XCircle size={16} className="text-red-500" />;
    }
  };

  const getStatusLabel = (status: DeployStatus) => {
    return t(`iteration.deploy.status.${status}`);
  };

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  return (
    <>
      <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
      <ConfirmDialog
        isOpen={forceConfirmOpen}
        title={t('iteration.deploy.forceConfirm')}
        message={t('iteration.deploy.forceConfirmWarn')}
        variant="warning"
        confirmText={t('iteration.deploy.forceConfirm')}
        onConfirm={handleForceConfirm}
        onCancel={() => setForceConfirmOpen(false)}
      />
      {createPortal(
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-[90vw] h-[92vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 shrink-0">
              <div className="flex items-center gap-3">
                <h3 className="text-xl font-bold text-gray-800">
                  {t('iteration.deploy.progressTitle')}
                </h3>
                <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium bg-gray-100 text-gray-700">
                  {t('iteration.deploy.completed')
                    .replace('{done}', String(doneCount))
                    .replace('{total}', String(total))}
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            {/* Body: sidebar + iframe */}
            <div className="flex-1 min-h-0 flex">
              {/* Left sidebar: app status list */}
              <div className="w-[260px] shrink-0 border-r border-gray-200 flex flex-col bg-gray-50">
                <div className="px-4 py-3 border-b border-gray-200">
                  <h4 className="text-sm font-semibold text-gray-700">
                    {t('iteration.deploy.appStatus')}
                  </h4>
                </div>
                <div className="flex-1 overflow-y-auto">
                  {initialDeployments.map((dep) => {
                    const status = statuses.get(dep.id) || 'pending';
                    return (
                      <div
                        key={dep.id}
                        className="flex items-center gap-3 px-4 py-3 border-b border-gray-100 last:border-b-0"
                      >
                        {getStatusIcon(status)}
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-gray-800 truncate">
                            {dep.application}
                          </div>
                          <div className="text-xs text-gray-500">
                            {getStatusLabel(status)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right: iframe */}
              <div className="flex-1 min-w-0 flex flex-col p-3">
                {monitorUrl ? (
                  <iframe
                    src={monitorUrl}
                    title="Deployment Monitor"
                    className="flex-1 w-full border border-gray-200 rounded-lg bg-white"
                  />
                ) : (
                  <div className="flex-1 flex items-center justify-center text-gray-400">
                    <div className="text-center">
                      <Loader2 size={32} className="animate-spin mx-auto mb-3" />
                      <p className="text-sm">{t('iteration.deploy.status.deploying')}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between px-6 py-4 border-t border-gray-200 shrink-0 bg-gray-50">
              <div className="flex items-center gap-2 text-sm">
                {allDone && allSuccess && (
                  <span className="flex items-center gap-1.5 text-green-600 font-medium">
                    <CheckCircle2 size={16} />
                    {t('iteration.deploy.allSuccess')}
                  </span>
                )}
                {allDone && hasFailed && (
                  <span className="flex items-center gap-1.5 text-amber-600 font-medium">
                    <AlertTriangle size={16} />
                    {t('iteration.deploy.partialFailed')}
                  </span>
                )}
                {!allDone && (
                  <span className="flex items-center gap-1.5 text-blue-600">
                    <Loader2 size={16} className="animate-spin" />
                    {t('iteration.deploy.completed')
                      .replace('{done}', String(doneCount))
                      .replace('{total}', String(total))}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3">
                {allDone && hasFailed && !allSuccess && (
                  <button
                    type="button"
                    onClick={() => setForceConfirmOpen(true)}
                    disabled={confirming}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2"
                  >
                    {t('iteration.deploy.forceConfirm')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleConfirmComplete}
                  disabled={!allSuccess || confirming}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2"
                >
                  {confirming ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      ...
                    </>
                  ) : (
                    t('iteration.deploy.confirmComplete')
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export default DeployProgressModal;
