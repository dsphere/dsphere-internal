import React from 'react';
import { ChevronDown, Loader2, Rocket, Sparkles, X } from 'lucide-react';

export interface RDTaskDrawerDispatchPromptModelOption {
    provider: string;
    modelName: string;
    hasKey?: boolean;
}

export interface RDTaskDrawerDispatchPromptModalProps {
    t: (key: string) => string;
    isOpen: boolean;
    onClose: () => void;
    isDispatchingRdtask: boolean;
    isDispatchPromptLoading: boolean;
    dispatchPromptResolvedProductLine: { id: string; name: string; hasAiCodingProperty: boolean; logoUrl: string } | null;
    dispatchPromptProductLineName: string;
    dispatchPromptHasAiProperty: boolean;
    dispatchPromptModelSelectorRef: React.RefObject<HTMLDivElement | null>;
    showDispatchPromptModelSelector: boolean;
    setShowDispatchPromptModelSelector: React.Dispatch<React.SetStateAction<boolean>>;
    dispatchPromptAvailableModels: RDTaskDrawerDispatchPromptModelOption[];
    dispatchPromptActiveModel: { provider: string; modelName: string } | null;
    setDispatchPromptActiveModel: React.Dispatch<React.SetStateAction<{ provider: string; modelName: string } | null>>;
    dispatchPromptUsedProvider: string;
    dispatchPromptUsedModelName: string;
    dispatchPromptError: string;
    dispatchPromptText: string;
    setDispatchPromptText: React.Dispatch<React.SetStateAction<string>>;
    dispatchPromptChineseError: string;
    dispatchPromptChineseText: string;
    onRegenerate: () => void;
    onConfirm: () => void;
}

