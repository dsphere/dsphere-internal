import React from 'react';
import { QATestCase } from '../../../../types';
import TestCaseStepTableSection, { StepRelayTableState } from '../../shared/TestCaseStepTableSection';

type TestCaseTestStepsTabProps = {
    steps: NonNullable<QATestCase['testSteps']>;
    isReadonly: boolean;
    stripHtml: (value?: string) => string;
    resolveActiveWorkflowRecordingId: (step?: Partial<NonNullable<QATestCase['testSteps']>[number]> | null) => string;
    stepRelayByIndex: Record<number, StepRelayTableState>;
    formatRelayStatusLabel: (status: 'queued' | 'running' | 'completed' | 'failed') => string;
    onEditStep: (index: number) => void;
    onRecordStep: (index: number) => void;
    onStopStep: (index: number) => void;
    stoppingStepByIndex?: Record<number, boolean>;
    onReplayStep: (index: number) => void;
    t: (key: string) => string;
};

const TestCaseTestStepsTab: React.FC<TestCaseTestStepsTabProps> = ({
    steps,
    isReadonly,
    stripHtml,
    resolveActiveWorkflowRecordingId,
    stepRelayByIndex,
    formatRelayStatusLabel,
    onEditStep,
    onRecordStep,
    onStopStep,
    stoppingStepByIndex,
    onReplayStep,
    t
}) => (
    <div className="test-case-test-steps-tab">
    <TestCaseStepTableSection
        steps={steps}
        isReadonly={isReadonly}
        stripHtml={stripHtml}
        resolveActiveWorkflowRecordingId={resolveActiveWorkflowRecordingId}
        stepRelayByIndex={stepRelayByIndex}
        formatRelayStatusLabel={formatRelayStatusLabel}
        onEditStep={onEditStep}
        onRecordStep={onRecordStep}
        onStopStep={onStopStep}
        stoppingStepByIndex={stoppingStepByIndex}
        onReplayStep={onReplayStep}
        t={t}
    />
    </div>
);

export default TestCaseTestStepsTab;
