import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Rocket, X, GitBranch, Container, CheckSquare, Square } from 'lucide-react';
import { useLanguage } from '../../../contexts/useLanguage';
import { useDialog } from '../../../hooks/useDialog';
import { api } from '../../../services/api';
import ComboBox, { ComboBoxOption } from '../../uicontrols/ComboBox';

interface EnvironmentItem {
  id: string;
  name: string;
  envType?: string;
}

interface ApplicationItem {
  id: string;
  name: string;
  deployMethod?: 'branch' | 'image';
}

interface ApproverItem {
  id: string;
  name: string;
  account?: string;
}

interface SelectedApp {
  appId: string;
  appName: string;
  deployMethod: 'branch' | 'image';
  branch: string;
}

export interface DeployDialogProps {
  isOpen: boolean;
  onClose: () => void;
  iterationId: string;
  iterationName: string;
  onDeployTriggered: (result: {
    id: string;
    monitorUrl: string;
    application?: string;
    status?: string;
    deployments?: Array<{ id: string; application: string; externalJobId?: string; monitorUrl?: string; status: string }>;
  }) => void;
}

const DeployDialog: React.FC<DeployDialogProps> = ({
  isOpen,
  onClose,
  iterationId,
  iterationName,
  onDeployTriggered,
}) => {
  const { t } = useLanguage();
  const { showError } = useDialog();

  const [envItems, setEnvItems] = useState<EnvironmentItem[]>([]);
  const [environments, setEnvironments] = useState<ComboBoxOption[]>([]);
  const [applicationItems, setApplicationItems] = useState<ApplicationItem[]>([]);
  const [approvers, setApprovers] = useState<ComboBoxOption[]>([]);
  const [environment, setEnvironment] = useState('');
  const [selectedApps, setSelectedApps] = useState<Map<string, SelectedApp>>(new Map());
  const [approverId, setApproverId] = useState('');
  const [applyReason, setApplyReason] = useState('');
  const [showPreEnv, setShowPreEnv] = useState(false);
  const [loadingEnvs, setLoadingEnvs] = useState(false);
  const [loadingApps, setLoadingApps] = useState(false);
  const [loadingApprovers, setLoadingApprovers] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedEnvType = envItems.find((e) => e.id === environment)?.envType;
  const isProdEnv = selectedEnvType === 'PROD';

  const fetchEnvironments = useCallback(
    (includePre: boolean) => {
      setLoadingEnvs(true);
      setEnvironment('');
      setApplicationItems([]);
      setSelectedApps(new Map());
      api
        .getDeployEnvironments({ includePre })
        .then((data: EnvironmentItem[]) => {
          const items = data || [];
          setEnvItems(items);
          setEnvironments(
            items.map((item) => ({
              value: item.id || item.name,
              label: item.name,
            }))
          );
        })
        .catch((e) => {
          const msg = e?.data?.message || e?.message || t('iteration.deploy.error.triggerFailed');
          setError(msg);
          showError(msg);
        })
        .finally(() => setLoadingEnvs(false));
    },
    [t, showError]
  );

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setApproverId('');
    setApplyReason('');
    setShowPreEnv(false);
    fetchEnvironments(false);
     
  }, [isOpen]);

  const handleShowPreEnvChange = useCallback(
    (checked: boolean) => {
      setShowPreEnv(checked);
      fetchEnvironments(checked);
    },
    [fetchEnvironments]
  );

  useEffect(() => {
    if (!isOpen || !environment) {
      setApplicationItems([]);
      setSelectedApps(new Map());
      return;
    }
    setLoadingApps(true);
    api
      .getDeployApplications(environment)
      .then((data: ApplicationItem[]) => {
        setApplicationItems(data || []);
        setSelectedApps(new Map());
      })
      .catch(() => {
        setApplicationItems([]);
      })
      .finally(() => {
        setLoadingApps(false);
      });
  }, [isOpen, environment]);

  useEffect(() => {
    if (!isOpen || !isProdEnv) {
      setApprovers([]);
      return;
    }
    setLoadingApprovers(true);
    api
      .getDeployApprovers()
      .then((data: ApproverItem[]) => {
        setApprovers(
          (data || []).map((item) => ({
            value: item.id,
            label: item.name + (item.account ? ` (${item.account})` : ''),
          }))
        );
      })
      .catch(() => {
        setApprovers([]);
      })
      .finally(() => setLoadingApprovers(false));
  }, [isOpen, isProdEnv]);

  const toggleApp = useCallback((app: ApplicationItem) => {
    setSelectedApps((prev) => {
      const next = new Map(prev);
      if (next.has(app.id)) {
        next.delete(app.id);
      } else {
        next.set(app.id, {
          appId: app.id,
          appName: app.name,
          deployMethod: (app.deployMethod === 'branch' ? 'branch' : 'image') as 'branch' | 'image',
          branch: '',
        });
      }
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    setSelectedApps((prev) => {
      if (prev.size === applicationItems.length) {
        return new Map();
      }
      const next = new Map<string, SelectedApp>();
      applicationItems.forEach((app) => {
        const existing = prev.get(app.id);
        next.set(app.id, existing || {
          appId: app.id,
          appName: app.name,
          deployMethod: (app.deployMethod === 'branch' ? 'branch' : 'image') as 'branch' | 'image',
          branch: '',
        });
      });
      return next;
    });
  }, [applicationItems]);

  const updateAppBranch = useCallback((appId: string, branch: string) => {
    setSelectedApps((prev) => {
      const next = new Map(prev);
      const existing = next.get(appId);
      if (existing) {
        next.set(appId, { ...existing, branch });
      }
      return next;
    });
  }, []);

  const handleConfirm = async () => {
    if (!environment) {
      setError(t('iteration.deploy.error.noEnvironment'));
      return;
    }
    if (selectedApps.size === 0) {
      setError(t('iteration.deploy.error.noApplication'));
      return;
    }
    const apps = Array.from(selectedApps.values());
    const missingBranch = apps.find((a) => a.deployMethod === 'branch' && !a.branch.trim());
    if (missingBranch) {
      setError(`${missingBranch.appName}: ${t('iteration.deploy.error.noBranch')}`);
      return;
    }
    if (isProdEnv && !approverId) {
      setError(t('iteration.deploy.error.noApprover'));
      return;
    }
    if (isProdEnv && !applyReason.trim()) {
      setError(t('iteration.deploy.error.noReason'));
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const result = await api.triggerDeploy({
        iterationId,
        environment,
        applications: apps.map((a) => ({
          application: a.appId,
          deployMethod: a.deployMethod,
          branch: a.deployMethod === 'branch' ? a.branch.trim() : undefined,
        })),
        ...(isProdEnv ? { approverId, applyReason: applyReason.trim() } : {}),
      });
      onDeployTriggered(result);
      onClose();
    } catch (e: unknown) {
      const err = e as { data?: { message?: string }; message?: string };
      const msg =
        err?.data?.message ||
        err?.message ||
        t('iteration.deploy.error.triggerFailed');
      setError(msg);
      showError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    if (!submitting) {
      onClose();
    }
  };

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  const allSelected = applicationItems.length > 0 && selectedApps.size === applicationItems.length;
  const confirmDisabled =
    submitting ||
    !environment ||
    selectedApps.size === 0 ||
    (isProdEnv && (!approverId || !applyReason.trim()));

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl p-6 mx-4 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between mb-6 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-100 rounded-full text-blue-600">
              <Rocket size={24} />
            </div>
            <h3 className="text-xl font-bold text-gray-800">
              {t('iteration.deploy.triggerTitle')}
            </h3>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-50"
          >
            <X size={20} />
          </button>
        </div>

        {iterationName && (
          <p className="text-gray-600 mb-4 text-sm shrink-0">
            {iterationName}
          </p>
        )}

        <div className="space-y-4 overflow-y-auto flex-1 min-h-0">
          {/* Environment selector */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              {t('iteration.deploy.selectEnvironment')}
            </label>
            <ComboBox
              value={environment}
              onChange={setEnvironment}
              options={environments}
              placeholder={loadingEnvs ? 'Loading...' : t('iteration.deploy.selectEnvironment')}
              disabled={loadingEnvs}
              allowCustom={false}
              emptyMessage="No environments"
            />
            <label className="flex items-center gap-2 mt-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showPreEnv}
                onChange={(e) => handleShowPreEnvChange(e.target.checked)}
                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs text-gray-500">
                {t('iteration.deploy.showPreEnv')}
              </span>
            </label>
          </div>

          {/* Approver & reason (PROD only) */}
          {environment && isProdEnv && (
            <div className="space-y-3 p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  {t('iteration.deploy.approver')} <span className="text-red-500">*</span>
                </label>
                <ComboBox
                  value={approverId}
                  onChange={setApproverId}
                  options={approvers}
                  placeholder={loadingApprovers ? 'Loading...' : t('iteration.deploy.approverPlaceholder')}
                  disabled={loadingApprovers}
                  allowCustom={false}
                  emptyMessage="No approvers"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  {t('iteration.deploy.applyReason')} <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={applyReason}
                  onChange={(e) => setApplyReason(e.target.value)}
                  placeholder={t('iteration.deploy.applyReasonPlaceholder')}
                  rows={2}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-none"
                />
              </div>
            </div>
          )}

          {/* Application list */}
          {environment && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-medium text-gray-700">
                  {t('iteration.deploy.selectApplication')}
                </label>
                {applicationItems.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleAll}
                    className="text-xs text-blue-600 hover:text-blue-700 font-medium"
                  >
                    {allSelected ? t('iteration.deploy.deselectAll') : t('iteration.deploy.selectAll')}
                  </button>
                )}
              </div>

              {loadingApps ? (
                <div className="text-sm text-gray-500 py-4 text-center">Loading...</div>
              ) : applicationItems.length === 0 ? (
                <div className="text-sm text-gray-400 py-4 text-center">No applications</div>
              ) : (
                <div className="border border-gray-200 rounded-lg divide-y divide-gray-100 max-h-[220px] overflow-y-auto">
                  {applicationItems.map((app) => {
                    const isSelected = selectedApps.has(app.id);
                    const selectedData = selectedApps.get(app.id);
                    const method = app.deployMethod === 'branch' ? 'branch' : 'image';
                    return (
                      <div key={app.id} className="px-3 py-2.5">
                        <div
                          className="flex items-center gap-3 cursor-pointer select-none"
                          onClick={() => toggleApp(app)}
                        >
                          {isSelected ? (
                            <CheckSquare size={18} className="text-blue-600 shrink-0" />
                          ) : (
                            <Square size={18} className="text-gray-300 shrink-0" />
                          )}
                          <div className="flex-1 min-w-0">
                            <span className="text-sm font-medium text-gray-800">{app.name}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {method === 'branch' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-blue-700 bg-blue-50 rounded border border-blue-100">
                                <GitBranch size={10} />
                                {t('iteration.deploy.branchDeploy')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-teal-700 bg-teal-50 rounded border border-teal-100">
                                <Container size={10} />
                                {t('iteration.deploy.imageDeploy').split('—')[0].trim()}
                              </span>
                            )}
                          </div>
                        </div>
                        {isSelected && method === 'branch' && (
                          <div className="mt-2 ml-[30px]">
                            <input
                              type="text"
                              value={selectedData?.branch || ''}
                              onChange={(e) => updateAppBranch(app.id, e.target.value)}
                              onClick={(e) => e.stopPropagation()}
                              placeholder={t('iteration.deploy.branchPlaceholder')}
                              className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">
              {error}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3 mt-6 shrink-0">
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-medium transition-colors border border-gray-300 disabled:opacity-50"
          >
            {t('dialog.cancel.btn')}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={confirmDisabled}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? '...' : `${t('iteration.deploy.button')} (${selectedApps.size})`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default DeployDialog;
