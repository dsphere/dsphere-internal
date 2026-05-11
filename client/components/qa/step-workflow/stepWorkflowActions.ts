import React from 'react';
import { api } from '../../../services/api';
import {
    BrowserWorkflowRecordingDetail,
    BrowserWorkflowRecordingSummary,
    QATestCase,
    QATestStepAssertionBundle,
    QATestStepWorkflowFilterParamOverride,
    QATestStepWorkflowRecordingRef
} from '../../../types';
import {
    buildReplayAssertionOverridesForStep,
    buildReplayRouteStepOverridesForStep,
    buildQaStepSourceIdentity,
    buildReplayFilterParamOverridesMap,
    normalizeStepWorkflowFilterParamOverrides,
    normalizeStepWorkflowRecordings
} from './workflowUtils';

export type StepRelayStatusValue = 'queued' | 'running' | 'completed' | 'failed';

export type StepRelayState = {
    clientRequestId: string;
    status: StepRelayStatusValue;
    updatedAt?: string | null;
    message?: string;
    kind?: 'record' | 'replay';
    assertionSummary?: {
        total: number;
        passed: number;
        failed: number;
        skipped: number;
        requiredFailures: number;
    } | null;
};

export type StepFormState = {
    stepDescription: string;
    expectedResult: string;
    notes: string;
    workflowRecordings: QATestStepWorkflowRecordingRef[];
    activeWorkflowRecordingId: string;
    workflowFilterParamOverrides: QATestStepWorkflowFilterParamOverride[];
    workflowAssertionOverrides?: QATestStepAssertionBundle;
    workflowAssertionOverridesByStep?: QATestCase['testSteps'][number]['workflowAssertionOverridesByStep'];
    workflowRouteStepOverrides?: QATestCase['testSteps'][number]['workflowRouteStepOverrides'];
};

type StepWorkflowActionDeps = {
    isReadonly: boolean;
    form: Partial<QATestCase>;
    stepForm: StepFormState;
    editingStepIndex: number | null;
    testCaseId?: string;
    userId?: string;
    workflowDetailId?: string;
    stepWorkflowRows: BrowserWorkflowRecordingSummary[];
    setErrorDialog: (value: { isOpen: boolean; title: string; message: string }) => void;
    persistStepRelayState: (index: number, nextState: StepRelayState) => void;
    persistTestSteps: (steps: NonNullable<QATestCase['testSteps']>) => Promise<void>;
    setStepForm: React.Dispatch<React.SetStateAction<StepFormState>>;
    setWorkflowDetail: React.Dispatch<React.SetStateAction<BrowserWorkflowRecordingDetail | null>>;
    openWorkflowDetail: (recordingId: string) => Promise<void>;
    t: (key: string) => string;
    stripHtml: (value?: string) => string;
    normalizeRelayStatus: (rawStatus?: string, exitCode?: number | null) => StepRelayStatusValue;
};

