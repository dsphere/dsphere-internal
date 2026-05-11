import React from 'react';
import { Bot, ChevronDown, Sparkles, Terminal, RefreshCw, Minimize2, Maximize2, X, History } from 'lucide-react';
import { UiButton } from '@/components/uicontrols';
import { LLMLogo, type LLMComboxOption } from '@/components/uicontrols/LLMCombox';
import type { AiModelConfig } from '../types';
import { SELECTED_MODEL_KEY } from '../constants';

interface AiChatHeaderProps {
    cliAssistantMode: boolean;
    selectedModel: AiModelConfig | null;
    availableModels: AiModelConfig[];
    showModelSelector: boolean;
    setShowModelSelector: (show: boolean) => void;
    showMoreMenu: boolean;
    setShowMoreMenu: (show: boolean) => void;
    isHistoryPanelOpen: boolean;
    setIsHistoryPanelOpen: (open: boolean) => void;
    modelSelectorRef: React.RefObject<HTMLDivElement>;
    moreMenuRef: React.RefObject<HTMLDivElement>;
    setSelectedModel: (model: AiModelConfig) => void;
    handleNewChat: () => void;
    handleCloseChatbot: () => void;
    persistCliAssistantMode: (mode: boolean) => void;
    onCollapsePanel?: () => void;
    onExpand?: () => void;
    onDragStart?: (e: React.MouseEvent) => void;
    t: (key: string) => string;
}

