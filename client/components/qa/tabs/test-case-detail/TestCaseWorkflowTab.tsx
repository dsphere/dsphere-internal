import React from 'react';
import { BrowserWorkflowRecordingDetail, QATestCase } from '../../../../types';
import TestCaseWorkflowFlow from '../../step-workflow/TestCaseWorkflowFlow';

type StepRelayWorkflowState = {
    status: 'queued' | 'running' | 'completed' | 'failed';
    updatedAt?: string | null;
    message?: string;
};

type TestCaseWorkflowTabProps = {
    steps: NonNullable<QATestCase['testSteps']>;
    stepRelayByIndex: Record<number, StepRelayWorkflowState>;
    recordingDetailsById: Record<string, BrowserWorkflowRecordingDetail>;
    loadingRecordingIds: string[];
    resolveStepRecordingId: (step?: Partial<NonNullable<QATestCase['testSteps']>[number]> | null) => string;
    resolveStepLinkedRecordingIds: (step: Partial<NonNullable<QATestCase['testSteps']>[number]> | null | undefined) => string[];
    formatRelayStatusLabel: (status: 'queued' | 'running' | 'completed' | 'failed') => string;
    t: (key: string) => string;
};

const TestCaseWorkflowTab: React.FC<TestCaseWorkflowTabProps> = ({
    steps,
    stepRelayByIndex,
    recordingDetailsById,
    loadingRecordingIds,
    resolveStepRecordingId,
    resolveStepLinkedRecordingIds,
    formatRelayStatusLabel,
    t
}) => (
    <div className="space-y-4">
        <TestCaseWorkflowFlow
            steps={steps}
            stepRelayByIndex={stepRelayByIndex}
            recordingDetailsById={recordingDetailsById}
            loadingRecordingIds={loadingRecordingIds}
            resolveStepRecordingId={resolveStepRecordingId}
            resolveStepLinkedRecordingIds={resolveStepLinkedRecordingIds}
            formatRelayStatusLabel={formatRelayStatusLabel}
            t={t}
        />
    </div>
);

export default TestCaseWorkflowTab;
