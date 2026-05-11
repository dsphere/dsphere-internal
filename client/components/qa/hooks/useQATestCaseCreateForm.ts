import { useMemo, useState } from 'react';
import { QATestCase } from '../../../types';

const INITIAL_CREATE_FORM: Partial<QATestCase> = {
    title: '',
    priority: 'Level 3',
    caseStatus: 'PendingReview',
    createdBy: null,
    productLineId: null,
    productPage: null,
    featureName: null,
    qaModuleId: null,
    qaResourceMenuRef: null,
    testCaseType: 'Unit Testing',
    applicablePhase: [],
    preconditions: '',
    caseNotes: '',
    testSteps: [{ stepNumber: 1, stepDescription: '', expectedResult: '', notes: '' }]
};

export const useQATestCaseCreateForm = () => {
    const [createForm, setCreateForm] = useState<Partial<QATestCase>>(INITIAL_CREATE_FORM);

    const stripCasePrefix = (value: string) => value.replace(/^CASE\s*-\s*/i, '').trim();

    const withCasePrefix = (value: string) => {
        const normalized = stripCasePrefix(value);
        return normalized ? `CASE - ${normalized}` : '';
    };

    const updateCreateStep = (index: number, key: 'stepDescription' | 'expectedResult' | 'notes', value: string) => {
        setCreateForm((prev) => {
            const steps = [...(prev.testSteps || [])];
            const current = steps[index] || { stepNumber: index + 1, stepDescription: '', expectedResult: '', notes: '' };
            steps[index] = { ...current, [key]: value };
            return { ...prev, testSteps: steps };
        });
    };

    const addCreateStep = () => {
        setCreateForm((prev) => ({
            ...prev,
            testSteps: [...(prev.testSteps || []), { stepNumber: (prev.testSteps?.length || 0) + 1, stepDescription: '', expectedResult: '', notes: '' }]
        }));
    };

    const removeCreateStep = (index: number) => {
        setCreateForm((prev) => {
            const next = (prev.testSteps || []).filter((_, i) => i !== index).map((s, i) => ({ ...s, stepNumber: i + 1 }));
            return { ...prev, testSteps: next.length > 0 ? next : [{ stepNumber: 1, stepDescription: '', expectedResult: '', notes: '' }] };
        });
    };

    const resetCreateForm = () => setCreateForm(INITIAL_CREATE_FORM);

    const selectedProductLineIds = useMemo(
        () => (createForm.productLineId ? [String(createForm.productLineId)] : []),
        [createForm.productLineId]
    );

    return {
        createForm,
        setCreateForm,
        stripCasePrefix,
        withCasePrefix,
        updateCreateStep,
        addCreateStep,
        removeCreateStep,
        selectedProductLineIds,
        resetCreateForm
    };
};
