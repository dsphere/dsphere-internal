import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import type { NavigateFunction } from 'react-router-dom';
import type { AgenticWorkspace, RDTask, RDTaskFollowUp } from '../../types';
import { Loader2, Sparkles, X } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import ImagePreviewOverlay from '../uicontrols/ImagePreviewOverlay';
import StandardCombox from '../uicontrols/StandardCombox';
import RDTaskFollowUpDrawer from './RDTaskFollowUpDrawer';
import RDTaskToCustomerqaModal, { type ConvertTaskInput } from './RDTaskToCustomerqaModal';
import RDTaskDrawerDispatchPromptModal from './RDTaskDrawerDispatchPromptModal';
import RDTaskDrawerAttachmentPreviewOverlays from './RDTaskDrawerAttachmentPreviewOverlays';

const MARKDOWN_HINT_RE =
    /(^|\n)\s{0,3}(#{1,6}\s|[-*+]\s|\d+\.\s|>\s|```|~~~)|\[[^\]]+\]\([^)]+\)|\|.+\|.+\n\|[\s:-]+\|/m;

export interface RDTaskDrawerPortalsProps {
    t: (key: string) => string;
    navigate: NavigateFunction;
    initialTask: RDTask | null;
    isDispatchPromptModalOpen: boolean;
    setIsDispatchPromptModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
    isDispatchingRdtask: boolean;
    isDispatchPromptLoading: boolean;
    dispatchPromptResolvedProductLine: {
        id: string;
        name: string;
        hasAiCodingProperty: boolean;
        logoUrl: string;
    } | null;
    dispatchPromptProductLineName: string;
    dispatchPromptHasAiProperty: boolean;
    dispatchPromptModelSelectorRef: React.RefObject<HTMLDivElement | null>;
    showDispatchPromptModelSelector: boolean;
    setShowDispatchPromptModelSelector: React.Dispatch<React.SetStateAction<boolean>>;
    dispatchPromptAvailableModels: Array<{ provider: string; modelName: string; hasKey?: boolean }>;
    dispatchPromptActiveModel: { provider: string; modelName: string } | null;
    setDispatchPromptActiveModel: React.Dispatch<React.SetStateAction<{ provider: string; modelName: string } | null>>;
    dispatchPromptUsedProvider: string;
    dispatchPromptUsedModelName: string;
    dispatchPromptError: string;
    dispatchPromptText: string;
    setDispatchPromptText: React.Dispatch<React.SetStateAction<string>>;
    dispatchPromptChineseError: string;
    dispatchPromptChineseText: string;
    handleRegenerateDispatchPrompt: () => Promise<void>;
    handleConfirmDispatchWithPrompt: () => Promise<void>;
    isDeleteConfirmOpen: boolean;
    setIsDeleteConfirmOpen: React.Dispatch<React.SetStateAction<boolean>>;
    confirmDelete: () => void;
    confirmOpen: boolean;
    setConfirmOpen: React.Dispatch<React.SetStateAction<boolean>>;
    confirmAction: () => void;
    confirmMessage: string;
    errorConfirmOpen: boolean;
    setErrorConfirmOpen: React.Dispatch<React.SetStateAction<boolean>>;
    errorConfirmMessage: string;
    isUnsavedConfirmOpen: boolean;
    setIsUnsavedConfirmOpen: React.Dispatch<React.SetStateAction<boolean>>;
    handleConfirmDiscardChanges: () => void;
    isRestoreDraftConfirmOpen: boolean;
    handleRestoreDraft: () => void;
    handleSkipRestoreDraft: () => void;
    isProductDemandCreateConfirmOpen: boolean;
    setIsProductDemandCreateConfirmOpen: React.Dispatch<React.SetStateAction<boolean>>;
    handleConfirmProductDemandCreate: () => void;
    previewFile: { url: string; name: string; type: string } | null;
    setPreviewFile: React.Dispatch<React.SetStateAction<{ url: string; name: string; type: string } | null>>;
    isConvertToCustomerqaOpen: boolean;
    setIsConvertToCustomerqaOpen: React.Dispatch<React.SetStateAction<boolean>>;
    convertTaskPayload: ConvertTaskInput;
    isFollowUpDrawerOpen: boolean;
    setIsFollowUpDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
    editingFollowUp: RDTaskFollowUp | null;
    handleSaveFollowUp: (content: string, followUpId?: string) => Promise<void>;
    // Workflow dispatch modal
    isWorkflowModalOpen?: boolean;
    setIsWorkflowModalOpen?: React.Dispatch<React.SetStateAction<boolean>>;
    workflowPromptText?: string;
    setWorkflowPromptText?: React.Dispatch<React.SetStateAction<string>>;
    workflowPromptError?: string;
    workflowProductLineName?: string;
    workflowProductLineLogoUrl?: string;
    workflowFlowTemplate?: string;
    setWorkflowFlowTemplate?: React.Dispatch<React.SetStateAction<string>>;
    workflowCustomSteps?: Set<string>;
    setWorkflowCustomSteps?: React.Dispatch<React.SetStateAction<Set<string>>>;
    workflowCommand?: string;
    setWorkflowCommand?: React.Dispatch<React.SetStateAction<string>>;
    handleConfirmDispatchWorkflow?: () => Promise<void>;
    handleConfirmDispatchWorkflowLocal?: () => Promise<void>;
    handleDispatchAgenticWorkspaceFromWorkflow?: () => Promise<void>;
    isCreatingAgenticWorkspaceFromWorkflow?: boolean;
    workflowAgenticWorkspaceMode?: 'new' | 'existing';
    setWorkflowAgenticWorkspaceMode?: React.Dispatch<React.SetStateAction<'new' | 'existing'>>;
    workflowExistingAgenticWorkspaces?: AgenticWorkspace[];
    workflowSelectedAgenticWorkspaceId?: string;
    setWorkflowSelectedAgenticWorkspaceId?: React.Dispatch<React.SetStateAction<string>>;
    workflowAgenticWorkspaceLoading?: boolean;
    workflowAgenticWorkspaceLoadError?: string;
    workflowAgenticWorkspaceSelectionError?: string;
    ALL_STEPS?: Array<{ id: string; nameKey: string; groupKey: string; required?: boolean; defaultSkip?: boolean }>;
    STEP_GROUP_KEYS?: string[];
    FLOW_TEMPLATES?: Record<string, { labelKey: string; steps?: string; skipSteps?: string; descKey: string }>;
}

const RDTaskDrawerPortals: React.FC<RDTaskDrawerPortalsProps> = (p) => (
    <>
        <RDTaskDrawerDispatchPromptModal
            t={p.t}
            isOpen={p.isDispatchPromptModalOpen}
            onClose={() => p.setIsDispatchPromptModalOpen(false)}
            isDispatchingRdtask={p.isDispatchingRdtask}
            isDispatchPromptLoading={p.isDispatchPromptLoading}
            dispatchPromptResolvedProductLine={p.dispatchPromptResolvedProductLine}
            dispatchPromptProductLineName={p.dispatchPromptProductLineName}
            dispatchPromptHasAiProperty={p.dispatchPromptHasAiProperty}
            dispatchPromptModelSelectorRef={p.dispatchPromptModelSelectorRef}
            showDispatchPromptModelSelector={p.showDispatchPromptModelSelector}
            setShowDispatchPromptModelSelector={p.setShowDispatchPromptModelSelector}
            dispatchPromptAvailableModels={p.dispatchPromptAvailableModels}
            dispatchPromptActiveModel={p.dispatchPromptActiveModel}
            setDispatchPromptActiveModel={p.setDispatchPromptActiveModel}
            dispatchPromptUsedProvider={p.dispatchPromptUsedProvider}
            dispatchPromptUsedModelName={p.dispatchPromptUsedModelName}
            dispatchPromptError={p.dispatchPromptError}
            dispatchPromptText={p.dispatchPromptText}
            setDispatchPromptText={p.setDispatchPromptText}
            dispatchPromptChineseError={p.dispatchPromptChineseError}
            dispatchPromptChineseText={p.dispatchPromptChineseText}
            onRegenerate={p.handleRegenerateDispatchPrompt}
            onConfirm={p.handleConfirmDispatchWithPrompt}
        />
        <ConfirmDialog
            isOpen={p.isDeleteConfirmOpen}
            title={p.t('rdtask.drawer.delete')}
            message={p.t('rdtask.drawer.deleteConfirm')}
            onConfirm={p.confirmDelete}
            onCancel={() => p.setIsDeleteConfirmOpen(false)}
            confirmText={p.t('rdtask.drawer.delete')}
            variant="danger"
        />
        <ConfirmDialog
            isOpen={p.confirmOpen}
            onCancel={() => p.setConfirmOpen(false)}
            onConfirm={p.confirmAction}
            title={p.t('rdtask.drawer.delete')}
            message={p.confirmMessage}
            confirmText={p.t('common.delete')}
            variant="danger"
        />
        <ConfirmDialog
            isOpen={p.isUnsavedConfirmOpen}
            title={p.t('rdtask.drawer.unsavedChangesTitle')}
            message={p.t('rdtask.drawer.unsavedChangesConfirm')}
            onConfirm={p.handleConfirmDiscardChanges}
            onCancel={() => p.setIsUnsavedConfirmOpen(false)}
            confirmText={p.t('rdtask.drawer.close')}
            variant="warning"
        />
        <ConfirmDialog
            isOpen={p.isRestoreDraftConfirmOpen}
            title={p.t('rdtask.drawer.restoreDraftTitle')}
            message={p.t('rdtask.drawer.restoreDraft')}
            onConfirm={p.handleRestoreDraft}
            onCancel={p.handleSkipRestoreDraft}
            confirmText={p.t('common.confirm')}
            cancelText={p.t('common.cancel')}
            variant="warning"
        />
        <ConfirmDialog
            isOpen={p.isProductDemandCreateConfirmOpen}
            title={p.t('rdtask.drawer.productDemandConfirmTitle')}
            message={p.t('rdtask.drawer.productDemandConfirmMessage')}
            onConfirm={p.handleConfirmProductDemandCreate}
            onCancel={() => p.setIsProductDemandCreateConfirmOpen(false)}
            confirmText={p.t('common.confirm')}
            cancelText={p.t('common.cancel')}
            variant="warning"
        />
        <ConfirmDialog
            isOpen={p.errorConfirmOpen}
            title={p.t('rdtask.drawer.saveErrorTitle')}
            message={p.errorConfirmMessage}
            onConfirm={() => p.setErrorConfirmOpen(false)}
            onCancel={() => p.setErrorConfirmOpen(false)}
            confirmText={p.t('common.ok')}
            variant="danger"
        />
        <ImagePreviewOverlay
            isOpen={Boolean(p.previewFile?.type?.includes('image'))}
            imageUrl={p.previewFile?.type?.includes('image') ? p.previewFile.url : ''}
            imageAlt={p.previewFile?.name || p.t('common.preview')}
            onClose={() => p.setPreviewFile(null)}
        />
        <RDTaskDrawerAttachmentPreviewOverlays
            previewFile={p.previewFile}
            onClose={() => p.setPreviewFile(null)}
            videoNotSupportedLabel={p.t('rdtask.drawer.videoNotSupported')}
        />
        <RDTaskToCustomerqaModal
            isOpen={p.isConvertToCustomerqaOpen}
            onClose={() => p.setIsConvertToCustomerqaOpen(false)}
            task={p.convertTaskPayload}
            onCreated={(entryId) => {
                p.navigate(`/knowledge/${entryId}`);
            }}
        />
        {p.isFollowUpDrawerOpen && p.initialTask && (
            <RDTaskFollowUpDrawer
                isOpen={p.isFollowUpDrawerOpen}
                onClose={() => p.setIsFollowUpDrawerOpen(false)}
                task={p.initialTask}
                followUp={p.editingFollowUp}
                onSave={p.handleSaveFollowUp}
            />
        )}
        {/* ─── Workflow Dispatch Modal ─── */}
        {p.isWorkflowModalOpen && p.setIsWorkflowModalOpen && createPortal(
            <WorkflowDispatchModal
                t={p.t}
                isDispatchingRdtask={p.isDispatchingRdtask}
                workflowPromptText={p.workflowPromptText || ''}
                setWorkflowPromptText={p.setWorkflowPromptText!}
                workflowPromptError={p.workflowPromptError || ''}
                workflowProductLineName={p.workflowProductLineName || ''}
                workflowProductLineLogoUrl={p.workflowProductLineLogoUrl || ''}
                workflowFlowTemplate={p.workflowFlowTemplate || 'full'}
                setWorkflowFlowTemplate={p.setWorkflowFlowTemplate!}
                workflowCustomSteps={p.workflowCustomSteps || new Set()}
                setWorkflowCustomSteps={p.setWorkflowCustomSteps!}
                workflowCommand={p.workflowCommand || '#prd'}
                setWorkflowCommand={p.setWorkflowCommand!}
                handleConfirmDispatchWorkflow={p.handleConfirmDispatchWorkflow!}
                handleConfirmDispatchWorkflowLocal={p.handleConfirmDispatchWorkflowLocal}
                handleDispatchAgenticWorkspaceFromWorkflow={p.handleDispatchAgenticWorkspaceFromWorkflow}
                isCreatingAgenticWorkspaceFromWorkflow={p.isCreatingAgenticWorkspaceFromWorkflow}
                workflowAgenticWorkspaceMode={p.workflowAgenticWorkspaceMode || 'new'}
                setWorkflowAgenticWorkspaceMode={p.setWorkflowAgenticWorkspaceMode!}
                workflowExistingAgenticWorkspaces={p.workflowExistingAgenticWorkspaces || []}
                workflowSelectedAgenticWorkspaceId={p.workflowSelectedAgenticWorkspaceId || ''}
                setWorkflowSelectedAgenticWorkspaceId={p.setWorkflowSelectedAgenticWorkspaceId!}
                workflowAgenticWorkspaceLoading={Boolean(p.workflowAgenticWorkspaceLoading)}
                workflowAgenticWorkspaceLoadError={p.workflowAgenticWorkspaceLoadError || ''}
                workflowAgenticWorkspaceSelectionError={p.workflowAgenticWorkspaceSelectionError || ''}
                onClose={() => p.setIsWorkflowModalOpen!(false)}
                ALL_STEPS={p.ALL_STEPS || []}
                STEP_GROUP_KEYS={p.STEP_GROUP_KEYS || []}
                FLOW_TEMPLATES={p.FLOW_TEMPLATES || {}}
            />,
            document.body
        )}
    </>
);

// ─── Inline Workflow Modal ───────────────────────────────────
interface WorkflowModalProps {
    t: (key: string) => string;
    isDispatchingRdtask: boolean;
    workflowPromptText: string;
    setWorkflowPromptText: React.Dispatch<React.SetStateAction<string>>;
    workflowPromptError: string;
    workflowProductLineName: string;
    workflowProductLineLogoUrl: string;
    workflowFlowTemplate: string;
    setWorkflowFlowTemplate: React.Dispatch<React.SetStateAction<string>>;
    workflowCustomSteps: Set<string>;
    setWorkflowCustomSteps: React.Dispatch<React.SetStateAction<Set<string>>>;
    workflowCommand: string;
    setWorkflowCommand: React.Dispatch<React.SetStateAction<string>>;
    handleConfirmDispatchWorkflow: () => Promise<void>;
    handleConfirmDispatchWorkflowLocal?: () => Promise<void>;
    handleDispatchAgenticWorkspaceFromWorkflow?: () => Promise<void>;
    isCreatingAgenticWorkspaceFromWorkflow?: boolean;
    workflowAgenticWorkspaceMode: 'new' | 'existing';
    setWorkflowAgenticWorkspaceMode: React.Dispatch<React.SetStateAction<'new' | 'existing'>>;
    workflowExistingAgenticWorkspaces: AgenticWorkspace[];
    workflowSelectedAgenticWorkspaceId: string;
    setWorkflowSelectedAgenticWorkspaceId: React.Dispatch<React.SetStateAction<string>>;
    workflowAgenticWorkspaceLoading: boolean;
    workflowAgenticWorkspaceLoadError: string;
    workflowAgenticWorkspaceSelectionError: string;
    onClose: () => void;
    ALL_STEPS: Array<{ id: string; nameKey: string; groupKey: string; required?: boolean; defaultSkip?: boolean }>;
    STEP_GROUP_KEYS: string[];
    FLOW_TEMPLATES: Record<string, { labelKey: string; steps?: string; skipSteps?: string; descKey: string }>;
}

const WorkflowDispatchModal: React.FC<WorkflowModalProps> = (m) => {
    const [isAgenticDestinationModalOpen, setIsAgenticDestinationModalOpen] = useState(false);
    const paramsText = String(m.workflowPromptText || '').trim();
    const paramsLooksLikeMarkdown = MARKDOWN_HINT_RE.test(paramsText);
    const CMD_OPTIONS: { value: string; labelKey: string; descKey: string }[] = [
        { value: '#prd', labelKey: 'rdtask.drawer.dispatch.cmd.prd', descKey: 'rdtask.drawer.dispatch.cmd.prdDesc' },
        { value: '#gen', labelKey: 'rdtask.drawer.dispatch.cmd.gen', descKey: 'rdtask.drawer.dispatch.cmd.genDesc' },
        { value: '#edit', labelKey: 'rdtask.drawer.dispatch.cmd.edit', descKey: 'rdtask.drawer.dispatch.cmd.editDesc' },
    ];

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 backdrop-blur-sm">
            <div className="w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl">
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-white to-indigo-50 rounded-t-2xl">
                    <div>
                        <h3 className="inline-flex items-center gap-2 text-lg font-semibold text-gray-900">
                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-violet-100 text-violet-700 border border-violet-200">
                                <Sparkles size={14} />
                            </span>
                            {m.t('rdtask.drawer.dispatch.title')}
                        </h3>
                        {m.workflowProductLineName && (
                            <span className="text-xs text-gray-500 mt-0.5 inline-flex items-center gap-2">
                                {m.workflowProductLineLogoUrl ? (
                                    <img
                                        src={m.workflowProductLineLogoUrl}
                                        alt={m.workflowProductLineName}
                                        className="w-4 h-4 rounded object-contain border border-gray-200 bg-white"
                                    />
                                ) : (
                                    <span className="w-4 h-4 rounded bg-gray-100 border border-gray-200" aria-hidden />
                                )}
                                <span>{m.workflowProductLineName}</span>
                            </span>
                        )}
                    </div>
                    <button type="button" onClick={m.onClose} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors text-gray-500">
                        <X size={18} />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 bg-gray-50/60">
                    {/* Command selection */}
                    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                        <label className="block text-xs font-semibold uppercase tracking-wide text-gray-600 mb-3">{m.t('rdtask.drawer.dispatch.executionMode')}</label>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                            {CMD_OPTIONS.map(opt => (
                                <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => m.setWorkflowCommand(opt.value)}
                                    className={`p-3 rounded-lg border text-left transition-all ${m.workflowCommand === opt.value ? 'border-blue-300 bg-blue-50 ring-1 ring-blue-200 shadow-sm' : 'border-gray-200 hover:border-blue-300 bg-white hover:bg-blue-50/40'}`}
                                >
                                    <div className="text-sm font-medium text-gray-800">{m.t(opt.labelKey)}</div>
                                    <div className="text-xs text-gray-500 mt-1">{m.t(opt.descKey)}</div>
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Flow template */}
                    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                        <label className="block text-xs font-semibold uppercase tracking-wide text-gray-600 mb-3">{m.t('rdtask.drawer.dispatch.flowTemplate')}</label>
                        <div className="flex flex-wrap gap-2">
                            {Object.entries(m.FLOW_TEMPLATES).map(([key, tpl]) => (
                                <button
                                    key={key}
                                    type="button"
                                    onClick={() => m.setWorkflowFlowTemplate(key)}
                                    className={`px-3 py-1.5 text-xs rounded-full border transition-all ${m.workflowFlowTemplate === key ? 'border-blue-300 bg-blue-50 text-blue-700 font-medium' : 'border-gray-200 text-gray-600 hover:border-blue-300 hover:text-blue-700'}`}
                                >
                                    {m.t(tpl.labelKey)}
                                </button>
                            ))}
                        </div>
                        {m.FLOW_TEMPLATES[m.workflowFlowTemplate] && (
                            <p className="text-xs text-gray-500 mt-2">{m.t(m.FLOW_TEMPLATES[m.workflowFlowTemplate].descKey)}</p>
                        )}
                    </div>

                    {/* Custom steps (only when custom template) */}
                    {m.workflowFlowTemplate === 'custom' && (
                        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                            <label className="block text-xs font-semibold uppercase tracking-wide text-gray-600 mb-3">{m.t('rdtask.drawer.dispatch.stepSelection')}</label>
                            {m.STEP_GROUP_KEYS.map(groupKey => {
                                const groupSteps = m.ALL_STEPS.filter(s => s.groupKey === groupKey);
                                if (!groupSteps.length) return null;
                                return (
                                    <div key={groupKey} className="mb-3">
                                        <div className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide mb-1.5">{m.t(groupKey)}</div>
                                        <div className="flex flex-wrap gap-2">
                                            {groupSteps.map(step => {
                                                const checked = m.workflowCustomSteps.has(step.id);
                                                return (
                                                    <label
                                                        key={step.id}
                                                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border cursor-pointer transition-all select-none ${step.required ? 'border-blue-300 bg-blue-50 text-blue-700 cursor-not-allowed opacity-85' : checked ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-gray-200 text-gray-600 hover:border-blue-300'}`}
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            checked={checked || !!step.required}
                                                            disabled={!!step.required}
                                                            onChange={() => {
                                                                if (step.required) return;
                                                                m.setWorkflowCustomSteps(prev => {
                                                                    const next = new Set(prev);
                                                                    if (next.has(step.id)) next.delete(step.id);
                                                                    else next.add(step.id);
                                                                    return next;
                                                                });
                                                            }}
                                                            className="sr-only"
                                                        />
                                                        <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${checked || step.required ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-gray-300'}`}>
                                                            {(checked || step.required) && <span className="text-[10px]">✓</span>}
                                                        </span>
                                                        <span>{step.id} - {m.t(step.nameKey)}</span>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {/* Preview — body is built in useRDTaskDrawer.buildParamsMd (includes ## callbacks (v1)) */}
                    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                        <label className="block text-xs font-semibold uppercase tracking-wide text-gray-600 mb-1">{m.t('rdtask.drawer.dispatch.paramsMdPreview')}</label>
                        <p className="text-xs text-gray-500 mb-2">{m.t('rdtask.drawer.dispatch.callbacksV1Hint')}</p>
                        {paramsText ? (
                            paramsLooksLikeMarkdown ? (
                                <article className="max-h-80 overflow-y-auto rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 break-words leading-7 [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-gray-900 [&_h1]:mb-3 [&_h1]:mt-6 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-gray-900 [&_h2]:mb-2 [&_h2]:mt-5 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-gray-900 [&_h3]:mb-2 [&_h3]:mt-4 [&_p]:my-2 [&_ul]:list-disc [&_ul]:my-2 [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:my-2 [&_ol]:pl-6 [&_li]:my-1 [&_a]:text-blue-600 [&_a]:underline [&_a:hover]:text-blue-700 [&_blockquote]:border-l-4 [&_blockquote]:border-gray-300 [&_blockquote]:pl-3 [&_blockquote]:text-gray-600 [&_hr]:my-5 [&_hr]:border-gray-200 [&_table]:w-full [&_table]:border-collapse [&_table]:text-left [&_th]:border [&_th]:border-gray-200 [&_th]:bg-gray-100 [&_th]:px-3 [&_th]:py-2 [&_th]:font-semibold [&_td]:border [&_td]:border-gray-200 [&_td]:px-3 [&_td]:py-2 [&_code]:rounded [&_code]:bg-gray-100 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[13px] [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-gray-200 [&_pre]:bg-gray-950 [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-gray-100">
                                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                        {paramsText}
                                    </ReactMarkdown>
                                </article>
                            ) : (
                                <div className="max-h-80 overflow-y-auto rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 whitespace-pre-wrap break-words">
                                    {paramsText}
                                </div>
                            )
                        ) : (
                            <div className="max-h-80 overflow-y-auto rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-500">
                                -
                            </div>
                        )}
                        {m.workflowPromptError && <p className="text-xs text-red-500 mt-1">{m.workflowPromptError}</p>}
                    </div>
                </div>

                {/* Footer */}
                <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-200 bg-white rounded-b-2xl">
                    <button
                        type="button"
                        onClick={m.onClose}
                        className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                    >
                        {m.t('common.cancel')}
                    </button>
                    {/* {typeof m.handleConfirmDispatchWorkflowLocal === 'function' && (
                        <button
                            type="button"
                            onClick={() => { void m.handleConfirmDispatchWorkflowLocal?.(); }}
                            disabled={m.isDispatchingRdtask}
                            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-60"
                        >
                            {m.isDispatchingRdtask && <Loader2 size={14} className="animate-spin" />}
                            {m.t('rdtask.drawer.dispatch.confirmLocal')}
                        </button>
                    )} */}
                    {typeof m.handleDispatchAgenticWorkspaceFromWorkflow === 'function' && (
                        <button
                            type="button"
                            onClick={() => setIsAgenticDestinationModalOpen(true)}
                            disabled={m.isDispatchingRdtask || m.isCreatingAgenticWorkspaceFromWorkflow}
                            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 rounded-lg hover:from-violet-500 hover:to-fuchsia-500 transition-colors disabled:opacity-60"
                        >
                            {(m.isDispatchingRdtask || m.isCreatingAgenticWorkspaceFromWorkflow) && <Loader2 size={14} className="animate-spin" />}
                            {m.t('rdtask.drawer.dispatch.confirmAgenticWorkspace')}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => { void m.handleConfirmDispatchWorkflow(); }}
                        disabled={m.isDispatchingRdtask}
                        className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-gradient-to-r from-blue-600 to-violet-600 rounded-lg hover:from-blue-500 hover:to-violet-500 transition-colors disabled:opacity-60"
                    >
                        {m.isDispatchingRdtask && <Loader2 size={14} className="animate-spin" />}
                        {m.t('rdtask.drawer.dispatch.confirm')}
                    </button>
                </div>
            </div>

            {isAgenticDestinationModalOpen && typeof m.handleDispatchAgenticWorkspaceFromWorkflow === 'function' && (
                <>
                    <div className="fixed inset-0 z-[70] bg-black/50" onClick={() => setIsAgenticDestinationModalOpen(false)} />
                    <div className="fixed inset-0 z-[71] flex items-center justify-center p-4">
                        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-visible">
                            <div className="px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-violet-50 to-blue-50 flex items-center justify-between">
                                <div>
                                    <h3 className="text-xl font-bold text-gray-900">
                                        {m.t('rdtask.drawer.dispatch.agenticWorkspaceDestinationTitle')}
                                    </h3>
                                    <p className="text-sm text-gray-600">
                                        {m.t('rdtask.drawer.dispatch.agenticWorkspaceDestinationSubtitle')}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setIsAgenticDestinationModalOpen(false)}
                                    className="p-2 rounded-lg text-gray-500 hover:bg-white/70 transition-colors"
                                >
                                    <X size={18} />
                                </button>
                            </div>

                            <div className="p-6 space-y-3 overflow-visible">
                                <button
                                    type="button"
                                    onClick={() => m.setWorkflowAgenticWorkspaceMode('new')}
                                    className={`w-full rounded-xl border p-4 text-left transition-all ${m.workflowAgenticWorkspaceMode === 'new'
                                        ? 'border-violet-300 bg-violet-50 shadow-sm'
                                        : 'border-gray-200 bg-white hover:border-violet-200 hover:bg-violet-50/40'
                                        }`}
                                >
                                    <div className="text-sm font-semibold text-gray-900">
                                        {m.t('rdtask.drawer.dispatch.agenticWorkspaceDestinationNew')}
                                    </div>
                                    <p className="mt-1 text-xs text-gray-600">
                                        {m.t('rdtask.drawer.dispatch.agenticWorkspaceDestinationNewDesc')}
                                    </p>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => m.setWorkflowAgenticWorkspaceMode('existing')}
                                    className={`w-full rounded-xl border p-4 text-left transition-all ${m.workflowAgenticWorkspaceMode === 'existing'
                                        ? 'border-blue-300 bg-blue-50 shadow-sm'
                                        : 'border-gray-200 bg-white hover:border-blue-200 hover:bg-blue-50/40'
                                        }`}
                                >
                                    <div className="text-sm font-semibold text-gray-900">
                                        {m.t('rdtask.drawer.dispatch.agenticWorkspaceDestinationExisting')}
                                    </div>
                                    <p className="mt-1 text-xs text-gray-600">
                                        {m.t('rdtask.drawer.dispatch.agenticWorkspaceDestinationExistingDesc')}
                                    </p>
                                </button>

                                {m.workflowAgenticWorkspaceMode === 'existing' && (
                                    <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-2">
                                        <StandardCombox
                                            mode="single"
                                            value={m.workflowSelectedAgenticWorkspaceId}
                                            onChange={(value) => m.setWorkflowSelectedAgenticWorkspaceId(String(value || ''))}
                                            disabled={m.workflowAgenticWorkspaceLoading}
                                            placeholder={m.t('rdtask.drawer.dispatch.agenticWorkspaceSelectPlaceholder')}
                                            noResultsLabel={m.t('rdtask.drawer.dispatch.agenticWorkspaceNoExisting')}
                                            options={m.workflowExistingAgenticWorkspaces.map((workspace) => ({
                                                value: workspace.id,
                                                label: workspace.name,
                                                description: workspace.workspaceType === 'rdtask' ? 'RD Task Workspace' : 'Generic Workspace'
                                            }))}
                                        />
                                        {m.workflowAgenticWorkspaceLoading && (
                                            <p className="text-xs text-gray-500">{m.t('common.loadingGeneric')}</p>
                                        )}
                                        {m.workflowAgenticWorkspaceLoadError && (
                                            <p className="text-xs text-red-600">{m.workflowAgenticWorkspaceLoadError}</p>
                                        )}
                                        {!m.workflowAgenticWorkspaceLoading && !m.workflowAgenticWorkspaceLoadError && m.workflowExistingAgenticWorkspaces.length === 0 && (
                                            <p className="text-xs text-gray-500">{m.t('rdtask.drawer.dispatch.agenticWorkspaceNoExisting')}</p>
                                        )}
                                        {m.workflowAgenticWorkspaceSelectionError && (
                                            <p className="text-xs text-red-600">{m.workflowAgenticWorkspaceSelectionError}</p>
                                        )}
                                    </div>
                                )}
                            </div>

                            <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex items-center justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setIsAgenticDestinationModalOpen(false)}
                                    className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 bg-white hover:bg-gray-100 text-sm font-medium"
                                >
                                    {m.t('common.cancel')}
                                </button>
                                <button
                                    type="button"
                                    onClick={async () => {
                                        await m.handleDispatchAgenticWorkspaceFromWorkflow?.();
                                    }}
                                    disabled={m.isDispatchingRdtask || m.isCreatingAgenticWorkspaceFromWorkflow}
                                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 text-white hover:bg-violet-700 text-sm font-medium shadow-sm disabled:opacity-60"
                                >
                                    {(m.isDispatchingRdtask || m.isCreatingAgenticWorkspaceFromWorkflow) && <Loader2 size={14} className="animate-spin" />}
                                    {m.t('common.confirm')}
                                </button>
                            </div>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
};

export default RDTaskDrawerPortals;
