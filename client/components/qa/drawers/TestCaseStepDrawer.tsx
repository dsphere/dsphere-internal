import React from 'react';
import { ClipboardList, ListChecks, Loader2, Workflow } from 'lucide-react';
import RichTextEditor from '../../uicontrols/RichTextEditor';
import UiButton from '../../uicontrols/UiButton';
import WorkflowStepTimeline from '../step-workflow/WorkflowStepTimeline';
import StepDrawerFooter from '../step-workflow/StepDrawerFooter';
import { StepFormState } from '../step-workflow/stepWorkflowActions';
import { WorkflowFilterParam, WorkflowRecordingSelectOption, WorkflowStepCardTab } from '../step-workflow/workflowUtils';
import { BrowserWorkflowRecordingDetail, QATestStepAssertionBundle, QATestStepWorkflowRouteStepOverride } from '../../../types';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import StandardCombox from '../../uicontrols/StandardCombox';

type TestCaseStepDrawerProps = {
    isOpen: boolean;
    onClose: () => void;
    editingStepIndex: number | null;
    totalStepCount: number;
    caseTitle: string;
    preconditionsText: string;
    stepDrawerTab: 'details' | 'workflow';
    setStepDrawerTab: React.Dispatch<React.SetStateAction<'details' | 'workflow'>>;
    workflowSideTab: 'filters' | 'assertions';
    setWorkflowSideTab: React.Dispatch<React.SetStateAction<'filters' | 'assertions'>>;
    stepForm: StepFormState;
    setStepForm: React.Dispatch<React.SetStateAction<StepFormState>>;
    workflowRecordingSelectOptions: WorkflowRecordingSelectOption[];
    activeWorkflowRecordingOption: WorkflowRecordingSelectOption | null;
    stepWorkflowLoading: boolean;
    workflowDetailLoading: boolean;
    workflowDetail: BrowserWorkflowRecordingDetail | null;
    workflowStepCardTabByKey: Record<string, WorkflowStepCardTab>;
    setWorkflowStepCardTabByKey: React.Dispatch<React.SetStateAction<Record<string, WorkflowStepCardTab>>>;
    activeWorkflowFilterParams: WorkflowFilterParam[];
    activeWorkflowOverrideMap: Record<string, string | number | boolean>;
    handleSelectWorkflowRecording: (recordingIdRaw: string) => Promise<void>;
    upsertWorkflowFilterParamOverride: (paramId: string, value: string | number | boolean | null) => void;
    applyRandomFilterParams: () => void;
    applyDatabaseAssertionPreset: () => void;
    workflowAssertionInput: string;
    setWorkflowAssertionInput: React.Dispatch<React.SetStateAction<string>>;
    applyWorkflowAssertionInput: (rawText: string) => void;
    workflowAssertionInputError: string;
    resolveWorkflowStepAssertionOverride: (
        workflowStep: BrowserWorkflowRecordingDetail['steps'][number],
        index: number
    ) => QATestStepAssertionBundle | undefined;
    upsertWorkflowStepAssertionOverride: (
        workflowStep: BrowserWorkflowRecordingDetail['steps'][number],
        index: number,
        assertions: QATestStepAssertionBundle | undefined
    ) => void;
    resolveWorkflowStepRouteOverride: (
        workflowStep: BrowserWorkflowRecordingDetail['steps'][number],
        index: number
    ) => QATestStepWorkflowRouteStepOverride | undefined;
    upsertWorkflowStepRouteOverride: (
        workflowStep: BrowserWorkflowRecordingDetail['steps'][number],
        index: number,
        patch: { description?: string; deleted?: boolean }
    ) => void;
    screenshotSrc: (ossKey?: string | null) => string;
    openImagePreview: (url: string, alt: string) => void;
    onSave: () => void;
    onDelete: () => void;
    t: (key: string) => string;
};

