import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useDialog } from '../../hooks/useDialog';
import { Loader2, Save, ChevronRight, Download, CheckCircle2, Circle, Plus, Trash2, Paperclip, ExternalLink, Pencil } from 'lucide-react';
import { api } from '../../services/api';
import type { DeliveryPhaseOverview, DeliveryPhaseChecklistItem, DeliveryPhaseStage } from '../../types';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StandardDrawer from '../uicontrols/StandardDrawer';
import RichTextEditor from '../uicontrols/RichTextEditor';

const STAGES: DeliveryPhaseStage[] = ['pre_poc', 'poc', 'pre_prod', 'prod'];

const OUTPUT_KEYS_BY_STAGE: Record<string, string[]> = {
  pre_poc: ['requirements_summary', 'usage_scenario', 'user_count', 'delivery_method_notes'],
  poc: ['match_assessment', 'new_requirements_and_scope'],
  pre_prod: ['pre_prod_confirmation_notes', 'deployment_env_info', 'license_feature_parity_notes'],
  prod: ['final_acceptance_notes', 'go_live_time_version']
};

interface ProjectDrawerDeliveryPhaseProps {
  projectId: string;
  action?: string | null;
  onActionHandled?: () => void;
  onPrerequisiteSetChange?: (isSet: boolean) => void;
}

