import React from 'react';
import { ChevronDown, Eye, Mic, Paperclip, Send, X } from 'lucide-react';
import { HiddenFileInput, UiButton } from '@/components/uicontrols';
import type { ChatAttachmentMeta } from '../types';
import { INPUT_HISTORY_KEY, MAX_INPUT_HISTORY } from '../constants';
import { trackAutocompleteEvent } from '../../../services/aiChatTelemetry';

interface AiChatInputProps {
    input: string;
    setInput: (input: string) => void;
    cliAssistantMode: boolean;
    loading: boolean;
    uploadBusy: boolean;
    pendingAttachments: ChatAttachmentMeta[];
    contextEnabled: boolean;
    setContextEnabled: (enabled: boolean) => void;
    speechListening: boolean;
    showInputMenu: boolean;
    setShowInputMenu: (show: boolean) => void;
    inputHistory: string[];
    setInputHistory: React.Dispatch<React.SetStateAction<string[]>>;
    inputHistoryIndex: number;
    setInputHistoryIndex: (index: number) => void;
    autocompleteHint: string | null;
    setAutocompleteHint: (hint: string | null) => void;
    autocompleteDismissedPrefix: string | null;
    setAutocompleteDismissedPrefix: (prefix: string | null) => void;
    isComposing: boolean;
    setIsComposing: (composing: boolean) => void;
    currentSessionId: string | null;
    fileInputRef: React.RefObject<HTMLInputElement>;
    chatInputRef: React.RefObject<HTMLTextAreaElement>;
    chatFormRef: React.RefObject<HTMLFormElement>;
    inputMenuRef: React.RefObject<HTMLDivElement>;
    handleSubmit: (e: React.FormEvent) => void;
    handlePickFiles: () => void;
    handleFileInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    handleInputPaste: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void;
    removePendingAttachment: (id: number) => void;
    toggleVoice: () => void;
    stopGenerating: () => void;
    t: (key: string) => string;
}

