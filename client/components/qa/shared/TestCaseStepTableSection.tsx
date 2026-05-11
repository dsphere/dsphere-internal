import React from 'react';
import { Play, Radio, Square } from 'lucide-react';
import { QATestCase } from '../../../types';
import { renderAssertionSummary } from '../step-workflow/assertionSummary';

type StepRelayStatusValue = 'queued' | 'running' | 'completed' | 'failed';

export type StepRelayTableState = {
    status: StepRelayStatusValue;
    kind?: 'record' | 'replay';
    assertionSummary?: {
        total: number;
        passed: number;
        failed: number;
        skipped: number;
        requiredFailures: number;
    } | null;
    assertionReport?: {
        rules?: Array<{
            id: string;
            status: 'passed' | 'failed' | 'skipped';
            required: boolean;
            message: string;
            observed?: unknown;
        }>;
    } | null;
};

type TestCaseStepTableSectionProps = {
    steps: NonNullable<QATestCase['testSteps']>;
    isReadonly: boolean;
    stripHtml: (value?: string) => string;
    resolveActiveWorkflowRecordingId: (step?: Partial<NonNullable<QATestCase['testSteps']>[number]> | null) => string;
    stepRelayByIndex: Record<number, StepRelayTableState>;
    formatRelayStatusLabel: (status: StepRelayStatusValue) => string;
    onEditStep: (index: number) => void;
    onRecordStep: (index: number) => void;
    onStopStep: (index: number) => void;
    stoppingStepByIndex?: Record<number, boolean>;
    onReplayStep: (index: number) => void;
    t: (key: string) => string;
};

const TestCaseStepTableSection: React.FC<TestCaseStepTableSectionProps> = ({
    steps,
    isReadonly,
    stripHtml,
    resolveActiveWorkflowRecordingId,
    stepRelayByIndex,
    formatRelayStatusLabel,
    onEditStep,
    onRecordStep,
    onStopStep,
    stoppingStepByIndex = {},
    onReplayStep,
    t
}) => (
    <div className="h-full flex flex-col animate-fade-in -mx-6">
        <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse min-w-[980px]">
                <thead>
                    <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                        <th className="px-6 py-4 font-medium w-24 whitespace-nowrap align-middle">{t('qa.field.stepNo')}</th>
                        <th className="px-6 py-4 font-medium min-w-[320px] align-middle">{t('qa.field.operation')}</th>
                        <th className="px-6 py-4 font-medium min-w-[320px] align-middle">{t('qa.field.expectedResult')}</th>
                        <th className="px-6 py-4 font-medium align-middle">{t('qa.tab.workflow') || 'Workflow'}</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                    {steps.length === 0 ? (
                        <tr>
                            <td colSpan={4} className="px-6 py-12 text-center text-gray-500">{t('qa.case.empty')}</td>
                        </tr>
                    ) : steps.map((step, index) => (
                        (() => {
                            const relayState = stepRelayByIndex[index];
                            const canStopRecording = relayState?.kind === 'record'
                                && (relayState.status === 'running' || relayState.status === 'queued');
                            const isStopping = Boolean(stoppingStepByIndex[index]);
                            return (
                        <tr
                            key={`${index}-${step.stepNumber}`}
                            onClick={() => {
                                if (!isReadonly) onEditStep(index);
                            }}
                            className={`group transition-colors ${isReadonly ? 'hover:bg-transparent cursor-default' : 'hover:bg-gray-50 cursor-pointer'}`}
                        >
                            <td className="px-6 py-4 text-sm text-gray-600 align-top whitespace-nowrap">{step.stepNumber}</td>
                            <td className="px-6 py-4 text-sm text-gray-700 align-top min-w-[320px]">
                                {stripHtml(step.stepDescription) || '-'}
                            </td>
                            <td className="px-6 py-4 text-sm text-gray-700 align-top min-w-[320px]">
                                {stripHtml(step.expectedResult) || '-'}
                            </td>
                            <td className="px-6 py-4 text-sm text-gray-700 align-top relative min-w-[320px]">
                                {resolveActiveWorkflowRecordingId(step) ? (
                                    <div className="space-y-1">
                                        <div className="text-xs text-gray-500">Active Recording</div>
                                        <div className="font-medium text-gray-700 break-all">{resolveActiveWorkflowRecordingId(step)}</div>
                                    </div>
                                ) : (
                                    <span className="text-gray-400">No Linked Workflow</span>
                                )}
                                {stepRelayByIndex[index] && (
                                    <div className={`mt-2 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium border ${
                                        stepRelayByIndex[index].status === 'failed'
                                            ? 'bg-red-50 text-red-700 border-red-200'
                                            : stepRelayByIndex[index].status === 'completed'
                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                : 'bg-blue-50 text-blue-700 border-blue-200'
                                    }`}>
                                        {formatRelayStatusLabel(stepRelayByIndex[index].status)}
                                    </div>
                                )}
                                {renderAssertionSummary(stepRelayByIndex[index])}
                                {!isReadonly && (
                                    <div className="absolute right-6 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center gap-2">
                                        {canStopRecording ? (
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onStopStep(index);
                                                }}
                                                disabled={isStopping}
                                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 hover:border-red-300 shadow-sm disabled:opacity-60 disabled:cursor-not-allowed"
                                            >
                                                <Square size={12} />
                                                {isStopping ? (t('qa.replayJobs.stopping') || 'Stopping...') : (t('common.stop') || 'Stop')}
                                            </button>
                                        ) : null}
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onRecordStep(index);
                                            }}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 hover:border-blue-300 shadow-sm"
                                        >
                                            <Radio size={12} />
                                            {t('qa.action.record') || 'Record'}
                                        </button>
                                        {resolveActiveWorkflowRecordingId(step) ? (
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onReplayStep(index);
                                                }}
                                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 hover:border-emerald-300 shadow-sm"
                                            >
                                                <Play size={12} />
                                                {t('qa.action.replay') || 'Replay'}
                                            </button>
                                        ) : null}
                                    </div>
                                )}
                            </td>
                        </tr>
                            );
                        })()
                    ))}
                </tbody>
            </table>
        </div>
    </div>
);

export default TestCaseStepTableSection;
