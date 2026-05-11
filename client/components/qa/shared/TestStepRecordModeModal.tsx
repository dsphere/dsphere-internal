import React from 'react';
import { Bot, Radio, Sparkles, X } from 'lucide-react';
import UiButton from '../../uicontrols/UiButton';
import PlainTextInput from '../../uicontrols/PlainTextInput';

type RecordMode = 'manual' | 'agentic';

type TestStepRecordModeModalProps = {
    isOpen: boolean;
    mode: RecordMode;
    operationValue: string;
    expectedResultValue: string;
    operationError?: string;
    expectedResultError?: string;
    onSelectMode: (mode: RecordMode) => void;
    onChangeOperation: (value: string) => void;
    onChangeExpectedResult: (value: string) => void;
    onClose: () => void;
    onConfirm: () => void;
    t: (key: string) => string;
};

const cardBaseClass = 'w-full rounded-xl border p-4 text-left transition-all';

const TestStepRecordModeModal: React.FC<TestStepRecordModeModalProps> = ({
    isOpen,
    mode,
    operationValue,
    expectedResultValue,
    operationError,
    expectedResultError,
    onSelectMode,
    onChangeOperation,
    onChangeExpectedResult,
    onClose,
    onConfirm,
    t
}) => {
    if (!isOpen) return null;

    return (
        <>
            <div className="fixed inset-0 bg-black/50 z-40 animate-fade-in" onClick={onClose} />
            <div className="fixed inset-0 flex items-center justify-center z-50 p-4">
                <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl animate-scale-in max-h-[90vh] flex flex-col">
                    <div className="px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-purple-50 to-blue-50 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center">
                                <Sparkles className="text-white" size={20} />
                            </div>
                            <div>
                                <h3 className="text-xl font-bold text-gray-900">
                                    {t('qa.recordMode.title') || 'Select Record Mode'}
                                </h3>
                                <p className="text-sm text-gray-600">
                                    {t('qa.recordMode.subtitle') || 'Choose how to create this workflow recording.'}
                                </p>
                            </div>
                        </div>
                        <UiButton
                            type="button"
                            onClick={onClose}
                            className="p-2 rounded-lg text-gray-500 hover:bg-white/70 transition-colors"
                        >
                            <X size={18} />
                        </UiButton>
                    </div>

                    <div className="p-6 space-y-3">
                        <button
                            type="button"
                            onClick={() => onSelectMode('agentic')}
                            className={`${cardBaseClass} ${mode === 'agentic'
                                ? 'border-purple-300 bg-purple-50 shadow-sm'
                                : 'border-gray-200 bg-white hover:border-purple-200 hover:bg-purple-50/40'
                                }`}
                        >
                            <div className="flex items-start gap-3">
                                <div className={`mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-lg ${mode === 'agentic' ? 'bg-purple-100 text-purple-700' : 'bg-gray-100 text-gray-600'}`}>
                                    <Bot size={16} />
                                </div>
                                <div className="min-w-0">
                                    <div className="text-sm font-semibold text-gray-900">
                                        {t('qa.recordMode.agenticTitle') || 'Agentic Mode'}
                                    </div>
                                    <p className="mt-1 text-xs text-gray-600">
                                        {t('qa.recordMode.agenticDesc') || 'No human interaction. Dispatch a generic navigator task to CLI and use Operation + Expected Result as the goal.'}
                                    </p>
                                </div>
                            </div>
                        </button>

                        <button
                            type="button"
                            onClick={() => onSelectMode('manual')}
                            className={`${cardBaseClass} ${mode === 'manual'
                                ? 'border-blue-300 bg-blue-50 shadow-sm'
                                : 'border-gray-200 bg-white hover:border-blue-200 hover:bg-blue-50/40'
                                }`}
                        >
                            <div className="flex items-start gap-3">
                                <div className={`mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-lg ${mode === 'manual' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'}`}>
                                    <Radio size={16} />
                                </div>
                                <div className="min-w-0">
                                    <div className="text-sm font-semibold text-gray-900">
                                        {t('qa.recordMode.manualTitle') || 'Manually Mode'}
                                    </div>
                                    <p className="mt-1 text-xs text-gray-600">
                                        {t('qa.recordMode.manualDesc') || 'Use the existing manual workflow recording process.'}
                                    </p>
                                </div>
                            </div>
                        </button>

                        {mode === 'agentic' ? (
                            <div className="rounded-xl border border-purple-200 bg-purple-50/40 p-4 space-y-3">
                                <div>
                                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                                        {t('qa.recordMode.operationLabel') || 'Step Operation'}
                                    </label>
                                    <PlainTextInput
                                        value={operationValue}
                                        onChange={(event) => onChangeOperation(event.target.value)}
                                        placeholder={t('qa.recordMode.operationPlaceholder') || 'Describe the operation to execute'}
                                        className={`w-full px-3 py-2 text-sm border rounded-lg bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none ${operationError ? 'border-red-300' : 'border-gray-300'}`}
                                    />
                                    {operationError ? <p className="mt-1 text-xs text-red-600">{operationError}</p> : null}
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                                        {t('qa.recordMode.expectedResultLabel') || 'Expected Result'}
                                    </label>
                                    <textarea
                                        value={expectedResultValue}
                                        onChange={(event) => onChangeExpectedResult(event.target.value)}
                                        placeholder={t('qa.recordMode.expectedResultPlaceholder') || 'Describe the expected result'}
                                        rows={3}
                                        className={`w-full px-3 py-2 text-sm border rounded-lg bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none resize-y ${expectedResultError ? 'border-red-300' : 'border-gray-300'}`}
                                    />
                                    {expectedResultError ? <p className="mt-1 text-xs text-red-600">{expectedResultError}</p> : null}
                                </div>
                            </div>
                        ) : null}
                    </div>

                    <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex items-center justify-end gap-2">
                        <UiButton
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 bg-white hover:bg-gray-100 text-sm font-medium"
                        >
                            {t('common.cancel') || 'Cancel'}
                        </UiButton>
                        <UiButton
                            type="button"
                            onClick={onConfirm}
                            className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium shadow-sm"
                        >
                            {t('common.confirm') || 'Confirm'}
                        </UiButton>
                    </div>
                </div>
            </div>
        </>
    );
};

export default TestStepRecordModeModal;
