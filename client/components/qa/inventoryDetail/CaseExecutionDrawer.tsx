import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import StandardCombox from '../../uicontrols/StandardCombox';

export type StepResult = 'pass' | 'failed' | 'block';

export interface StepExecutionData {
    result: StepResult | '';
    actual: string;
}

export interface CaseExecutionResult {
    result: StepResult;
    executedAt: string;
    executedBy?: string;
    steps: Record<string, StepExecutionData>;
}

interface TestStep {
    stepNumber: number;
    stepDescription: string;
    expectedResult: string;
}

interface CaseInfo {
    id: string;
    caseNo?: number | null;
    title: string;
    preconditions?: string;
    testSteps?: TestStep[];
    qaModulePath?: string | null;
    qaModuleName?: string | null;
}

interface ExecutionHistoryItem {
    id: string;
    executedAt: string;
    executedByName: string;
    inventoryName: string;
    version: string;
    result: StepResult;
}

interface CaseExecutionDrawerProps {
    isOpen: boolean;
    t: (key: string) => string;
    testCase: CaseInfo;
    existingResult?: CaseExecutionResult | StepResult | null;
    executionHistory?: ExecutionHistoryItem[];
    saving: boolean;
    hasPrev: boolean;
    hasNext: boolean;
    onSave: (caseId: string, result: CaseExecutionResult) => void;
    onPrev: () => void;
    onNext: () => void;
    onClose: () => void;
}

const RESULT_OPTIONS: { value: StepResult; label: string; labelZh: string; cls: string }[] = [
    { value: 'pass', label: 'Pass', labelZh: '通过', cls: 'text-green-700 bg-green-50 border-green-200' },
    { value: 'failed', label: 'Failed', labelZh: '失败', cls: 'text-red-700 bg-red-50 border-red-200' },
    { value: 'block', label: 'Block', labelZh: '阻塞', cls: 'text-amber-700 bg-amber-50 border-amber-200' },
];

