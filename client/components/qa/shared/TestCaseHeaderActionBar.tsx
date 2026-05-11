import React from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardPlus, ListChecks, Play, Plus, Radio, RotateCcw, Ticket, Workflow } from 'lucide-react';
import UiButton from '../../uicontrols/UiButton';

type HeaderBadge = {
    label: string;
    className: string;
    icon?: React.ReactNode;
};

type ActiveTab = 'details' | 'testSteps' | 'workflow' | 'linkedRequirements' | 'linkedRdTasks' | 'linkedTickets';

type TestCaseHeaderActionBarProps = {
    isNew: boolean;
    isReadonly: boolean;
    caseNo?: string | number | null;
    title?: string | null;
    updatedAt?: string | null;
    activeTab: ActiveTab;
    onBack: () => void;
    onRecordStep: () => void;
    onReplayAllWorkflow: () => void;
    onAddStep: () => void;
    onApproveCase: () => void;
    onDisapproveCase: () => void;
    onLinkRequirement: () => void;
    onLinkRdTask: () => void;
    onLinkTicket: () => void;
    onOpenDetails: () => void;
    onPrevCase?: (() => void) | null;
    onNextCase?: (() => void) | null;
    canPrevCase?: boolean;
    canNextCase?: boolean;
    canApproveCase?: boolean;
    canDisapproveCase?: boolean;
    priorityBadge?: HeaderBadge | null;
    productLineBadge?: HeaderBadge | null;
    caseStatusBadge?: HeaderBadge | null;
    t: (key: string) => string;
};

const TestCaseHeaderActionBar: React.FC<TestCaseHeaderActionBarProps> = ({
    isNew,
    isReadonly,
    caseNo,
    title,
    updatedAt,
    activeTab,
    onBack,
    onRecordStep,
    onReplayAllWorkflow,
    onAddStep,
    onApproveCase,
    onDisapproveCase,
    onLinkRequirement,
    onLinkRdTask,
    onLinkTicket,
    onOpenDetails,
    onPrevCase = null,
    onNextCase = null,
    canPrevCase = false,
    canNextCase = false,
    canApproveCase = false,
    canDisapproveCase = false,
    priorityBadge,
    productLineBadge,
    caseStatusBadge,
    t
}) => (
    <div className="p-5 border-b border-gray-100 flex items-center justify-between gap-4 bg-white">
        <div className="flex items-center gap-4">
            <UiButton type="button" onClick={onBack} className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-500">
                <ArrowLeft size={20} />
            </UiButton>
            <div>
                <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                    {!isNew && caseNo ? <span className="text-blue-600 font-mono text-base">#{caseNo}</span> : null}
                    {isNew ? t('qa.case.new') : (title || t('qa.case.detail'))}
                    <span className="text-gray-400 font-normal">/ {activeTab === 'details' ? t('qa.tab.details') : activeTab === 'testSteps' ? t('qa.field.testSteps') : activeTab === 'workflow' ? (t('qa.tab.workflow') || 'Workflow') : activeTab === 'linkedRequirements' ? t('qa.tab.linkedRequirements') : activeTab === 'linkedRdTasks' ? t('qa.tab.linkedRdTasks') : t('qa.tab.linkedTickets')}</span>
                </h2>
                {!isNew ? (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                        <span className="text-sm text-gray-500">
                            {t('qa.case.updatedAt')}: {updatedAt ? new Date(updatedAt).toLocaleString() : '-'}
                        </span>
                        {priorityBadge ? (
                            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${priorityBadge.className}`}>
                                {priorityBadge.icon ? <span className="mr-1 inline-flex items-center">{priorityBadge.icon}</span> : null}
                                {priorityBadge.label}
                            </span>
                        ) : null}
                        {productLineBadge ? (
                            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${productLineBadge.className}`}>
                                {productLineBadge.icon ? productLineBadge.icon : null}
                                {productLineBadge.label}
                            </span>
                        ) : null}
                        {caseStatusBadge ? (
                            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${caseStatusBadge.className}`}>
                                {caseStatusBadge.icon ? <span className="mr-1 inline-flex items-center">{caseStatusBadge.icon}</span> : null}
                                {caseStatusBadge.label}
                            </span>
                        ) : null}
                    </div>
                ) : null}
            </div>
        </div>
        <div className="flex items-center gap-2">
            {onPrevCase ? (
                <UiButton
                    type="button"
                    onClick={onPrevCase}
                    disabled={!canPrevCase}
                    className="flex items-center gap-1.5 px-3 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    <ArrowLeft size={14} />
                    {t('common.prev') || 'Prev'}
                </UiButton>
            ) : null}
            {onNextCase ? (
                <UiButton
                    type="button"
                    onClick={onNextCase}
                    disabled={!canNextCase}
                    className="flex items-center gap-1.5 px-3 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    {t('common.next') || 'Next'}
                    <ArrowRight size={14} />
                </UiButton>
            ) : null}
            {!isReadonly && activeTab === 'details' ? (
                <UiButton
                    type="button"
                    onClick={onOpenDetails}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium"
                >
                    <ListChecks size={16} />
                    {t('qa.detail.editInfo') || 'Edit Details'}
                </UiButton>
            ) : null}
            {!isReadonly && activeTab === 'details' && canApproveCase ? (
                <UiButton
                    type="button"
                    onClick={onApproveCase}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium"
                >
                    <CheckCircle2 size={16} />
                    {t('qa.action.approve') || 'Approve'}
                </UiButton>
            ) : null}
            {!isReadonly && activeTab === 'details' && canDisapproveCase ? (
                <UiButton
                    type="button"
                    onClick={onDisapproveCase}
                    className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors shadow-sm font-medium"
                >
                    <RotateCcw size={16} />
                    {t('qa.action.disapprove') || 'Disapprove'}
                </UiButton>
            ) : null}
            {!isReadonly && activeTab === 'testSteps' ? (
                <UiButton
                    type="button"
                    onClick={onRecordStep}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium"
                >
                    <Radio size={16} />
                    {t('qa.action.recordStep') || 'Record Step'}
                </UiButton>
            ) : null}
            {!isReadonly && activeTab === 'workflow' ? (
                <UiButton
                    type="button"
                    onClick={onReplayAllWorkflow}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium"
                >
                    <Play size={16} />
                    {t('qa.action.replay') || 'Replay'}
                </UiButton>
            ) : null}
            {!isReadonly && activeTab === 'testSteps' ? (
                <UiButton
                    type="button"
                    onClick={onAddStep}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium"
                >
                    <Plus size={16} />
                    {t('qa.action.addStep')}
                </UiButton>
            ) : null}
            {!isReadonly && activeTab === 'linkedRequirements' ? (
                <UiButton
                    type="button"
                    onClick={onLinkRequirement}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium"
                >
                    <ClipboardPlus size={16} />
                    {t('qa.action.linkRequirement')}
                </UiButton>
            ) : null}
            {!isReadonly && activeTab === 'linkedRdTasks' ? (
                <UiButton
                    type="button"
                    onClick={onLinkRdTask}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium"
                >
                    <Workflow size={16} />
                    {t('qa.action.linkRdTask')}
                </UiButton>
            ) : null}
            {!isReadonly && activeTab === 'linkedTickets' ? (
                <UiButton
                    type="button"
                    onClick={onLinkTicket}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium"
                >
                    <Ticket size={16} />
                    {t('qa.action.linkTicket')}
                </UiButton>
            ) : null}
        </div>
    </div>
);

export default TestCaseHeaderActionBar;