const ProjectDrawerDeliveryPhase: React.FC<ProjectDrawerDeliveryPhaseProps> = ({ projectId, action, onActionHandled, onPrerequisiteSetChange }) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const { dialogConfig, showDialog, showError, showWarning, closeDialog } = useDialog();
  const [overview, setOverview] = useState<DeliveryPhaseOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingOutputs, setSavingOutputs] = useState(false);
  const [savingChecklist, setSavingChecklist] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [localOutputs, setLocalOutputs] = useState<Record<string, unknown>>({});
  const [localChecklist, setLocalChecklist] = useState<DeliveryPhaseChecklistItem[]>([]);
  const [selectedStage, setSelectedStage] = useState<DeliveryPhaseStage | null>(null);
  const [newItemIdCounter, setNewItemIdCounter] = useState(-1);
  const [editingCustomItemIds, setEditingCustomItemIds] = useState<Set<number>>(new Set());
  const [completing, setCompleting] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [isPrerequisiteDrawerOpen, setIsPrerequisiteDrawerOpen] = useState(false);
  const [savingPrerequisite, setSavingPrerequisite] = useState(false);
  const [prerequisiteForm, setPrerequisiteForm] = useState<{
    requirementsSummary: string;
    usageScenario: string;
    userCount: string;
    deliveryMethodNotes: string;
  }>({
    requirementsSummary: '',
    usageScenario: '',
    userCount: '',
    deliveryMethodNotes: ''
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadOverview = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.getDeliveryPhaseOverview(projectId);
      setOverview(data);
      const stage = data.currentStage;
      setLocalOutputs(data.outputs?.[stage] ? { ...data.outputs[stage] } : {});
      const list = data.checklist?.[stage] ?? [];
      setLocalChecklist(list.map((item) => ({ ...item, stage })));
    } catch (e: any) {
      console.error('Failed to load delivery phase', e);
      showError(e?.message || t('common.loadFailed') || 'Failed to load');
      setOverview(null);
    } finally {
      setLoading(false);
    }
  }, [projectId, showError, t]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (!overview) return;
    const stage = overview.currentStage;
    setLocalOutputs(overview.outputs?.[stage] ? { ...overview.outputs[stage] } : {});
    const list = overview.checklist?.[stage] ?? [];
    setLocalChecklist(list.map((item) => ({ ...item, stage })) as DeliveryPhaseChecklistItem[]);
    setSelectedStage((prev) => (prev == null ? stage : prev));
    setEditingCustomItemIds(new Set());
  }, [overview?.currentStage, overview?.outputs, overview?.checklist]);

  const currentStage = overview?.currentStage ?? 'pre_poc';
  const stageIndex = STAGES.indexOf(currentStage);
  const nextStage = stageIndex < STAGES.length - 1 ? STAGES[stageIndex + 1] : null;
  const phaseCompleted = overview?.phaseCompleted === true;
  const viewingStage = selectedStage ?? currentStage;
  const isViewingEditable = viewingStage === currentStage && !phaseCompleted;
  const outputKeysForView = OUTPUT_KEYS_BY_STAGE[viewingStage] || [];
  const outputKeys = OUTPUT_KEYS_BY_STAGE[currentStage] || [];
  const requiredIncomplete = (overview?.checklist?.[currentStage] || []).filter((c) => c.isRequired && !c.isCompleted);
  const localRequiredIncomplete = localChecklist.filter((c) => c.isRequired && !c.isCompleted);
  const prePocOutputs = overview?.outputs?.pre_poc ?? {};
  const hasPrerequisiteSet = [
    prePocOutputs.requirements_summary,
    prePocOutputs.usage_scenario,
    prePocOutputs.user_count,
    prePocOutputs.delivery_method_notes
  ].some((value) => String(value ?? '').trim() !== '');
  const progressPercent = phaseCompleted
    ? 100
    : Math.round(((Math.max(stageIndex, 0) + 1) / STAGES.length) * 100);

  useEffect(() => {
    onPrerequisiteSetChange?.(hasPrerequisiteSet);
  }, [hasPrerequisiteSet, onPrerequisiteSetChange]);

  const handleSaveOutputs = async () => {
    try {
      setSavingOutputs(true);
      await api.putDeliveryPhaseOutputs(projectId, currentStage, localOutputs as Record<string, string | number>);
      showNotification(t('common.saveSuccess') || 'Saved', 'success');
      await loadOverview();
    } catch (e: any) {
      showError(e?.message || t('common.saveError') || 'Failed to save');
    } finally {
      setSavingOutputs(false);
    }
  };


  const handleChecklistItemChange = (id: number, updates: Partial<DeliveryPhaseChecklistItem>) => {
    setLocalChecklist((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
    );
  };

  const handleSaveChecklist = async () => {
    try {
      setSavingChecklist(true);
      const payload = localChecklist.map((item) => ({
        id: item.id > 0 ? item.id : undefined,
        stage: currentStage,
        sortOrder: item.sortOrder,
        title: item.title,
        isRequired: item.isRequired,
        isCompleted: item.isCompleted,
        completedAt: item.completedAt,
        note: item.note,
        isSystem: item.isSystem,
        parentId: item.parentId
      }));
      await api.putDeliveryPhaseChecklist(projectId, currentStage, payload as DeliveryPhaseChecklistItem[]);
      showNotification(t('common.saveSuccess') || 'Saved', 'success');
      await loadOverview();
    } catch (e: any) {
      showError(e?.message || t('common.saveError') || 'Failed to save');
    } finally {
      setSavingChecklist(false);
    }
  };

  const handleAddChecklistItem = () => {
    const nextOrder = localChecklist.length > 0 ? Math.max(...localChecklist.map((c) => c.sortOrder)) + 1 : 0;
    const tempId = newItemIdCounter - 1;
    setNewItemIdCounter(tempId);
    setLocalChecklist((prev) => [
      ...prev,
      {
        id: tempId,
        stage: currentStage,
        sortOrder: nextOrder,
        title: '',
        isRequired: false,
        isCompleted: false,
        completedAt: null,
        note: null,
        isSystem: false,
        parentId: null
      }
    ]);
  };

  const handleRemoveChecklistItem = (id: number) => {
    setLocalChecklist((prev) => prev.filter((item) => item.id !== id));
    setEditingCustomItemIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const handleGoLiveComplete = () => {
    showDialog(
      t('project.deliveryPhase.completeConfirmTitle'),
      t('project.deliveryPhase.completeConfirmMessage'),
      'warning',
      () => {
        closeDialog();
        (async () => {
          setCompleting(true);
          try {
            await api.completeDeliveryPhase(projectId);
            showNotification(t('common.saveSuccess') || 'Saved', 'success');
            await loadOverview();
          } catch (e: any) {
            showError(e?.message || t('common.saveError') || 'Failed');
          } finally {
            setCompleting(false);
          }
        })();
      },
      t('project.deliveryPhase.completeConfirm')
    );
  };

  const handleAdvance = async () => {
    if (!nextStage) return;
    if (localRequiredIncomplete.length > 0) {
      showWarning(t('project.deliveryPhase.checklistRequired'));
      return;
    }
    try {
      setAdvancing(true);
      const payload = localChecklist.map((item) => ({
        id: item.id > 0 ? item.id : undefined,
        stage: currentStage,
        sortOrder: item.sortOrder,
        title: item.title,
        isRequired: item.isRequired,
        isCompleted: item.isCompleted,
        completedAt: item.completedAt,
        note: item.note,
        isSystem: item.isSystem,
        parentId: item.parentId
      }));
      await api.putDeliveryPhaseChecklist(projectId, currentStage, payload as DeliveryPhaseChecklistItem[]);
      await api.advanceDeliveryPhase(projectId, nextStage, { force: false });
      showNotification(t('common.saveSuccess') || 'Advanced', 'success');
      await loadOverview();
    } catch (e: any) {
      const msg = e?.message || e?.data?.error;
      if (msg === 'CHECKLIST_REQUIRED') {
        showWarning(t('project.deliveryPhase.checklistRequired'));
      } else {
        showError(msg || t('common.saveError') || 'Failed to advance');
      }
    } finally {
      setAdvancing(false);
    }
  };

  const handleExport = async () => {
    try {
      setExporting(true);
      await api.downloadDeliveryPhaseExport(projectId, 'markdown');
      showNotification(t('common.downloadSuccess') || 'Downloaded', 'success');
    } catch (e: any) {
      showError(e?.message || t('common.loadFailed') || 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  const openPrerequisiteDrawer = () => {
    setPrerequisiteForm({
      requirementsSummary: String(localOutputs.requirements_summary || ''),
      usageScenario: String(localOutputs.usage_scenario || ''),
      userCount: localOutputs.user_count == null ? '' : String(localOutputs.user_count),
      deliveryMethodNotes: String(localOutputs.delivery_method_notes || '')
    });
    setIsPrerequisiteDrawerOpen(true);
  };

  useEffect(() => {
    if (action !== 'addPrerequisite') return;
    if (isViewingEditable && viewingStage === 'pre_poc') {
      openPrerequisiteDrawer();
    } else {
      showWarning(t('project.deliveryPhase.prerequisite.onlyFirstStep') || 'Prerequisite can only be added in editable Pre-POC stage.');
    }
    onActionHandled?.();
  }, [action, isViewingEditable, viewingStage, onActionHandled]);

  const handleSavePrerequisite = async () => {
    const parsedUserCount =
      prerequisiteForm.userCount.trim() === '' ? null : Number(prerequisiteForm.userCount);
    if (parsedUserCount != null && (!Number.isFinite(parsedUserCount) || parsedUserCount < 0)) {
      showWarning(t('project.deliveryPhase.prerequisite.userCountInvalid') || 'User Count must be a valid non-negative number.');
      return;
    }
    const nextOutputs = {
      ...localOutputs,
      requirements_summary: prerequisiteForm.requirementsSummary,
      usage_scenario: prerequisiteForm.usageScenario,
      user_count: parsedUserCount,
      delivery_method_notes: prerequisiteForm.deliveryMethodNotes
    };
    try {
      setSavingPrerequisite(true);
      setLocalOutputs(nextOutputs);
      await api.putDeliveryPhaseOutputs(projectId, currentStage, nextOutputs as Record<string, string | number>);
      showNotification(t('common.saveSuccess') || 'Saved', 'success');
      setIsPrerequisiteDrawerOpen(false);
      await loadOverview();
    } catch (e: any) {
      showError(e?.message || t('common.saveError') || 'Failed to save');
    } finally {
      setSavingPrerequisite(false);
    }
  };

  const handleAddAttachmentClick = () => fileInputRef.current?.click();

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setUploadingAttachment(true);
      const res = await api.uploadFile(file, 'delivery-phase');
      await api.addDeliveryPhaseAttachment(projectId, currentStage, {
        name: file.name,
        filePath: res.filePath ?? res.ossUrl ?? '',
        fileType: res.fileType ?? undefined,
        fileSize: res.fileSize ?? undefined
      });
      showNotification(t('common.saveSuccess') || 'Saved', 'success');
      await loadOverview();
    } catch (err: any) {
      showError(err?.message || t('common.saveError') || 'Upload failed');
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleDeleteAttachment = async (attachmentId: number) => {
    try {
      await api.deleteDeliveryPhaseAttachment(projectId, attachmentId);
      showNotification(t('common.saveSuccess') || 'Removed', 'success');
      await loadOverview();
    } catch (err: any) {
      showError(err?.message || t('common.saveError') || 'Delete failed');
    }
  };

  const handleViewAttachment = async (attachmentId: number) => {
    try {
      const { url } = await api.getDeliveryPhaseAttachmentUrl(projectId, attachmentId);
      window.open(url, '_blank');
    } catch (err: any) {
      showError(err?.message || t('common.loadFailed') || 'Failed to open');
    }
  };

  const stageLabel = (stage: string) => t(`project.deliveryPhase.stage.${stage}`) || stage;
  const toPlainText = (value: unknown) => {
    const html = String(value ?? '').trim();
    if (!html) return '—';
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      const stripped = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      return stripped || '—';
    }
    const temp = document.createElement('div');
    temp.innerHTML = html;
    const text = (temp.textContent || temp.innerText || '').replace(/\s+/g, ' ').trim();
    return text || '—';
  };

  if (loading && !overview) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Stage timeline (modern progress card) */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-base font-semibold text-gray-800">{t('project.deliveryPhase.progressTitle') || 'Delivery Progress'}</h3>
            <p className="text-xs text-gray-500 mt-1">
              {t('project.deliveryPhase.progressHint') || 'Next step unlocks only after all required checklist items are completed in the previous step.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold border border-blue-100">
              <span>{progressPercent}%</span>
            </div>
          </div>
        </div>
        <div className="mt-4 h-2 w-full bg-gray-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <div className="mt-5 flex items-center gap-4 flex-wrap">
          {STAGES.map((stage, idx) => {
            const isActive = stage === currentStage;
            const isPast = stageIndex > idx;
            const isCompleted = isPast || (stage === 'prod' && phaseCompleted);
            const isSelected = stage === viewingStage;
            const requiredRemaining = (overview?.checklist?.[stage] || []).filter((item) => item.isRequired && !item.isCompleted).length;
            const completedAt = isCompleted
              ? (stage === 'prod' && phaseCompleted && overview?.phaseCompletedAt
                  ? overview.phaseCompletedAt
                  : overview?.stageEnteredAt?.[STAGES[idx + 1]] ?? null)
              : null;
            return (
              <React.Fragment key={stage}>
                <button
                  type="button"
                  onClick={() => setSelectedStage(stage)}
                  className={`flex flex-col items-start gap-1 px-4 py-2.5 rounded-xl border text-left text-sm font-medium transition-colors min-w-[7rem] ${
                    isSelected ? 'ring-2 ring-blue-400 ring-offset-1 ' : ''
                  } ${
                    isActive
                      ? 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100 shadow-sm'
                      : isPast
                        ? 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
                        : 'bg-gray-50 border-gray-100 text-gray-400 hover:bg-gray-100'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    {isCompleted ? (
                      <CheckCircle2 size={16} className="text-green-500 flex-shrink-0" />
                    ) : (
                      <Circle size={16} className="flex-shrink-0" />
                    )}
                    <span>{stageLabel(stage)}</span>
                  </span>
                  <span className={`ml-6 text-[11px] font-medium ${requiredRemaining === 0 ? 'text-emerald-600' : 'text-amber-600'}`}>
                    {requiredRemaining === 0
                      ? (t('project.deliveryPhase.stepReady') || 'Ready')
                      : `${requiredRemaining} ${t('project.deliveryPhase.requiredLeft') || 'required left'}`}
                  </span>
                  {completedAt && (
                    <span className="text-xs font-normal text-gray-500 ml-6">
                      {new Date(completedAt).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  )}
                </button>
                {idx < STAGES.length - 1 && (
                  <ChevronRight size={20} className="text-gray-300 flex-shrink-0" />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Stage content: editable (current stage) or read-only (any selected stage) */}
      {isViewingEditable ? (
        <>
          {/* Outputs (editable) */}
          {outputKeys.length > 0 && (
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 min-h-[280px]">
              <h4 className="text-sm font-semibold text-gray-700 mb-4">{t('project.deliveryPhase.outputsTitle')}</h4>
              {currentStage === 'pre_poc' ? (
                <div className="rounded-lg border border-gray-200 bg-white overflow-hidden">
                  {outputKeys.map((key) => {
                    const label = t(`project.deliveryPhase.output.${key}`) || key;
                    const rawValue = localOutputs[key];
                    const display =
                      key === 'user_count'
                        ? (rawValue === null || rawValue === undefined || rawValue === '' ? '—' : String(rawValue))
                        : toPlainText(rawValue);
                    return (
                      <div key={key} className="px-4 py-3 border-b border-gray-100 last:border-b-0">
                        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{label}</div>
                        <div className="mt-1 text-sm text-gray-900 whitespace-pre-wrap break-words">{display}</div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <>
                  <div className="space-y-4">
                    {outputKeys.map((key) => {
                      const label = t(`project.deliveryPhase.output.${key}`) || key;
                      const isNum = key === 'user_count';
                      return (
                        <div key={key}>
                          <label className="block text-xs font-medium text-gray-500 mb-1.5">{label}</label>
                          {isNum ? (
                            <input
                              type="number"
                              value={localOutputs[key] != null ? String(localOutputs[key]) : ''}
                              onChange={(e) =>
                                setLocalOutputs((prev) => ({
                                  ...prev,
                                  [key]: e.target.value === '' ? null : Number(e.target.value)
                                }))
                              }
                              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                            />
                          ) : (
                            <textarea
                              rows={4}
                              value={(localOutputs[key] as string) ?? ''}
                              onChange={(e) => setLocalOutputs((prev) => ({ ...prev, [key]: e.target.value }))}
                              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-y min-h-[5rem]"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={handleSaveOutputs}
                      disabled={savingOutputs}
                      className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium disabled:opacity-70"
                    >
                      {savingOutputs ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                      {t('project.deliveryPhase.save')}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Checklist (template-defined, only completion is editable) */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 min-h-[240px]">
            <h4 className="text-sm font-semibold text-gray-700 mb-4">{t('project.deliveryPhase.checklistTitle')}</h4>
            <ul className="space-y-3">
              {localChecklist.map((item) => (
                <li
                  key={item.id || `new-${item.sortOrder}`}
                  className={`group rounded-xl border p-4 transition-all ${
                    item.isCompleted
                      ? 'border-emerald-200 bg-emerald-50/40'
                      : 'border-gray-200 bg-white hover:border-blue-200 hover:bg-blue-50/30'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={item.isCompleted}
                      onChange={(e) =>
                        handleChecklistItemChange(item.id, {
                          isCompleted: e.target.checked,
                          completedAt: e.target.checked ? new Date().toISOString() : null
                        })
                      }
                      className="h-4.5 w-4.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 flex-shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      {item.isSystem ? (
                        <>
                          <div className="flex items-center flex-wrap gap-2">
                            <span className={`text-sm ${item.isCompleted ? 'text-gray-500 line-through' : 'text-gray-800 font-medium'}`}>
                              {item.title}
                            </span>
                            {item.isRequired ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-700 border border-rose-200">
                                Required
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-600 border border-gray-200">
                                Optional
                              </span>
                            )}
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              item.isCompleted
                                ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
                                : 'bg-amber-100 text-amber-700 border-amber-200'
                            }`}>
                              {item.isCompleted ? 'Done' : 'Pending'}
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="space-y-2">
                          {(item.id < 0 || editingCustomItemIds.has(item.id)) ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={item.title}
                                onChange={(e) => handleChecklistItemChange(item.id, { title: e.target.value })}
                                placeholder={t('project.deliveryPhase.checklist.titlePlaceholder')}
                                className="flex-1 min-w-0 px-2.5 py-1.5 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                              />
                              <label className="inline-flex items-center gap-1 text-xs text-gray-600 whitespace-nowrap">
                                <input
                                  type="checkbox"
                                  checked={item.isRequired}
                                  onChange={(e) => handleChecklistItemChange(item.id, { isRequired: e.target.checked })}
                                  className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                />
                                Required
                              </label>
                              {item.id > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setEditingCustomItemIds((prev) => {
                                    const next = new Set(prev);
                                    next.delete(item.id);
                                    return next;
                                  })}
                                  className="px-2 py-1 text-xs text-gray-600 border border-gray-200 rounded hover:bg-gray-50 transition-colors"
                                >
                                  Done
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleRemoveChecklistItem(item.id)}
                                className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                                title={t('project.deliveryPhase.checklist.deleteItem')}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <span className={`text-sm ${item.isCompleted ? 'text-gray-500 line-through' : 'text-gray-800 font-medium'}`}>
                                {item.title}
                              </span>
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-100 text-indigo-700 border border-indigo-200">
                                Custom
                              </span>
                              {item.isRequired ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-700 border border-rose-200">
                                  Required
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-600 border border-gray-200">
                                  Optional
                                </span>
                              )}
                              <div className="ml-auto inline-flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button
                                  type="button"
                                  onClick={() => setEditingCustomItemIds((prev) => {
                                    const next = new Set(prev);
                                    next.add(item.id);
                                    return next;
                                  })}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-blue-700 border border-blue-200 rounded hover:bg-blue-50 transition-colors"
                                >
                                  <Pencil size={12} />
                                  Modify
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveChecklistItem(item.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-red-700 border border-red-200 rounded hover:bg-red-50 transition-colors"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                      {item.isCompleted && item.completedAt && (
                        <div className="mt-1.5 text-[11px] text-emerald-700">
                          Completed: {new Date(item.completedAt).toLocaleString()}
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleAddChecklistItem}
                className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-300 text-gray-600 rounded-lg hover:bg-gray-50 hover:border-gray-400 transition-colors text-sm font-medium"
              >
                <Plus size={16} /> {t('project.deliveryPhase.checklist.addItem')}
              </button>
              <button
                type="button"
                onClick={handleSaveChecklist}
                disabled={savingChecklist}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium disabled:opacity-70"
              >
                {savingChecklist ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                {t('project.deliveryPhase.save')}
              </button>
            </div>
          </div>

          {/* Attachments (editable) */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 min-h-[120px]">
            <h4 className="text-sm font-semibold text-gray-700 mb-4">{t('project.deliveryPhase.attachmentsTitle')}</h4>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
              onChange={handleFileChange}
              className="hidden"
            />
            <ul className="space-y-2">
              {(overview?.attachments?.[currentStage] ?? []).map((att) => (
                <li key={att.id} className="flex items-center justify-between gap-2 py-2 px-3 rounded-lg border border-gray-100 hover:border-gray-200">
                  <span className="text-sm text-gray-800 truncate flex-1 min-w-0" title={att.name}>{att.name}</span>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => handleViewAttachment(att.id)}
                      className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded"
                      title={t('project.deliveryPhase.attachmentsView')}
                    >
                      <ExternalLink size={16} />
                    </button>
                    {!phaseCompleted && (
                      <button
                        type="button"
                        onClick={() => handleDeleteAttachment(att.id)}
                        className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded"
                        title={t('project.deliveryPhase.attachmentsDelete')}
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {!phaseCompleted && (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={handleAddAttachmentClick}
                  disabled={uploadingAttachment}
                  className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-300 text-gray-600 rounded-lg hover:bg-gray-50 hover:border-gray-400 transition-colors text-sm font-medium disabled:opacity-70"
                >
                  {uploadingAttachment ? <Loader2 size={16} className="animate-spin" /> : <Paperclip size={16} />}
                  {t('project.deliveryPhase.attachmentsAdd')}
                </button>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Read-only view for selected stage */
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden min-h-[280px]">
          <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
              <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                <Pencil size={14} />
              </span>
              <span>{stageLabel(viewingStage)}</span>
              {overview?.stageEnteredAt?.[viewingStage] && (
                <span className="ml-2 text-xs font-normal text-gray-500">
                  {new Date(overview.stageEnteredAt[viewingStage]).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}
                </span>
              )}
            </h3>
            <span className="text-xs text-gray-500">{t('project.deliveryPhase.readOnly')}</span>
          </div>
          <div className="p-6 space-y-5">
            {outputKeysForView.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{t('project.deliveryPhase.outputsTitle')}</h4>
                <div className="space-y-2">
                  {outputKeysForView.map((key) => {
                    const label = t(`project.deliveryPhase.output.${key}`) || key;
                    const val = overview?.outputs?.[viewingStage]?.[key];
                    const display = val === null || val === undefined || val === '' ? '—' : typeof val === 'object' ? JSON.stringify(val) : String(val);
                    return (
                      <div key={key} className="text-sm">
                        <span className="text-gray-500">{label}: </span>
                        <span className="text-gray-800 whitespace-pre-wrap">{display}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {(overview?.checklist?.[viewingStage]?.length ?? 0) > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{t('project.deliveryPhase.checklistTitle')}</h4>
                <ul className="space-y-1.5">
                  {(overview?.checklist?.[viewingStage] ?? []).map((item) => (
                    <li key={item.id} className="flex items-start gap-2 text-sm">
                      {item.isCompleted ? (
                        <CheckCircle2 size={16} className="text-green-500 flex-shrink-0 mt-0.5" />
                      ) : (
                        <Circle size={16} className="text-gray-300 flex-shrink-0 mt-0.5" />
                      )}
                      <span className={item.isCompleted ? 'text-gray-700' : 'text-gray-500'}>{item.title}</span>
                      {item.note && <span className="text-gray-400 block mt-0.5">{item.note}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {(overview?.attachments?.[viewingStage]?.length ?? 0) > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{t('project.deliveryPhase.attachmentsTitle')}</h4>
                <ul className="space-y-1.5">
                  {(overview?.attachments?.[viewingStage] ?? []).map((att) => (
                    <li key={att.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-gray-700 truncate flex-1 min-w-0">{att.name}</span>
                      <button
                        type="button"
                        onClick={() => handleViewAttachment(att.id)}
                        className="flex items-center gap-1 text-blue-600 hover:underline flex-shrink-0"
                      >
                        <ExternalLink size={14} /> {t('project.deliveryPhase.attachmentsView')}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-3">
        {currentStage === 'prod' && !phaseCompleted && (
          <button
            type="button"
            onClick={handleGoLiveComplete}
            disabled={completing}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors text-sm font-medium disabled:opacity-70"
          >
            {completing ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
            {t('project.deliveryPhase.goLiveComplete')}
          </button>
        )}
        {nextStage && (
          <>
            <button
              type="button"
              onClick={handleAdvance}
              disabled={advancing || savingChecklist || localRequiredIncomplete.length > 0}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium disabled:opacity-70"
            >
              {advancing ? <Loader2 size={16} className="animate-spin" /> : <ChevronRight size={16} />}
              {t('project.deliveryPhase.advance')} → {stageLabel(nextStage)}
            </button>
            {localRequiredIncomplete.length > 0 && (
              <span className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {t('project.deliveryPhase.checklistRequired')}
              </span>
            )}
          </>
        )}
        <button
          type="button"
          onClick={handleExport}
          disabled={exporting}
          className="flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors text-sm font-medium disabled:opacity-70"
        >
          {exporting ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
          {t('project.deliveryPhase.export')}
        </button>
      </div>

      <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
      <StandardDrawer
        isOpen={isPrerequisiteDrawerOpen}
        onClose={() => setIsPrerequisiteDrawerOpen(false)}
        title={t('project.deliveryPhase.prerequisite.drawerTitle') || 'Prerequisite'}
        widthClass="WideDrawerWidth"
        footerRightActions={[
          {
            id: 'cancel',
            label: t('common.cancel') || 'Cancel',
            onClick: () => setIsPrerequisiteDrawerOpen(false),
            variant: 'secondary'
          },
          {
            id: 'save',
            label: t('common.save') || 'Save',
            onClick: () => { void handleSavePrerequisite(); },
            variant: 'primary',
            disabled: savingPrerequisite,
            icon: savingPrerequisite ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />
          }
        ]}
      >
        <div className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              {t('project.deliveryPhase.output.requirements_summary') || 'Customer Requirements'}
            </label>
            <RichTextEditor
              value={prerequisiteForm.requirementsSummary}
              onChange={(value) => setPrerequisiteForm((prev) => ({ ...prev, requirementsSummary: value }))}
              placeholder={t('project.deliveryPhase.prerequisite.requirementsPlaceholder') || 'Describe customer requirements...'}
              className="min-h-[180px]"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              {t('project.deliveryPhase.output.usage_scenario') || 'Usage Scenario'}
            </label>
            <RichTextEditor
              value={prerequisiteForm.usageScenario}
              onChange={(value) => setPrerequisiteForm((prev) => ({ ...prev, usageScenario: value }))}
              placeholder={t('project.deliveryPhase.prerequisite.scenarioPlaceholder') || 'Describe usage scenario...'}
              className="min-h-[180px]"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              {t('project.deliveryPhase.output.user_count') || 'User Count'}
            </label>
            <input
              type="number"
              min={0}
              value={prerequisiteForm.userCount}
              onChange={(e) => setPrerequisiteForm((prev) => ({ ...prev, userCount: e.target.value }))}
              placeholder="0"
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              {t('project.deliveryPhase.output.delivery_method_notes') || 'Delivery Method Notes'}
            </label>
            <RichTextEditor
              value={prerequisiteForm.deliveryMethodNotes}
              onChange={(value) => setPrerequisiteForm((prev) => ({ ...prev, deliveryMethodNotes: value }))}
              placeholder={t('project.deliveryPhase.prerequisite.deliveryNotesPlaceholder') || 'Describe delivery method notes...'}
              className="min-h-[180px]"
            />
          </div>
        </div>
      </StandardDrawer>
    </div>
  );
};

export default ProjectDrawerDeliveryPhase;
