import React from 'react';
import { Bot, Loader2, Sparkles, Terminal } from 'lucide-react';
import { api } from '../../../services/api';
import AiChatbotMessageBubble from '../AiChatbotMessageBubble';
import type { Message, Suggestion, InFlightMessage } from '../types';
import { trackResendAttempt } from '../../../services/aiChatTelemetry';

interface AiChatMessagesProps {
    messages: Message[];
    cliAssistantMode: boolean;
    loading: boolean;
    historyLoading: boolean;
    inFlightMessage: InFlightMessage | null;
    suggestions: Suggestion[];
    loadingSuggestions: boolean;
    followUps: string[];
    currentSessionId: string | null;
    messagesEndRef: React.RefObject<HTMLDivElement>;
    setInput: (input: string) => void;
    setSuggestions: (suggestions: Suggestion[]) => void;
    setFollowUps: (followUps: string[]) => void;
    submitChatForm: () => void;
    showToast: (message: string, duration?: number) => void;
    t: (key: string) => string;
}

export const AiChatMessages: React.FC<AiChatMessagesProps> = ({
    messages,
    cliAssistantMode,
    loading,
    historyLoading,
    inFlightMessage,
    suggestions,
    loadingSuggestions,
    followUps,
    currentSessionId,
    messagesEndRef,
    setInput,
    setSuggestions,
    setFollowUps,
    submitChatForm,
    showToast,
    t,
}) => {
    return (
        <div
            className={
                cliAssistantMode
                    ? 'flex-1 overflow-y-auto p-4 space-y-4 bg-zinc-950 min-h-0'
                    : 'flex-1 overflow-y-auto p-4 space-y-4 bg-gray-50 min-h-0'
            }
        >
            {messages.length === 0 && (
                <div
                    className={
                        cliAssistantMode
                            ? 'flex flex-col items-center justify-center h-full text-center p-8 text-zinc-500'
                            : 'flex flex-col items-center justify-center h-full text-center opacity-50 p-8'
                    }
                >
                    <div
                        className={
                            cliAssistantMode
                                ? 'w-16 h-16 bg-zinc-900 rounded-lg flex items-center justify-center mb-4 text-emerald-500 border border-zinc-700'
                                : 'w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mb-4 text-blue-500'
                        }
                    >
                        {cliAssistantMode ? <Terminal size={32} /> : <Sparkles size={32} />}
                    </div>
                    <p
                        className={
                            cliAssistantMode
                                ? 'text-zinc-300 font-medium font-mono text-sm'
                                : 'text-gray-500 font-medium'
                        }
                    >
                        {cliAssistantMode ? t('ai.cliAssistant.welcomeTitle') : t('ai.welcome.title')}
                    </p>
                    <p
                        className={
                            cliAssistantMode
                                ? 'text-sm text-zinc-500 mt-2 max-w-sm font-mono'
                                : 'text-sm text-gray-400 mt-2 max-w-sm'
                        }
                    >
                        {cliAssistantMode ? t('ai.cliAssistant.welcomeSubtitle') : t('ai.welcome.subtitle')}
                    </p>

                    <div className="flex flex-col gap-2 mt-6 w-full max-w-xs">
                        {!cliAssistantMode && loadingSuggestions && (
                            <div className="text-xs text-gray-400 italic">{t('ai.suggestions.loading')}</div>
                        )}
                        {!cliAssistantMode && suggestions.length > 0 && suggestions.map((suggestion, idx) => (
                            <button
                                key={suggestion.id || idx}
                                onClick={() => {
                                    api.clickAiChatSuggestion(suggestion.id).catch(() => {});
                                    setInput(suggestion.text);
                                    setSuggestions([]);
                                    setTimeout(() => submitChatForm(), 0);
                                }}
                                className="text-left px-4 py-2.5 rounded-lg bg-white border border-gray-200 text-sm text-gray-700 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 transition-colors shadow-sm"
                            >
                                {suggestion.text}
                            </button>
                        ))}
                        {!cliAssistantMode && !loadingSuggestions && suggestions.length === 0 && (
                            <div className="text-xs text-gray-400 italic">Start a conversation by typing below</div>
                        )}
                        {cliAssistantMode && (
                            <button
                                onClick={() => {
                                    setInput('help');
                                    setTimeout(() => submitChatForm(), 0);
                                }}
                                className="text-left px-4 py-2.5 rounded-lg bg-zinc-800 border border-zinc-600 text-sm text-zinc-300 hover:bg-zinc-700 transition-colors font-mono"
                            >
                                help
                            </button>
                        )}
                    </div>
                </div>
            )}

            {historyLoading && (
                <div className="space-y-4 animate-pulse" role="status" aria-label={t('ai.history.loading') || 'Loading history...'}>
                    <div className="flex gap-3 justify-end">
                        <div className="bg-gray-200 rounded-2xl rounded-tr-none w-48 h-10" />
                    </div>
                    <div className="flex gap-3 justify-start">
                        <div className="w-8 h-8 rounded-full bg-gray-200 shrink-0" />
                        <div className="bg-gray-100 rounded-2xl rounded-tl-none w-64 h-16" />
                    </div>
                    <div className="flex gap-3 justify-end">
                        <div className="bg-gray-200 rounded-2xl rounded-tr-none w-36 h-10" />
                    </div>
                    <span className="sr-only">{t('ai.history.loading') || 'Loading history...'}</span>
                </div>
            )}

            {!historyLoading && messages.map((m, idx) => (
                <AiChatbotMessageBubble
                    key={idx}
                    message={m}
                    cliAssistantMode={cliAssistantMode}
                    onResendDirect={(content) => {
                        trackResendAttempt(currentSessionId || 'new', 'one_click');
                        setInput(content);
                        setTimeout(() => submitChatForm(), 0);
                    }}
                    onResend={(content) => {
                        trackResendAttempt(currentSessionId || 'new', 'edit_then_send');
                        setInput(content);
                    }}
                    onCopyFeedback={(success) => {
                        showToast(
                            success 
                                ? (t('ai.actions.copied') || 'Copied!') 
                                : (t('ai.actions.copyFailed') || 'Copy failed'),
                            1500
                        );
                    }}
                />
            ))}

            {(loading || inFlightMessage?.isStreaming) && (
                <div className="flex gap-3 justify-start">
                    <div
                        className={
                            cliAssistantMode
                                ? 'w-8 h-8 rounded-md bg-zinc-800 text-emerald-400 flex items-center justify-center shrink-0 border border-zinc-600'
                                : 'w-8 h-8 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0 border border-indigo-200'
                        }
                    >
                        {cliAssistantMode ? <Terminal size={16} aria-hidden /> : <Bot size={16} />}
                    </div>
                    <div
                        className={
                            cliAssistantMode
                                ? 'bg-zinc-900 border border-zinc-700 rounded-lg rounded-tl-none px-4 py-3 shadow-sm font-mono max-w-md'
                                : 'bg-white border border-gray-100 rounded-2xl rounded-tl-none px-4 py-3 shadow-sm max-w-md'
                        }
                    >
                        {inFlightMessage?.toolProgress && inFlightMessage.toolProgress.length > 0 && (
                            <div className={`space-y-1 mb-2 ${cliAssistantMode ? 'text-zinc-300' : 'text-gray-600'}`}>
                                {inFlightMessage.toolProgress.slice(-3).map((progress, idx) => (
                                    <div key={idx} className="text-xs flex items-center gap-1.5">
                                        <span className={cliAssistantMode ? 'text-emerald-400' : 'text-indigo-500'}>›</span>
                                        <span>{progress}</span>
                                    </div>
                                ))}
                            </div>
                        )}
                        <div className="flex items-center gap-2">
                            <Loader2
                                size={16}
                                className={
                                    cliAssistantMode
                                        ? 'animate-spin text-emerald-500'
                                        : 'animate-spin text-indigo-500'
                                }
                            />
                            <span className={cliAssistantMode ? 'text-xs text-zinc-400' : 'text-xs text-gray-400'}>
                                {inFlightMessage?.toolProgress && inFlightMessage.toolProgress.length > 0
                                    ? (cliAssistantMode ? 'Processing...' : t('ai.status.processing') || 'Processing...')
                                    : (cliAssistantMode ? t('ai.cliAssistant.thinking') : t('ai.status.thinking'))}
                            </span>
                        </div>
                    </div>
                </div>
            )}

            {!loading && messages.length > 0 && messages[messages.length - 1]?.role === 'assistant' && followUps.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-4">
                    {followUps.map((followUp, idx) => (
                        <button
                            key={idx}
                            onClick={() => {
                                setInput(followUp);
                                setFollowUps([]);
                                setTimeout(() => submitChatForm(), 0);
                            }}
                            className="px-3 py-1.5 rounded-full bg-blue-50 border border-blue-200 text-xs text-blue-700 hover:bg-blue-100 transition-colors"
                        >
                            {followUp}
                        </button>
                    ))}
                </div>
            )}
            <div ref={messagesEndRef} />
        </div>
    );
};