const CaseExecutionDrawer: React.FC<CaseExecutionDrawerProps> = ({
    isOpen, t, testCase, existingResult, executionHistory,
    saving, hasPrev, hasNext,
    onSave, onPrev, onNext, onClose
}) => {
    const [stepData, setStepData] = useState<Record<string, StepExecutionData>>({});

    const steps = useMemo(() => testCase.testSteps || [], [testCase.testSteps]);

    useEffect(() => {
        if (!isOpen) return;
        const initial: Record<string, StepExecutionData> = {};
        for (const step of steps) {
            const key = String(step.stepNumber);
            initial[key] = { result: '', actual: '' };
        }
        if (existingResult && typeof existingResult === 'object' && 'steps' in existingResult) {
            for (const [k, v] of Object.entries(existingResult.steps)) {
                if (initial[k]) {
                    initial[k] = { result: v.result || '', actual: v.actual || '' };
                }
            }
        }
        setStepData(initial);
    }, [isOpen, testCase.id, steps, existingResult]);

    const updateStep = useCallback((stepNo: string, field: 'result' | 'actual', value: string) => {
        setStepData(prev => ({
            ...prev,
            [stepNo]: { ...prev[stepNo], [field]: value }
        }));
    }, []);

    const overallResult = useMemo((): StepResult | null => {
        const results = Object.values(stepData).map(s => s.result).filter(Boolean);
        if (results.length === 0) return null;
        if (results.includes('failed')) return 'failed';
        if (results.includes('block')) return 'block';
        if (results.every(r => r === 'pass')) return 'pass';
        return null;
    }, [stepData]);

    const handleSave = () => {
        if (!overallResult) return;
        const result: CaseExecutionResult = {
            result: overallResult,
            executedAt: new Date().toISOString(),
            steps: stepData,
        };
        onSave(testCase.id, result);
    };
    const resultOptions = [
        { value: '', label: t('qa.execution.selectResult') || '— Select —' },
        ...RESULT_OPTIONS.map((opt) => ({ value: opt.value, label: opt.labelZh })),
    ];

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            widthClass="w-full md:w-[80vw] md:min-w-[800px]"
            title={t('qa.inventory.executeCase') || 'Execute Case'}
            subtitle={`${testCase.title} ${testCase.caseNo ? `#${testCase.caseNo}` : ''}`.trim()}
            footerLeftActions={[
                {
                    id: 'prev',
                    label: (
                        <>
                            <ChevronLeft size={14} /> {t('qa.execution.prev') || 'Prev'}
                        </>
                    ),
                    onClick: onPrev,
                    disabled: !hasPrev,
                    variant: 'secondary'
                },
                {
                    id: 'next',
                    label: (
                        <>
                            {t('qa.execution.next') || 'Next'} <ChevronRight size={14} />
                        </>
                    ),
                    onClick: onNext,
                    disabled: !hasNext,
                    variant: 'secondary'
                }
            ]}
            footerRightActions={[
                {
                    id: 'save',
                    label: (
                        <>
                            {saving ? <Loader2 size={14} className="animate-spin" /> : null}
                            {t('common.save') || 'Save'}
                        </>
                    ),
                    onClick: handleSave,
                    disabled: saving || !overallResult,
                    variant: 'primary'
                }
            ]}
        >
            <div className="space-y-6">
                    {testCase.preconditions && (
                        <div>
                            <h3 className="text-sm font-semibold text-gray-700 mb-2">{t('qa.field.preconditions') || 'Preconditions'}</h3>
                            <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-sm text-gray-600 whitespace-pre-wrap">{testCase.preconditions}</div>
                        </div>
                    )}

                    <div>
                        <table className="w-full border-collapse">
                            <thead>
                                <tr className="bg-gray-50 text-xs text-gray-600 uppercase tracking-wider">
                                    <th className="px-3 py-2.5 text-left font-medium w-8">#</th>
                                    <th className="px-3 py-2.5 text-left font-medium min-w-[200px]">{t('qa.step.description') || 'Steps'}</th>
                                    <th className="px-3 py-2.5 text-left font-medium min-w-[200px]">{t('qa.step.expected') || 'Expected'}</th>
                                    <th className="px-3 py-2.5 text-left font-medium w-28">{t('qa.inventory.testCaseTable.testResult') || 'Test Result'}</th>
                                    <th className="px-3 py-2.5 text-left font-medium min-w-[180px]">{t('qa.execution.actual') || 'Actual'}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {steps.map(step => {
                                    const key = String(step.stepNumber);
                                    const data = stepData[key] || { result: '', actual: '' };
                                    return (
                                        <tr key={key} className="align-top">
                                            <td className="px-3 py-3 text-sm text-gray-500 font-mono">{step.stepNumber}</td>
                                            <td className="px-3 py-3 text-sm text-gray-700 whitespace-pre-wrap">{step.stepDescription}</td>
                                            <td className="px-3 py-3 text-sm text-gray-600 whitespace-pre-wrap">{step.expectedResult}</td>
                                            <td className="px-3 py-3">
                                                <StandardCombox
                                                    options={resultOptions}
                                                    value={data.result}
                                                    onChange={(value) => updateStep(key, 'result', String(value))}
                                                    className="w-full"
                                                />
                                            </td>
                                            <td className="px-3 py-3">
                                                <input
                                                    type="text"
                                                    value={data.actual}
                                                    onChange={(e) => updateStep(key, 'actual', e.target.value)}
                                                    placeholder={t('qa.execution.actualPlaceholder') || 'Actual result...'}
                                                    className="w-full px-2 py-1.5 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                                                />
                                            </td>
                                        </tr>
                                    );
                                })}
                                {steps.length === 0 && (
                                    <tr><td colSpan={5} className="px-3 py-8 text-center text-gray-400 text-sm">{t('qa.execution.noSteps') || 'No test steps defined'}</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>

                    {executionHistory && executionHistory.length > 0 && (
                        <div>
                            <h3 className="text-sm font-semibold text-gray-700 mb-2">{t('qa.execution.history') || 'Test Results'}</h3>
                            <div className="text-xs text-gray-500 mb-2">
                                {t('qa.execution.totalRuns') || 'Total Runs'}: {executionHistory.length}
                                {' '}{t('qa.execution.pass') || 'Pass'}: {executionHistory.filter(h => h.result === 'pass').length}
                                {' '}{t('qa.execution.fail') || 'Fail'}: {executionHistory.filter(h => h.result !== 'pass').length}
                            </div>
                            <div className="space-y-1.5">
                                {executionHistory.map(h => (
                                    <div key={h.id} className="flex items-center gap-2 text-xs text-gray-600 border border-gray-100 rounded px-3 py-2">
                                        <span className="text-blue-600 font-mono">#{h.id.slice(0, 6)}</span>
                                        <span>{h.executedAt ? new Date(h.executedAt).toLocaleString() : '—'}</span>
                                        <span>{t('qa.execution.by') || 'by'} {h.executedByName}</span>
                                        <span className={`ml-auto px-2 py-0.5 rounded-full font-medium ${h.result === 'pass' ? 'bg-green-50 text-green-700' : h.result === 'block' ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700'}`}>
                                            {h.result === 'pass' ? '通过' : h.result === 'block' ? '阻塞' : '失败'}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
            </div>
        </StandardDrawer>
    );
};

export default CaseExecutionDrawer;