export const AiChatHeader: React.FC<AiChatHeaderProps> = ({
    cliAssistantMode,
    selectedModel,
    availableModels,
    showModelSelector,
    setShowModelSelector,
    showMoreMenu,
    setShowMoreMenu,
    isHistoryPanelOpen,
    setIsHistoryPanelOpen,
    modelSelectorRef,
    moreMenuRef,
    setSelectedModel,
    handleNewChat,
    handleCloseChatbot,
    persistCliAssistantMode,
    onCollapsePanel,
    onExpand,
    onDragStart,
    t,
}) => {
    const headerClass = cliAssistantMode
        ? 'bg-zinc-900 border-b border-zinc-700 p-4 text-zinc-100 flex justify-between items-center shrink-0'
        : 'bg-gradient-to-r from-blue-600 to-indigo-600 p-4 text-white flex justify-between items-center shadow-md';

    return (
        <div className={headerClass} onMouseDown={onDragStart} style={onDragStart ? { cursor: 'move' } : undefined}>
            <div className="flex items-center gap-3 min-w-0">
                <div
                    className={
                        cliAssistantMode
                            ? 'p-1.5 bg-zinc-800 rounded-lg text-emerald-400 border border-zinc-600'
                            : 'p-1.5 bg-white/20 rounded-lg backdrop-blur-sm'
                    }
                >
                    {cliAssistantMode ? <Terminal size={18} aria-hidden /> : <Bot size={18} />}
                </div>

                {cliAssistantMode ? (
                    <div className="min-w-0">
                        <h3 className="font-bold flex items-center gap-2 font-mono text-sm tracking-tight">
                            <span className="text-emerald-400">$</span>
                            {t('ai.cliAssistant.title')}
                            <span className="px-2 py-0.5 bg-zinc-800 rounded text-[10px] font-medium uppercase tracking-wider text-emerald-300 border border-zinc-600">
                                CLI
                            </span>
                        </h3>
                        <p className="text-xs text-zinc-400 mt-0.5 font-mono">
                            {t('ai.cliAssistant.subtitle')}
                        </p>
                    </div>
                ) : availableModels.length > 1 ? (
                    <div className="relative" ref={modelSelectorRef}>
                        <UiButton
                            onClick={() => setShowModelSelector(!showModelSelector)}
                            className="text-left hover:bg-white/10 rounded-lg px-2 py-1 -ml-2 transition-colors group"
                        >
                            <h3 className="text-sm font-bold flex items-center gap-2">
                                {t('ai.title')}
                                <span className="px-1.5 py-0.5 bg-white/20 rounded-full text-[10px] font-medium uppercase tracking-wider group-hover:bg-white/30 transition-colors">
                                    {selectedModel?.provider}
                                </span>
                                <ChevronDown size={10} className={`transition-transform ${showModelSelector ? 'rotate-180' : ''}`} />
                            </h3>
                            <p className="text-[10px] text-blue-100 opacity-90 flex items-center gap-1">
                                <Sparkles size={8} />
                                {t('ai.poweredBy')} {selectedModel?.modelName || t('ai.advancedAI')}
                            </p>
                        </UiButton>

                        {showModelSelector && (
                            <div className="absolute top-full left-0 mt-2 w-64 bg-white rounded-lg shadow-xl border border-gray-200 py-1 z-50 animate-fade-in">
                                {availableModels.map((model) => {
                                    const logoOption: LLMComboxOption = { value: model.key, label: model.modelName, provider: model.provider, modelName: model.modelName };
                                    return (
                                        <UiButton
                                            key={model.key}
                                            onClick={() => {
                                                if (!model.hasKey) return;
                                                setSelectedModel(model);
                                                localStorage.setItem(SELECTED_MODEL_KEY, model.key);
                                                setShowModelSelector(false);
                                            }}
                                            className={`w-full text-left px-4 py-2.5 text-sm transition-colors ${!model.hasKey
                                                ? 'text-gray-400 bg-gray-50 cursor-not-allowed'
                                                : selectedModel?.key === model.key
                                                ? 'bg-blue-50 text-blue-700 font-medium'
                                                : 'text-gray-700 hover:bg-gray-50'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <LLMLogo option={logoOption} sizeClass="w-8 h-8" />
                                                    <div className="min-w-0">
                                                        <div className="font-medium capitalize">{model.provider}</div>
                                                        <div className="text-xs text-gray-500 flex items-center gap-1 flex-wrap">
                                                            {model.modelName}
                                                            {model.isActive && (
                                                                <span className="inline-flex items-center rounded-full px-1.5 py-0.5 bg-green-100 text-green-700 text-[10px] font-medium">
                                                                    Active
                                                                </span>
                                                            )}
                                                            {!model.hasKey && (
                                                                <span className="inline-flex items-center rounded-full px-1.5 py-0.5 bg-gray-100 text-gray-600 text-[10px] font-medium">
                                                                    Not Configured
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                                {selectedModel?.key === model.key && (
                                                    <div className="w-2 h-2 rounded-full bg-blue-600"></div>
                                                )}
                                            </div>
                                        </UiButton>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                ) : selectedModel ? (
                    <div className="min-w-0">
                        <h3 className="text-sm font-bold flex items-center gap-2">
                            {t('ai.title')}
                            <span className="px-1.5 py-0.5 bg-white/20 rounded-full text-[10px] font-medium uppercase tracking-wider">
                                {selectedModel.provider}
                            </span>
                        </h3>
                        <p className="text-[10px] text-blue-100 opacity-90 flex items-center gap-1">
                            <Sparkles size={8} />
                            {t('ai.poweredBy')} {selectedModel.modelName || t('ai.advancedAI')}
                        </p>
                    </div>
                ) : null}
            </div>

            <div className="flex items-center gap-1 shrink-0">
                {!cliAssistantMode && (
                    <UiButton
                        type="button"
                        onClick={() => setIsHistoryPanelOpen(!isHistoryPanelOpen)}
                        className={`p-1.5 rounded-lg transition-colors ${
                            isHistoryPanelOpen
                                ? 'bg-white/30 text-white'
                                : 'hover:bg-white/20 text-white/80 hover:text-white'
                        }`}
                        title={t('ai.history.toggle') || 'Chat History'}
                        aria-label={t('ai.history.toggle') || 'Chat History'}
                        aria-pressed={isHistoryPanelOpen}
                    >
                        <History size={14} aria-hidden />
                    </UiButton>
                )}
                
                <div className="relative" ref={moreMenuRef}>
                    <UiButton
                        type="button"
                        onClick={() => setShowMoreMenu(!showMoreMenu)}
                        className={
                            cliAssistantMode
                                ? 'flex items-center gap-1 px-2 py-1 rounded-lg transition-colors text-xs font-medium text-zinc-300 hover:bg-zinc-800 border border-zinc-600'
                                : 'flex items-center gap-1 px-2 py-1 bg-white/10 hover:bg-white/20 rounded-lg transition-colors text-xs font-medium text-white'
                        }
                        title="More options"
                    >
                        <RefreshCw size={12} />
                        <ChevronDown size={10} className={`transition-transform ${showMoreMenu ? 'rotate-180' : ''}`} />
                    </UiButton>
                    {showMoreMenu && (
                        <div className={`absolute right-0 top-full mt-1 w-36 rounded-lg shadow-xl border py-1 z-50 ${
                            cliAssistantMode ? 'bg-zinc-800 border-zinc-700' : 'bg-white border-gray-200'
                        }`}>
                            <button
                                onClick={() => {
                                    handleNewChat();
                                    setShowMoreMenu(false);
                                }}
                                className={`w-full flex items-center gap-2 px-3 py-2 text-xs ${
                                    cliAssistantMode
                                        ? 'text-zinc-300 hover:bg-zinc-700'
                                        : 'text-gray-700 hover:bg-gray-50'
                                }`}
                            >
                                <RefreshCw size={12} />
                                <span>{t('ai.button.new')}</span>
                            </button>
                            <button
                                onClick={() => {
                                    persistCliAssistantMode(!cliAssistantMode);
                                    setShowMoreMenu(false);
                                }}
                                className={`w-full flex items-center gap-2 px-3 py-2 text-xs ${
                                    cliAssistantMode
                                        ? 'text-emerald-400 hover:bg-zinc-700'
                                        : 'text-gray-700 hover:bg-gray-50'
                                }`}
                            >
                                <Terminal size={12} />
                                <span>{cliAssistantMode ? 'Exit CLI' : t('ai.cliAssistant.toggle')}</span>
                            </button>
                        </div>
                    )}
                </div>

                {!onCollapsePanel && (
                    <UiButton
                        type="button"
                        onClick={onExpand}
                        className={
                            cliAssistantMode
                                ? 'p-1.5 hover:bg-zinc-800 rounded-lg transition-colors text-zinc-300'
                                : 'p-1.5 hover:bg-white/20 rounded-lg transition-colors text-white'
                        }
                        title="Expand"
                    >
                        <Maximize2 size={14} aria-hidden />
                    </UiButton>
                )}
                {onCollapsePanel && (
                    <UiButton
                        type="button"
                        onClick={onCollapsePanel}
                        className={
                            cliAssistantMode
                                ? 'p-1.5 hover:bg-zinc-800 rounded-lg transition-colors text-zinc-300'
                                : 'p-1.5 hover:bg-white/20 rounded-lg transition-colors text-white'
                        }
                        title="Collapse"
                    >
                        <Minimize2 size={14} aria-hidden />
                    </UiButton>
                )}
                {handleCloseChatbot && (
                    <UiButton
                        onClick={handleCloseChatbot}
                        className={
                            cliAssistantMode
                                ? 'p-1.5 hover:bg-zinc-800 rounded-lg transition-colors text-zinc-300'
                                : 'p-1.5 hover:bg-white/20 rounded-lg transition-colors text-white'
                        }
                        title="Close"
                    >
                        <X size={14} />
                    </UiButton>
                )}
            </div>
        </div>
    );
};
