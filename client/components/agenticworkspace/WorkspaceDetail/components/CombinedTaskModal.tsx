import React from 'react';
import { Loader2, Play, Sparkles, X } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';

interface CombinedTaskModalProps {
    isOpen: boolean;
    title: string;
    instruction: string;
    isStarting: boolean;
    onTitleChange: (title: string) => void;
    onInstructionChange: (instruction: string) => void;
    onStart: () => void;
    onClose: () => void;
}

const CombinedTaskModal: React.FC<CombinedTaskModalProps> = ({
    isOpen,
    title,
    instruction,
    isStarting,
    onTitleChange,
    onInstructionChange,
    onStart,
    onClose,
}) => {
    const { t } = useLanguage();
    const tr = (key: string, fallback: string) => {
        const value = t(key);
        return value && value !== key ? value : fallback;
    };
    if (!isOpen) return null;

    return (
        <>
            <div
                className="fixed inset-0 bg-black bg-opacity-50 z-40 animate-fade-in"
                onClick={() => {
                    if (isStarting) return;
                    onClose();
                }}
            />
            <div className="fixed inset-0 flex items-center justify-center z-50 p-4">
                <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl animate-scale-in max-h-[90vh] flex flex-col">
                    <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-purple-50 to-blue-50 flex-shrink-0">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center">
                                <Sparkles className="text-white" size={20} />
                            </div>
                            <div>
                                <h2 className="text-xl font-bold text-gray-900">{tr('agenticworkspace.combinedModal.title', 'Preview Combined Prompt')}</h2>
                                <p className="text-sm text-gray-600">{tr('agenticworkspace.combinedModal.subtitle', 'Review and edit the merged prompt before starting one combined execution.')}</p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                if (isStarting) return;
                                onClose();
                            }}
                            className="p-2 rounded-full hover:bg-white/50 text-gray-500 transition-colors disabled:opacity-50"
                            disabled={isStarting}
                        >
                            <X size={20} />
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto p-6 space-y-4">
                        <div className="rounded-xl border border-blue-100 bg-gradient-to-br from-blue-50 to-indigo-50 p-4">
                            <p className="text-xs text-gray-700">
                                {tr('agenticworkspace.combinedModal.tip', 'Selected tasks are merged into one executable prompt. You can adjust the title and instruction before launch.')}
                            </p>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{tr('agenticworkspace.combinedModal.field.title', 'Task Title')}</label>
                            <input
                                type="text"
                                value={title}
                                onChange={(event) => onTitleChange(event.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none"
                                disabled={isStarting}
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{tr('agenticworkspace.combinedModal.field.instruction', 'Combined Instruction')}</label>
                            <textarea
                                value={instruction}
                                onChange={(event) => onInstructionChange(event.target.value)}
                                rows={14}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none resize-y text-xs text-gray-700 font-mono leading-5"
                                disabled={isStarting}
                            />
                        </div>
                    </div>

                    <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-200 bg-white">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isStarting}
                            className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
                        >
                            {tr('common.cancel', 'Cancel')}
                        </button>
                        <button
                            type="button"
                            onClick={onStart}
                            disabled={isStarting}
                            className="flex items-center gap-2 px-6 py-2 bg-gradient-to-r from-purple-600 to-blue-600 text-white rounded-lg hover:from-purple-700 hover:to-blue-700 transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isStarting ? (
                                <>
                                    <Loader2 className="animate-spin" size={18} />
                                    {tr('agenticworkspace.taskDetail.action.starting', 'Starting…')}
                                </>
                            ) : (
                                <>
                                    <Play size={16} />
                                    {tr('agenticworkspace.combinedModal.action.start', 'Start Combined Task')}
                                </>
                            )}
                        </button>
                    </div>
                </div>
            </div>
        </>
    );
};

export default CombinedTaskModal;