export const createStepWorkflowActions = (deps: StepWorkflowActionDeps) => {
    const applyStepWorkflowBindings = async (
        workflowRecordingsRaw: QATestStepWorkflowRecordingRef[],
        preferredActiveId?: string,
        workflowFilterParamOverridesRaw?: QATestStepWorkflowFilterParamOverride[]
    ) => {
        const workflowRecordings = normalizeStepWorkflowRecordings(workflowRecordingsRaw);
        const preferred = String(preferredActiveId || '').trim();
        const activeWorkflowRecordingId = preferred && workflowRecordings.some((item) => item.recordingId === preferred)
            ? preferred
            : String(workflowRecordings[0]?.recordingId || '');
        const workflowFilterParamOverrides = normalizeStepWorkflowFilterParamOverrides(
            workflowFilterParamOverridesRaw ?? deps.stepForm.workflowFilterParamOverrides
        );

        deps.setStepForm((prev) => ({
            ...prev,
            workflowRecordings,
            activeWorkflowRecordingId,
            workflowFilterParamOverrides
        }));

        if (deps.editingStepIndex == null) return;
        const steps = [...(deps.form.testSteps || [])];
        const current = steps[deps.editingStepIndex];
        if (!current) return;
        steps[deps.editingStepIndex] = {
            ...current,
            workflowRecordings,
            activeWorkflowRecordingId,
            workflowFilterParamOverrides
        };
        await deps.persistTestSteps(steps);
    };

    const handleLinkWorkflowFromCurrentStep = async (
        recording: BrowserWorkflowRecordingSummary,
        options?: { activate?: boolean }
    ) => {
        const recordingId = String(recording?.id || '').trim();
        if (!recordingId) return;
        const existing = normalizeStepWorkflowRecordings(deps.stepForm.workflowRecordings);
        if (existing.some((entry) => entry.recordingId === recordingId)) {
            await applyStepWorkflowBindings(existing, recordingId);
            await deps.openWorkflowDetail(recordingId);
            return;
        }
        const next = [
            ...existing,
            {
                recordingId,
                taskDescription: String(recording.taskDescription || '').trim(),
                recordedAt: String(recording.createdAt || '').trim(),
                linkedAt: new Date().toISOString()
            }
        ];
        const preferredRecordingId = options?.activate === false
            ? (deps.stepForm.activeWorkflowRecordingId || recordingId)
            : recordingId;
        await applyStepWorkflowBindings(next, preferredRecordingId);
        await deps.openWorkflowDetail(recordingId);
    };

    const handleSelectWorkflowRecording = async (recordingIdRaw: string) => {
        const recordingId = String(recordingIdRaw || '').trim();
        if (!recordingId) {
            await applyStepWorkflowBindings(deps.stepForm.workflowRecordings, '');
            deps.setWorkflowDetail(null);
            return;
        }
        const linked = normalizeStepWorkflowRecordings(deps.stepForm.workflowRecordings);
        if (linked.some((entry) => String(entry.recordingId || '').trim() === recordingId)) {
            await applyStepWorkflowBindings(linked, recordingId);
            return;
        }
        const row = (deps.stepWorkflowRows || []).find((item) => String(item?.id || '').trim() === recordingId);
        if (row) {
            await handleLinkWorkflowFromCurrentStep(row, { activate: true });
            return;
        }
        await applyStepWorkflowBindings(linked, recordingId);
    };

    const handleDetachWorkflowFromStep = async (recordingId: string) => {
        const targetId = String(recordingId || '').trim();
        if (!targetId) return;
        const next = normalizeStepWorkflowRecordings(deps.stepForm.workflowRecordings)
            .filter((item) => String(item.recordingId || '').trim() !== targetId);
        const nextOverrides = normalizeStepWorkflowFilterParamOverrides(deps.stepForm.workflowFilterParamOverrides)
            .filter((item) => String(item.recordingId || '').trim() !== targetId);
        const nextActiveId = String(deps.stepForm.activeWorkflowRecordingId || '').trim() === targetId
            ? String(next[0]?.recordingId || '')
            : String(deps.stepForm.activeWorkflowRecordingId || '').trim();
        await applyStepWorkflowBindings(next, nextActiveId, nextOverrides);
        if (String(deps.workflowDetailId || '') === targetId) {
            deps.setWorkflowDetail(null);
        }
    };

    const dispatchRecordForStep = async (index: number) => {
        if (deps.isReadonly) return;
        const step = (deps.form.testSteps || [])[index];
        if (!step) return;
        const operationDescription = deps.stripHtml(step.stepDescription || '').trim();
        const sourceIdentity = buildQaStepSourceIdentity(deps.testCaseId, Number(step.stepNumber || index + 1));
        if (!operationDescription) {
            deps.setErrorDialog({
                isOpen: true,
                title: deps.t('qa.field.operation'),
                message: 'Operation description is required before dispatching a recording task.'
            });
            return;
        }
        try {
            const result = await api.dispatchQATestStepWorkflowRecordStart({
                operationDescription,
                sourceIdentity: sourceIdentity || undefined,
                userId: deps.userId
            });
            deps.persistStepRelayState(index, {
                clientRequestId: result.relayJob.clientRequestId,
                status: deps.normalizeRelayStatus(result.relayJob.status, result.relayJob.exitCode),
                updatedAt: result.relayJob.updatedAt || null,
                message: result.relayJob.errorMessage || '',
                kind: 'record'
            });
        } catch (error) {
            console.error('Failed to dispatch workflow recording:', error);
            deps.persistStepRelayState(index, {
                clientRequestId: '',
                status: 'failed',
                message: (error as Error)?.message || 'Dispatch failed',
                kind: 'record'
            });
        }
    };

    const dispatchReplayForStep = async (index: number) => {
        if (deps.isReadonly) return;
        const step = (deps.form.testSteps || [])[index];
        const recordingId = String(step?.activeWorkflowRecordingId || '').trim()
            || String((step?.workflowRecordings || [])[0]?.recordingId || '').trim();
        if (!step || !recordingId) return;
        const filterParamOverrides = buildReplayFilterParamOverridesMap(step, recordingId);
        const assertionOverrides = buildReplayAssertionOverridesForStep(step, recordingId);
        const replayStepOverrides = buildReplayRouteStepOverridesForStep(step, recordingId);
        try {
            const result = await api.dispatchQATestStepWorkflowReplay({
                recordingId,
                filterParamOverrides: Object.keys(filterParamOverrides).length > 0 ? filterParamOverrides : undefined,
                assertionOverrides,
                replayStepOverrides: replayStepOverrides.length > 0 ? replayStepOverrides : undefined,
                userId: deps.userId
            });
            deps.persistStepRelayState(index, {
                clientRequestId: result.relayJob.clientRequestId,
                status: deps.normalizeRelayStatus(result.relayJob.status, result.relayJob.exitCode),
                updatedAt: result.relayJob.updatedAt || null,
                message: result.relayJob.errorMessage || '',
                kind: 'replay',
                assertionSummary: result.relayJob.assertionSummary || null
            });
        } catch (error) {
            console.error('Failed to dispatch workflow replay:', error);
            deps.persistStepRelayState(index, {
                clientRequestId: '',
                status: 'failed',
                message: (error as Error)?.message || 'Dispatch failed',
                kind: 'replay'
            });
        }
    };

    return {
        applyStepWorkflowBindings,
        handleLinkWorkflowFromCurrentStep,
        handleSelectWorkflowRecording,
        handleDetachWorkflowFromStep,
        dispatchRecordForStep,
        dispatchReplayForStep
    };
};