export const AiChatInput: React.FC<AiChatInputProps> = ({
    input,
    setInput,
    cliAssistantMode,
    loading,
    uploadBusy,
    pendingAttachments,
    contextEnabled,
    setContextEnabled,
    speechListening,
    showInputMenu,
    setShowInputMenu,
    inputHistory,
    setInputHistory,
    inputHistoryIndex,
    setInputHistoryIndex,
    autocompleteHint,
    setAutocompleteHint,
    autocompleteDismissedPrefix,
    setAutocompleteDismissedPrefix,
    isComposing,
    setIsComposing,
    currentSessionId,
    fileInputRef,
    chatInputRef,
    chatFormRef,
    inputMenuRef,
    handleSubmit,
    handlePickFiles,
    handleFileInputChange,
    handleInputPaste,
    removePendingAttachment,
    toggleVoice,
    stopGenerating,
    t,
}) => {
    const inputCharCount = input.length;
    const inputTokenEstimate = input.trim() ? Math.ceil(input.trim().length / 4) : 0;

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        const target = e.currentTarget;
        const hasMultilineContent = input.includes('\n');
        const selectionStart = target.selectionStart ?? 0;
        const selectionEnd = target.selectionEnd ?? 0;

        if (e.key === 'Tab' && autocompleteHint && !isComposing && !e.shiftKey) {
            e.preventDefault();
            setInput(autocompleteHint);
            setAutocompleteHint(null);
            trackAutocompleteEvent('accepted', currentSessionId || undefined);
            return;
        }

        if (e.key === 'Escape' && autocompleteHint) {
            e.preventDefault();
            setAutocompleteDismissedPrefix(input);
            setAutocompleteHint(null);
            trackAutocompleteEvent('dismissed', currentSessionId || undefined);
            return;
        }

        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (autocompleteHint) {
                trackAutocompleteEvent('sent_after_accept', currentSessionId || undefined);
            }
            setAutocompleteHint(null);
            handleSubmit(e as unknown as React.FormEvent);
            return;
        }

        if (e.key === 'ArrowUp' && !hasMultilineContent && selectionStart === 0 && selectionEnd === 0) {
            e.preventDefault();
            if (inputHistory.length === 0) return;
            const newIndex = inputHistoryIndex === -1 ? 0 : Math.min(inputHistoryIndex + 1, inputHistory.length - 1);
            setInputHistoryIndex(newIndex);
            setInput(inputHistory[newIndex] || '');
            setAutocompleteHint(null);
            return;
        }

        if (
            e.key === 'ArrowDown' &&
            !hasMultilineContent &&
            selectionStart === target.value.length &&
            selectionEnd === target.value.length
        ) {
            e.preventDefault();
            if (inputHistoryIndex === -1) return;
            const newIndex = inputHistoryIndex - 1;
            if (newIndex < 0) {
                setInputHistoryIndex(-1);
                setInput('');
            } else {
                setInputHistoryIndex(newIndex);
                setInput(inputHistory[newIndex] || '');
            }
            setAutocompleteHint(null);
        }
    };

    return (
        <div
            className={
                cliAssistantMode
                    ? 'p-4 bg-zinc-900 border-t border-zinc-700 space-y-2 shrink-0'
                    : 'p-4 bg-white border-t border-gray-100 space-y-2 shrink-0'
            }
        >
            {cliAssistantMode && (
                <p className="text-xs text-zinc-500 font-mono">{t('ai.cliAssistant.subtitle')}</p>
            )}
            <HiddenFileInput
                inputRef={fileInputRef}
                multiple
                accept="image/jpeg,image/png,image/gif,image/webp,text/plain,text/markdown,text/csv,application/json,application/pdf"
                onChange={handleFileInputChange}
            />
            {pendingAttachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                    {pendingAttachments.map((a) => (
                        <span
                            key={a.id}
                            className={
                                cliAssistantMode
                                    ? 'inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-800 text-zinc-300 text-xs border border-zinc-600'
                                    : 'inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-gray-100 text-gray-700 text-xs border border-gray-200'
                            }
                        >
                            <span className="truncate max-w-[8rem]">{a.originalFileName}</span>
                            <UiButton
                                type="button"
                                className="text-gray-500 hover:text-red-600 p-0.5"
                                onClick={() => removePendingAttachment(a.id)}
                                aria-label={t('ai.attachments.remove')}
                            >
                                <X size={14} aria-hidden />
                            </UiButton>
                        </span>
                    ))}
                </div>
            )}
            <form
                ref={chatFormRef}
                onSubmit={handleSubmit}
                className={
                    cliAssistantMode
                        ? 'relative rounded-3xl border border-zinc-700/80 bg-zinc-950/80 p-3 space-y-2'
                        : 'relative rounded-3xl border border-gray-200/80 bg-gradient-to-b from-white to-gray-50/70 p-3 space-y-2 shadow-sm'
                }
            >
                <div className="relative">
                    <textarea
                        ref={chatInputRef}
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onPaste={handleInputPaste}
                        onCompositionStart={() => setIsComposing(true)}
                        onCompositionEnd={() => setIsComposing(false)}
                        onKeyDown={handleKeyDown}
                        placeholder={cliAssistantMode ? t('ai.cliAssistant.inputPlaceholder') : t('ai.input.placeholder')}
                        title={t('ai.attachments.pasteImage')}
                        rows={3}
                        className={
                            cliAssistantMode
                                ? 'w-full resize-none border-0 rounded-2xl px-3 py-2 text-sm font-mono focus:outline-none focus:ring-0 bg-transparent text-zinc-100 placeholder:text-zinc-500 min-h-[92px] max-h-[220px] overflow-y-auto relative z-10'
                                : 'w-full resize-none border-0 rounded-2xl px-3 py-2 text-sm leading-6 focus:outline-none focus:ring-0 bg-transparent text-gray-800 placeholder:text-gray-400 min-h-[92px] max-h-[220px] overflow-y-auto relative z-10'
                        }
                        autoFocus
                    />
                    {autocompleteHint && !cliAssistantMode && input.length >= 2 && (
                        <div 
                            className="absolute top-0 left-0 right-0 px-3 py-2 text-sm leading-6 pointer-events-none select-none overflow-hidden min-h-[92px]"
                            aria-hidden="true"
                        >
                            <span className="invisible">{input}</span>
                            <span className="text-gray-400">
                                {autocompleteHint.slice(input.length)}
                            </span>
                            <span className="text-gray-400 text-xs ml-2 bg-gray-100 px-1.5 py-0.5 rounded">
                                Tab
                            </span>
                        </div>
                    )}
                </div>
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        {!cliAssistantMode && (
                            <UiButton
                                type="button"
                                onClick={handlePickFiles}
                                disabled={uploadBusy || loading}
                                className="p-2 rounded-2xl bg-white text-gray-600 border border-gray-200 hover:bg-gray-100 disabled:opacity-50"
                                title={t('ai.attachments.add')}
                                aria-label={t('ai.attachments.add')}
                            >
                                <Paperclip size={15} />
                            </UiButton>
                        )}
                        <div className={cliAssistantMode ? 'text-[11px] text-zinc-600 font-mono px-1' : 'text-[11px] text-gray-400 px-1'}>
                            {inputCharCount} chars · ~{inputTokenEstimate} tokens
                        </div>
                    </div>
                    <div className="flex items-center gap-2 pr-14">
                        <div className="relative" ref={inputMenuRef}>
                            <UiButton
                                type="button"
                                onClick={() => setShowInputMenu(!showInputMenu)}
                                className={
                                    cliAssistantMode
                                        ? 'p-2 rounded-lg bg-zinc-800 text-zinc-400 border border-zinc-600 hover:bg-zinc-700'
                                        : 'p-2 rounded-2xl bg-white text-gray-600 border border-gray-200 hover:bg-gray-100'
                                }
                                title="More options"
                            >
                                <ChevronDown size={14} className={`transition-transform ${showInputMenu ? 'rotate-180' : ''}`} />
                            </UiButton>
                            {showInputMenu && (
                                <div className={`absolute right-0 bottom-full mb-1 w-40 rounded-lg shadow-xl border py-1 z-50 ${
                                    cliAssistantMode ? 'bg-zinc-800 border-zinc-700' : 'bg-white border-gray-200'
                                }`}>
                                    {!cliAssistantMode && (
                                        <button
                                            onClick={() => { handlePickFiles(); setShowInputMenu(false); }}
                                            disabled={uploadBusy || loading}
                                            className={`w-full flex items-center gap-2 px-3 py-2 text-xs disabled:opacity-50 ${cliAssistantMode ? 'text-zinc-300 hover:bg-zinc-700' : 'text-gray-700 hover:bg-gray-50'}`}
                                        >
                                            <Paperclip size={14} />
                                            <span>{t('ai.attachments.add')}</span>
                                        </button>
                                    )}
                                    {!cliAssistantMode && (
                                        <button
                                            onClick={() => { toggleVoice(); setShowInputMenu(false); }}
                                            className={`w-full flex items-center gap-2 px-3 py-2 text-xs ${cliAssistantMode ? 'text-zinc-300 hover:bg-zinc-700' : 'text-gray-700 hover:bg-gray-50'}`}
                                        >
                                            <Mic size={14} />
                                            <span>{speechListening ? t('ai.voice.stop') : t('ai.voice.start')}</span>
                                        </button>
                                    )}
                                    {!cliAssistantMode && (
                                        <button
                                            onClick={() => { setContextEnabled(!contextEnabled); setShowInputMenu(false); }}
                                            className={`w-full flex items-center gap-2 px-3 py-2 text-xs ${cliAssistantMode ? 'text-zinc-300 hover:bg-zinc-700' : 'text-gray-700 hover:bg-gray-50'}`}
                                        >
                                            <Eye size={14} />
                                            <span>{contextEnabled ? t('ai.context.enabled') : t('ai.context.disabled')}</span>
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
                <UiButton
                    type="submit"
                    disabled={
                        (!loading && (
                        (!input.trim() && pendingAttachments.length === 0) ||
                        (cliAssistantMode && pendingAttachments.length > 0)
                        ))
                    }
                    onClick={loading ? (e) => {
                        e.preventDefault();
                        stopGenerating();
                    } : undefined}
                    className={
                        cliAssistantMode
                            ? 'absolute bottom-2.5 right-2.5 bg-emerald-700 hover:bg-emerald-600 text-white p-2 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors border border-emerald-600 active:scale-95 transform duration-150'
                            : 'absolute bottom-2.5 right-2.5 bg-blue-600 hover:bg-blue-700 text-white p-2.5 rounded-2xl disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm active:scale-95 transform duration-150'
                    }
                    title={loading ? t('ai.status.stopGenerating') || 'Stop generating' : t('ai.send')}
                    aria-label={loading ? 'Stop generating' : t('ai.send')}
                >
                    {loading ? <X size={16} /> : <Send size={16} />}
                </UiButton>
            </form>
        </div>
    );
};
