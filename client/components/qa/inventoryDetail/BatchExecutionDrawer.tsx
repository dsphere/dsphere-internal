import React, { useCallback, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { StepResult } from './CaseExecutionDrawer';
import StandardDrawer from '../../uicontrols/StandardDrawer';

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

interface BatchExecutionDrawerProps {
    isOpen: boolean;
    t: (key: string) => string;
    testCases: CaseInfo[];
    saving: boolean;
    onSave: (results: Record<string, StepResult>) => void;
    onClose: () => void;
}

const RESULT_OPTIONS: { value: StepResult; labelZh: string }[] = [
    { value: 'pass', labelZh: '通过' },
    { value: 'failed', labelZh: '失败' },
    { value: 'block', labelZh: '阻塞' },
];

const BatchExecutionDrawer: React.FC<BatchExecutionDrawerProps> = ({
    isOpen, t, testCases, saving, onSave, onClose
}) => {
    const [results, setResults] = useState<Record<string, StepResult>>({});

    const setResult = useCallback((caseId: string, value: StepResult) => {
        setResults(prev => ({ ...prev, [caseId]: value }));
    }, []);

    const filledCount = useMemo(() => Object.keys(results).filter(k => results[k]).length, [results]);

    const handleSave = () => {
        if (filledCount === 0) return;
        onSave(results);
    };

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={t('qa.inventory.batchExecute') || 'Batch Update'}
            subtitle={`${testCases.length} ${t('qa.execution.cases') || 'cases'}`}
            widthClass="w-full md:w-[80vw] md:min-w-[900px]"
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
                    disabled: saving || filledCount === 0,
                    variant: 'primary'
                }
            ]}
        >
            <div className="h-full flex flex-col">
                <div className="flex-1 overflow-auto -m-6 p-6">
                    <table className="w-full border-collapse">
                        <thead className="sticky top-0 z-10">
                            <tr className="bg-gray-50 text-xs text-gray-600 uppercase tracking-wider border-b border-gray-200">
                                <th className="px-4 py-3 text-left font-medium w-16">ID</th>
                                <th className="px-4 py-3 text-left font-medium w-32">{t('qa.field.qaModule') || 'Module'}</th>
                                <th className="px-4 py-3 text-left font-medium min-w-[200px]">{t('qa.inventory.testCaseTable.caseName') || 'Case Name'}</th>
                                <th className="px-4 py-3 text-left font-medium min-w-[150px]">{t('qa.field.preconditions') || 'Preconditions'}</th>
                                <th className="px-4 py-3 text-center font-medium w-48">{t('qa.inventory.testCaseTable.testResult') || 'Test Result'}</th>
                                <th className="px-4 py-3 text-left font-medium min-w-[200px]">{t('qa.execution.stepsExpected') || 'Steps / Expected'}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {testCases.map(tc => {
                                const result = results[tc.id] || '';
                                return (
                                    <tr key={tc.id} className="align-top hover:bg-gray-50/50">
                                        <td className="px-4 py-3 text-xs font-mono text-blue-700">{tc.caseNo || '—'}</td>
                                        <td className="px-4 py-3 text-xs text-gray-600">{tc.qaModulePath || tc.qaModuleName || '—'}</td>
                                        <td className="px-4 py-3 text-sm text-gray-800 font-medium">{tc.title}</td>
                                        <td className="px-4 py-3 text-xs text-gray-500 whitespace-pre-wrap max-w-[200px] truncate">{tc.preconditions || '—'}</td>
                                        <td className="px-4 py-3">
                                            <div className="flex items-center justify-center gap-2">
                                                {RESULT_OPTIONS.map(opt => (
                                                    <label key={opt.value} className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border cursor-pointer text-xs font-medium transition-colors ${result === opt.value
                                                        ? opt.value === 'pass' ? 'bg-green-50 border-green-300 text-green-700' : opt.value === 'failed' ? 'bg-red-50 border-red-300 text-red-700' : 'bg-amber-50 border-amber-300 text-amber-700'
                                                        : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'
                                                    }`}>
                                                        <input type="radio" name={`result_${tc.id}`} value={opt.value} checked={result === opt.value} onChange={() => setResult(tc.id, opt.value)} className="sr-only" />
                                                        {opt.labelZh}
                                                    </label>
                                                ))}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 text-xs text-gray-500">
                                            {(tc.testSteps || []).map(s => (
                                                <div key={s.stepNumber} className="mb-1.5 last:mb-0">
                                                    <div><span className="font-mono text-gray-400 mr-1">{s.stepNumber}.</span>{s.stepDescription}</div>
                                                    {s.expectedResult && <div className="text-gray-400 ml-4 italic">{s.expectedResult}</div>}
                                                </div>
                                            ))}
                                            {(!tc.testSteps || tc.testSteps.length === 0) && '—'}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                <div className="px-1 py-2 text-sm text-gray-500">
                    <span className="text-sm text-gray-500">{filledCount} / {testCases.length} {t('qa.execution.evaluated') || 'evaluated'}</span>
                </div>
            </div>
        </StandardDrawer>
    );
};

export default BatchExecutionDrawer;