const RDTaskDrawerDispatchPromptModal: React.FC<RDTaskDrawerDispatchPromptModalProps> = ({
    t,
    isOpen,
    onClose,
    isDispatchingRdtask,
    isDispatchPromptLoading,
    dispatchPromptResolvedProductLine,
    dispatchPromptProductLineName,
    dispatchPromptHasAiProperty,
    dispatchPromptModelSelectorRef,
    showDispatchPromptModelSelector,
    setShowDispatchPromptModelSelector,
    dispatchPromptAvailableModels,
    dispatchPromptActiveModel,
    setDispatchPromptActiveModel,
    dispatchPromptUsedProvider,
    dispatchPromptUsedModelName,
    dispatchPromptError,
    dispatchPromptText,
    setDispatchPromptText,
    dispatchPromptChineseError,
    dispatchPromptChineseText,
    onRegenerate,
    onConfirm
}) => {
    if (!isOpen) return null;

    return (
        <>
            <div
                className="fixed inset-0 z-[80] bg-black bg-opacity-50 animate-fade-in"
                onClick={() => {
                    if (isDispatchingRdtask) return;
                    onClose();
                }}
            />
            <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden animate-scale-in">
                    <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-purple-50 to-blue-50 flex-shrink-0">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center">
                                <Sparkles className="text-white" size={20} />
                            </div>
                            <div>
                                <div className="text-xl font-bold text-gray-900">
                                    {t('rdtask.drawer.dispatchPrompt.title')}
                                </div>
                                <div className="text-sm text-gray-600 mt-0.5">
                                    {t('rdtask.drawer.dispatchPrompt.subtitle')}
                                </div>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => onClose()}
                            disabled={isDispatchingRdtask}
                            className="p-2 rounded-full hover:bg-white/50 text-gray-500 transition-colors disabled:opacity-60"
                        >
                            <X size={20} />
                        </button>
                    </div>
                    <div className="flex-1 overflow-auto p-6 space-y-4 bg-white">
                    {isDispatchPromptLoading ? (
                        <div className="py-16 flex flex-col items-center justify-center gap-3 text-gray-500">
                            <Loader2 size={28} className="animate-spin text-indigo-500" />
                            <span className="text-sm">{t('rdtask.drawer.dispatchPrompt.generating')}</span>
                        </div>
                    ) : (
                        <>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                <div className="border border-gray-200 rounded-lg bg-white p-3 text-sm">
                                    <div className="text-xs text-gray-500">{t('rdtask.drawer.belongProduct')}</div>
                                    <div className="mt-1 flex items-center gap-2 text-gray-900 font-medium">
                                        {dispatchPromptResolvedProductLine?.logoUrl ? (
                                            <img
                                                src={dispatchPromptResolvedProductLine.logoUrl}
                                                alt={dispatchPromptProductLineName || t('rdtask.drawer.dispatchPrompt.productLineLogoAlt')}
                                                className="w-5 h-5 rounded object-contain border border-gray-200 bg-white"
                                            />
                                        ) : null}
                                        <span className="truncate">{dispatchPromptProductLineName || (t('common.none') || 'None')}</span>
                                    </div>
                                </div>
                                <div className="border border-gray-200 rounded-lg bg-white p-3 text-sm">
                                    <div className="text-xs text-gray-500">{t('rdtask.drawer.dispatchPrompt.aiProperty')}</div>
                                    <div className="mt-1 text-gray-900 font-medium">
                                        {dispatchPromptHasAiProperty
                                            ? t('rdtask.drawer.dispatchPrompt.aiPropertyDetected')
                                            : t('rdtask.drawer.dispatchPrompt.aiPropertyNotDetected')}
                                    </div>
                                </div>
                                <div className="border border-gray-200 rounded-lg bg-white p-3 text-sm relative" ref={dispatchPromptModelSelectorRef}>
                                    <div className="text-xs text-gray-500">{t('rdtask.drawer.dispatchPrompt.modelLabel')}</div>
                                    <button
                                        type="button"
                                        onClick={() => setShowDispatchPromptModelSelector((prev) => !prev)}
                                        disabled={isDispatchPromptLoading || dispatchPromptAvailableModels.length <= 0}
                                        className="mt-1 w-full px-2 py-2 text-left border border-gray-200 rounded-lg bg-white hover:bg-gray-50 transition-colors flex items-center justify-between gap-2 disabled:opacity-60"
                                    >
                                        <span className="truncate text-gray-900 font-medium">
                                            {dispatchPromptActiveModel
                                                ? `${dispatchPromptActiveModel.provider}${dispatchPromptActiveModel.modelName ? ` / ${dispatchPromptActiveModel.modelName}` : ''}`
                                                : t('rdtask.drawer.dispatchPrompt.modelUnavailable')}
                                        </span>
                                        <ChevronDown size={14} className={`text-gray-400 transition-transform ${showDispatchPromptModelSelector ? 'rotate-180' : ''}`} />
                                    </button>
                                    {showDispatchPromptModelSelector && dispatchPromptAvailableModels.length > 0 ? (
                                        <div className="absolute top-full left-3 right-3 mt-1 bg-white rounded-lg shadow-lg border border-gray-200 z-20 max-h-56 overflow-auto">
                                            {dispatchPromptAvailableModels.map((model) => {
                                                const key = String(model.provider || '').trim().toLowerCase();
                                                const activeKey = String(dispatchPromptActiveModel?.provider || '').trim().toLowerCase();
                                                const isActive = Boolean(key) && key === activeKey;
                                                return (
                                                    <button
                                                        key={`${model.provider}:${model.modelName || ''}`}
                                                        type="button"
                                                        onClick={() => {
                                                            setDispatchPromptActiveModel({ provider: model.provider, modelName: model.modelName || '' });
                                                            setShowDispatchPromptModelSelector(false);
                                                        }}
                                                        className={`w-full text-left px-3 py-2 text-sm border-b border-gray-100 last:border-b-0 hover:bg-gray-50 ${isActive ? 'bg-indigo-50 text-indigo-700' : 'text-gray-800'}`}
                                                    >
                                                        <div className="font-medium">{model.provider}</div>
                                                        {model.modelName ? <div className="text-xs text-gray-500 mt-0.5">{model.modelName}</div> : null}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ) : null}
                                    <div className="mt-2 text-xs text-gray-500">
                                        {t('rdtask.drawer.dispatchPrompt.modelUsed')}: {dispatchPromptUsedProvider
                                            ? `${dispatchPromptUsedProvider}${dispatchPromptUsedModelName ? ` / ${dispatchPromptUsedModelName}` : ''}`
                                            : t('rdtask.drawer.dispatchPrompt.modelPending')}
                                    </div>
                                </div>
                            </div>

                            {dispatchPromptError ? (
                                <div className="border border-amber-200 bg-amber-50 rounded-lg px-4 py-3 text-sm text-amber-700">
                                    {dispatchPromptError}
                                </div>
                            ) : null}

                            <div className="space-y-2">
                                <div className="text-sm font-semibold text-gray-800">{t('rdtask.drawer.dispatchPrompt.promptLabel')}</div>
                                <textarea
                                    value={dispatchPromptText}
                                    onChange={(event) => setDispatchPromptText(event.target.value)}
                                    rows={16}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-sm text-gray-800 font-mono focus:ring-2 focus:ring-indigo-500 outline-none resize-y"
                                    placeholder={t('rdtask.drawer.dispatchPrompt.promptPlaceholder')}
                                />
                            </div>
                            <div className="space-y-2">
                                <div className="text-sm font-semibold text-gray-800">{t('rdtask.drawer.dispatchPrompt.promptLabelZh')}</div>
                                {dispatchPromptChineseError ? (
                                    <div className="border border-amber-200 bg-amber-50 rounded-lg px-4 py-3 text-sm text-amber-700">
                                        {dispatchPromptChineseError}
                                    </div>
                                ) : null}
                                <textarea
                                    value={dispatchPromptChineseText}
                                    readOnly
                                    rows={16}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-sm text-gray-800 font-mono focus:ring-2 focus:ring-indigo-500 outline-none resize-y"
                                    placeholder={t('rdtask.drawer.dispatchPrompt.promptPlaceholderZh')}
                                />
                            </div>
                        </>
                    )}
                </div>
                <div className="px-6 py-4 border-t border-gray-200 bg-white flex items-center justify-between gap-3 flex-shrink-0">
                    <button
                        type="button"
                        onClick={() => void onRegenerate()}
                        disabled={isDispatchPromptLoading || isDispatchingRdtask}
                        className="px-4 py-2 text-sm border border-indigo-200 text-indigo-700 rounded-lg hover:bg-indigo-50 disabled:opacity-60 inline-flex items-center gap-2 transition-colors"
                    >
                        {isDispatchPromptLoading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                        {String(dispatchPromptText || '').trim()
                            ? t('rdtask.drawer.dispatchPrompt.regenerate')
                            : t('rdtask.drawer.dispatchPrompt.generate')}
                    </button>
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => onClose()}
                            disabled={isDispatchingRdtask}
                            className="px-4 py-2 text-sm border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 disabled:opacity-60"
                        >
                            {t('common.cancel')}
                        </button>
                        <button
                            type="button"
                            onClick={() => void onConfirm()}
                            disabled={isDispatchPromptLoading || isDispatchingRdtask || !String(dispatchPromptText || '').trim()}
                            className="flex items-center gap-2 px-6 py-2 bg-gradient-to-r from-purple-600 to-blue-600 text-white rounded-lg hover:from-purple-700 hover:to-blue-700 transition-all shadow-sm disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                            {isDispatchingRdtask ? <Loader2 size={16} className="animate-spin" /> : <Rocket size={15} />}
                            {t('rdtask.drawer.dispatchPrompt.confirmUsePrompt')}
                        </button>
                    </div>
                </div>
            </div>
        </div>
        </>
    );
};

export default RDTaskDrawerDispatchPromptModal;