const TestCaseStepDrawer: React.FC<TestCaseStepDrawerProps> = ({
    isOpen,
    onClose,
    editingStepIndex,
    totalStepCount,
    caseTitle,
    preconditionsText,
    stepDrawerTab,
    setStepDrawerTab,
    workflowSideTab,
    setWorkflowSideTab,
    stepForm,
    setStepForm,
    workflowRecordingSelectOptions,
    activeWorkflowRecordingOption,
    stepWorkflowLoading,
    workflowDetailLoading,
    workflowDetail,
    workflowStepCardTabByKey,
    setWorkflowStepCardTabByKey,
    activeWorkflowFilterParams,
    activeWorkflowOverrideMap,
    handleSelectWorkflowRecording,
    upsertWorkflowFilterParamOverride,
    applyRandomFilterParams,
    applyDatabaseAssertionPreset,
    workflowAssertionInput,
    setWorkflowAssertionInput,
    applyWorkflowAssertionInput,
    workflowAssertionInputError,
    resolveWorkflowStepAssertionOverride,
    upsertWorkflowStepAssertionOverride,
    resolveWorkflowStepRouteOverride,
    upsertWorkflowStepRouteOverride,
    screenshotSrc,
    openImagePreview,
    onSave,
    onDelete,
    t
}) => {
    if (!isOpen) return null;
    const isEditingStep = editingStepIndex != null;
    const stepNumber = isEditingStep ? Number(editingStepIndex) + 1 : Number(totalStepCount) + 1;
    const stepDrawerTitle = isEditingStep
        ? `${t('qa.action.editStep') || 'Edit Step'} #${stepNumber}`
        : `${t('qa.action.addStep') || 'Add Step'} #${stepNumber}`;
    const recordingOptions = [
        { value: '', label: t('qa.workflow.selectRecording') || 'Select Recording' },
        ...workflowRecordingSelectOptions.map((option) => ({
            value: option.id,
            label: `${option.linked ? 'Linked' : 'Recorded'} · ${option.taskDescription || option.id}`,
        })),
    ];
    const booleanOptions = [
        { value: '', label: t('qa.workflow.useRecordedDefault') || 'Use Recorded Default' },
        { value: 'true', label: 'True' },
        { value: 'false', label: 'False' },
    ];

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={stepDrawerTitle}
            subtitle={caseTitle || t('qa.case.new')}
            headerIcon={<ClipboardList size={22} />}
            widthClass="w-full md:w-[80vw] md:min-w-[800px]"
            headerTabItems={[
                {
                    id: 'workflow',
                    label: t('qa.tab.workflow') || 'Workflow',
                    icon: <Workflow size={14} />,
                    isActive: stepDrawerTab === 'workflow',
                    onClick: () => {
                        setStepDrawerTab('workflow');
                        setWorkflowSideTab('filters');
                    }
                },
                {
                    id: 'details',
                    label: t('qa.tab.details'),
                    icon: <ListChecks size={14} />,
                    isActive: stepDrawerTab === 'details',
                    onClick: () => setStepDrawerTab('details')
                }
            ]}
            footer={(
                <StepDrawerFooter
                    editingStepIndex={editingStepIndex}
                    onDelete={onDelete}
                    onCancel={onClose}
                    onSave={onSave}
                    t={t}
                />
            )}
        >
            <div className="space-y-5">
                    {stepDrawerTab === 'details' ? (
                        <>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.preconditions')}</label>
                                <div className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 text-gray-600 text-sm min-h-[74px] whitespace-pre-wrap">
                                    {preconditionsText || '-'}
                                </div>
                            </div>
                            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.operation')}</label>
                                    <RichTextEditor
                                        value={stepForm.stepDescription}
                                        onChange={(value) => setStepForm((prev) => ({ ...prev, stepDescription: value }))}
                                        placeholder={t('qa.field.operation')}
                                        className="min-h-[150px]"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.expectedResult')}</label>
                                    <RichTextEditor
                                        value={stepForm.expectedResult}
                                        onChange={(value) => setStepForm((prev) => ({ ...prev, expectedResult: value }))}
                                        placeholder={t('qa.field.expectedResult')}
                                        className="min-h-[150px]"
                                    />
                                </div>
                            </div>
                        </>
                    ) : (
                        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-4 min-h-[560px]">
                                <div className="bg-white border border-gray-200 rounded-lg p-5 space-y-5">
                                    <div className="space-y-2 pb-4 border-b border-gray-200">
                                        <StandardCombox
                                            options={recordingOptions}
                                            value={String(stepForm.activeWorkflowRecordingId || '')}
                                            onChange={(value) => {
                                                void handleSelectWorkflowRecording(String(value || ''));
                                            }}
                                            className="w-full"
                                        />
                                        <div className="flex items-center justify-between gap-2 text-xs text-gray-500">
                                            <span>Total recordings: {workflowRecordingSelectOptions.length}</span>
                                            {stepWorkflowLoading ? (
                                                <span className="inline-flex items-center gap-1.5">
                                                    <Loader2 size={12} className="animate-spin" />
                                                    Loading...
                                                </span>
                                            ) : null}
                                        </div>
                                        {!stepWorkflowLoading && workflowRecordingSelectOptions.length <= 0 ? (
                                            <div className="text-sm text-gray-500 border border-dashed border-gray-300 rounded-lg p-3">
                                                No workflow recording found for this step yet.
                                            </div>
                                        ) : null}
                                        {activeWorkflowRecordingOption ? (
                                            <div className="text-xs text-gray-600 border border-gray-200 bg-gray-50 rounded-lg p-2.5 space-y-1">
                                                <div className="break-all text-gray-700">{activeWorkflowRecordingOption.id}</div>
                                                <div className="text-gray-500">{activeWorkflowRecordingOption.taskDescription || '-'}</div>
                                            </div>
                                        ) : null}
                                    </div>
                                    <div className="space-y-3">
                                        <div className="text-sm font-semibold text-gray-700">Workflow Steps</div>
                                        <WorkflowStepTimeline
                                            workflowDetailLoading={workflowDetailLoading}
                                            workflowDetail={workflowDetail}
                                            workflowStepCardTabByKey={workflowStepCardTabByKey}
                                            setWorkflowStepCardTabByKey={setWorkflowStepCardTabByKey}
                                            resolveWorkflowStepAssertionOverride={resolveWorkflowStepAssertionOverride}
                                            upsertWorkflowStepAssertionOverride={upsertWorkflowStepAssertionOverride}
                                            activeWorkflowOverrideMap={activeWorkflowOverrideMap}
                                            upsertWorkflowFilterParamOverride={upsertWorkflowFilterParamOverride}
                                            resolveWorkflowStepRouteOverride={resolveWorkflowStepRouteOverride}
                                            upsertWorkflowStepRouteOverride={upsertWorkflowStepRouteOverride}
                                            screenshotSrc={screenshotSrc}
                                            openImagePreview={openImagePreview}
                                        />
                                    </div>
                                </div>
                                <div className="bg-white border border-gray-200 rounded-lg flex flex-col min-h-[560px]">
                                    <div className="px-4 pt-3 bg-white border-b border-gray-200">
                                        <div className="flex items-center gap-6 text-sm font-semibold">
                                            <button
                                                type="button"
                                                onClick={() => setWorkflowSideTab('filters')}
                                                className={`pb-2 border-b-2 transition-colors ${workflowSideTab === 'filters' ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                                            >
                                                Filter Parameters
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setWorkflowSideTab('assertions')}
                                                className={`pb-2 border-b-2 transition-colors ${workflowSideTab === 'assertions' ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                                            >
                                                Assertions
                                            </button>
                                        </div>
                                    </div>
                                    <div className="px-4 py-2.5 bg-white border-b border-gray-200">
                                        {workflowSideTab === 'filters' ? (
                                            <div className="flex items-center justify-between gap-2">
                                                <UiButton
                                                    onClick={applyRandomFilterParams}
                                                    className="px-2.5 py-1 text-xs rounded-md border border-violet-200 text-violet-700 bg-violet-50 hover:bg-violet-100"
                                                >
                                                    Randomize All Fields
                                                </UiButton>
                                                <span className="text-xs text-gray-500">{activeWorkflowFilterParams.length}</span>
                                            </div>
                                        ) : (
                                            <div className="flex items-center justify-between gap-2">
                                                <UiButton
                                                    onClick={applyDatabaseAssertionPreset}
                                                    className="px-2 py-1 text-xs text-blue-700 border border-blue-200 rounded-md bg-blue-50 hover:bg-blue-100"
                                                >
                                                    Use Database Template
                                                </UiButton>
                                                <span className="text-xs text-gray-500">
                                                    {stepForm.workflowAssertionOverrides?.assertions?.length || 0}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                    <div className="p-4 flex-1 min-h-0 overflow-auto">
                                        {workflowSideTab === 'filters' ? (
                                            <>
                                                {!stepForm.activeWorkflowRecordingId ? (
                                                    <div className="text-sm text-gray-500 border border-dashed border-gray-300 rounded-lg p-3">
                                                        {t('qa.workflow.filterParams.noActiveRecording') || 'Select an active linked recording to edit filter values.'}
                                                    </div>
                                                ) : activeWorkflowFilterParams.length <= 0 ? (
                                                    <div className="text-sm text-gray-500 border border-dashed border-gray-300 rounded-lg p-3">
                                                        {t('qa.workflow.filterParams.empty') || 'No filter parameters found in this recording.'}
                                                    </div>
                                                ) : (
                                                    <div className="space-y-4">
                                                        {activeWorkflowFilterParams.map((param, index) => {
                                                            const overrideValue = activeWorkflowOverrideMap[param.id];
                                                            const hasOverride = overrideValue !== undefined && overrideValue !== null && String(overrideValue).trim() !== '';
                                                            const isLast = index === activeWorkflowFilterParams.length - 1;
                                                            return (
                                                                <div key={param.id} className="relative pl-5">
                                                                    <span className="absolute left-0.5 top-2 h-2 w-2 rounded-full bg-blue-500" />
                                                                    {!isLast ? <span className="absolute left-[4px] top-4 bottom-[-14px] w-px bg-gray-200" /> : null}
                                                                    <div className="bg-white border border-gray-200 rounded-lg p-3 space-y-2">
                                                                        <div className="flex items-start justify-between gap-2">
                                                                            <div className="min-w-0">
                                                                                <div className="text-sm font-medium text-gray-800 truncate">{param.name || param.id}</div>
                                                                                <div className="text-xs text-gray-500">
                                                                                    Step {param.stepOrder} · {param.kind}
                                                                                </div>
                                                                            </div>
                                                                            {hasOverride ? (
                                                                                <UiButton
                                                                                    className="text-xs px-2 py-1 rounded border border-gray-300 text-gray-600 hover:bg-gray-50"
                                                                                    onClick={() => upsertWorkflowFilterParamOverride(param.id, null)}
                                                                                >
                                                                                    Clear
                                                                                </UiButton>
                                                                            ) : null}
                                                                        </div>
                                                                        {param.kind === 'toggle' ? (
                                                                            <StandardCombox
                                                                                options={booleanOptions}
                                                                                value={overrideValue === true ? 'true' : overrideValue === false ? 'false' : ''}
                                                                                onChange={(value) => {
                                                                                    const v = String(value || '').trim();
                                                                                    if (!v) {
                                                                                        upsertWorkflowFilterParamOverride(param.id, null);
                                                                                        return;
                                                                                    }
                                                                                    upsertWorkflowFilterParamOverride(param.id, v === 'true');
                                                                                }}
                                                                                className="w-full"
                                                                            />
                                                                        ) : (
                                                                            <input
                                                                                type="text"
                                                                                value={overrideValue == null ? '' : String(overrideValue)}
                                                                                onChange={(e) => upsertWorkflowFilterParamOverride(param.id, e.target.value)}
                                                                                placeholder={String(param.defaultValue || '') || 'Enter replacement value'}
                                                                                className="w-full px-2.5 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                                                            />
                                                                        )}
                                                                        <div className="text-xs text-gray-500">
                                                                            Default: {param.kind === 'toggle'
                                                                                ? (param.defaultBool == null ? '-' : String(param.defaultBool))
                                                                                : (param.defaultValue || '-')}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </>
                                        ) : (
                                            <div className="space-y-3 h-full">
                                                <textarea
                                                    value={workflowAssertionInput}
                                                    onChange={(e) => setWorkflowAssertionInput(e.target.value)}
                                                    onBlur={() => applyWorkflowAssertionInput(workflowAssertionInput)}
                                                    className="w-full min-h-[260px] px-2.5 py-2 text-xs font-mono border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                                    placeholder='{"assertionsVersion":1,"assertions":[{"id":"url-target","type":"url","operator":"includes","expected":"/customers","required":true}]}'
                                                />
                                                {workflowAssertionInputError ? (
                                                    <div className="text-xs text-red-600">{workflowAssertionInputError}</div>
                                                ) : (
                                                    <div className="text-xs text-gray-500">
                                                        Configure JSON assertions for replay. Applies on next Replay run.
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                        </div>
                    )}
                </div>
        </StandardDrawer>
    );
};

export default TestCaseStepDrawer;
