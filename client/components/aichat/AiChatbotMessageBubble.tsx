import React from 'react';
import { Bot, User, Terminal, Copy, RotateCcw } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import type { Message } from './types';
import { ossProxyUrl } from './utils';

interface AiChatbotMessageBubbleProps {
    message: Message;
    cliAssistantMode: boolean;
    contentRenderer?: (bodyText: string) => React.ReactNode;
    /** Phase 2: Edit-then-send (fills input with content) */
    onResend?: (content: string) => void;
    /** Phase 2: One-click resend (immediately submits) */
    onResendDirect?: (content: string) => void;
    /** Phase 2: Show copy success/failure feedback */
    onCopyFeedback?: (success: boolean) => void;
}

const AiChatbotMessageBubble: React.FC<AiChatbotMessageBubbleProps> = ({
    message: m,
    cliAssistantMode,
    contentRenderer,
    onResend,
    onResendDirect,
    onCopyFeedback,
}) => {
    const { t } = useLanguage();

    // Phase 2: Copy with feedback
    const handleCopy = async (text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            onCopyFeedback?.(true);
        } catch {
            onCopyFeedback?.(false);
        }
    };
    const bodyText =
        m.role === 'user' && m.contentJson?.userText != null
            ? m.contentJson.userText
            : m.content;
    const atts = m.role === 'user' ? m.contentJson?.attachments : undefined;

    const bubbleClass = cliAssistantMode
        ? m.role === 'user'
            ? 'bg-zinc-800 text-emerald-300 border border-zinc-600 rounded-tr-none font-mono text-xs'
            : 'bg-zinc-900 text-zinc-200 border border-zinc-700 rounded-tl-none font-mono text-xs'
        : m.role === 'user'
            ? 'bg-blue-600 text-white rounded-tr-none'
            : 'bg-white text-gray-800 border border-gray-100 rounded-tl-none';

    const avatarClass = cliAssistantMode
        ? m.role === 'user'
            ? 'bg-zinc-800 text-zinc-400 border border-zinc-600'
            : 'bg-zinc-800 text-emerald-400 border border-zinc-600'
        : m.role === 'user'
            ? 'bg-blue-100 text-blue-600 border border-blue-200'
            : 'bg-indigo-100 text-indigo-600 border border-indigo-200';

    const avatarShape = m.role === 'user' ? 'rounded-full' : 'rounded-md';

    return (
        <div className={`flex gap-3 group ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {/* User action buttons & timestamp - left of bubble for user messages */}
            {m.role === 'user' && (
                <div className="flex flex-col justify-start items-end gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity shrink-0">
                    <div className="flex items-center gap-1">
                        {/* Phase 2: Copy with feedback */}
                        <button
                            onClick={() => void handleCopy(bodyText)}
                            className="p-1.5 rounded-md hover:bg-gray-200 text-gray-500 hover:text-gray-700 focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-blue-400"
                            title={t('ai.actions.copy') || 'Copy'}
                            aria-label={t('ai.actions.copyMessage') || 'Copy message'}
                        >
                            <Copy size={14} />
                        </button>
                        {/* Phase 2: One-click resend (primary action) */}
                        {onResendDirect && (
                            <button
                                onClick={() => onResendDirect(bodyText)}
                                className="p-1.5 rounded-md hover:bg-blue-100 text-blue-500 hover:text-blue-700 focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-blue-400"
                                title={t('ai.actions.resend') || 'Resend'}
                                aria-label={t('ai.actions.resendMessage') || 'Resend message'}
                            >
                                <RotateCcw size={14} />
                            </button>
                        )}
                        {/* Phase 2: Edit-then-send (secondary, if no direct resend) */}
                        {!onResendDirect && onResend && (
                            <button
                                onClick={() => onResend(bodyText)}
                                className="p-1.5 rounded-md hover:bg-gray-200 text-gray-500 hover:text-gray-700 focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-blue-400"
                                title={t('ai.actions.editResend') || 'Edit and resend'}
                                aria-label={t('ai.actions.editResendMessage') || 'Edit and resend message'}
                            >
                                <RotateCcw size={14} />
                            </button>
                        )}
                    </div>
                    {m.timestamp && (
                        <span className="text-[10px] text-gray-400 font-mono">
                            {new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                    )}
                </div>
            )}

            {/* Assistant avatar */}
            {m.role === 'assistant' && (
                <div className={`w-8 h-8 ${avatarShape} ${avatarClass} flex items-center justify-center shrink-0`}>
                    {cliAssistantMode ? <Terminal size={16} aria-hidden /> : <Bot size={16} />}
                </div>
            )}

            {/* Message bubble */}
            <div className={`relative max-w-[90%] rounded-2xl px-4 py-3 shadow-sm text-sm leading-relaxed ${bubbleClass}`}>
                {/* Attachments */}
                {atts && atts.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-2">
                        {atts.map((a) =>
                            String(a.mimeType || '').startsWith('image/') ? (
                                <a
                                    key={a.id}
                                    href={ossProxyUrl(a.ossObjectKey)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="block rounded-lg overflow-hidden border border-white/30 max-w-[140px]"
                                >
                                    <img
                                        src={ossProxyUrl(a.ossObjectKey)}
                                        alt={a.originalFileName}
                                        className="max-h-28 w-auto object-contain bg-white/10"
                                    />
                                </a>
                            ) : (
                                <a
                                    key={a.id}
                                    href={ossProxyUrl(a.ossObjectKey)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/15 text-xs hover:bg-white/25"
                                >
                                    {/* FileText icon */}
                                    <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                        <polyline points="14 2 14 8 20 8" />
                                    </svg>
                                    <span className="truncate max-w-[10rem]">{a.originalFileName}</span>
                                </a>
                            )
                        )}
                    </div>
                )}

                {/* Content */}
                <div className={cliAssistantMode && m.role === 'assistant' && m.cliRelayClientRequestId
                    ? 'whitespace-pre-wrap max-h-[min(50vh,28rem)] overflow-y-auto'
                    : 'whitespace-pre-wrap'
                }>
                    {contentRenderer ? contentRenderer(bodyText) : bodyText}
                </div>

                {/* Assistant metadata */}
                {m.role === 'assistant' && (m.durationMs != null || m.modelName) && (
                    <div className="mt-2 text-[10px] opacity-60 font-mono flex items-center gap-2">
                        {m.modelName?.trim() && <span>{m.modelName}</span>}
                        {m.modelName?.trim() && m.durationMs != null && <span> · </span>}
                        {m.durationMs != null && (
                            <span>{m.durationMs < 1000 ? `${m.durationMs}ms` : `${(m.durationMs / 1000).toFixed(1)}s`}</span>
                        )}
                    </div>
                )}

            </div>

            {/* Assistant action buttons - right of bubble */}
            {/* Phase 2: Copy with feedback */}
            {m.role === 'assistant' && (
                <div className="flex flex-col justify-start items-start gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity shrink-0">
                    <button
                        onClick={() => void handleCopy(bodyText)}
                        className="p-1.5 rounded-md hover:bg-gray-200 text-gray-500 hover:text-gray-700 focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-blue-400"
                        title={t('ai.actions.copy') || 'Copy'}
                        aria-label={t('ai.actions.copyResponse') || 'Copy assistant response'}
                    >
                        <Copy size={14} />
                    </button>
                    {m.timestamp && (
                        <span className="text-[10px] text-gray-400 font-mono">
                            {new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                    )}
                </div>
            )}

            {/* User avatar - right of bubble */}
            {m.role === 'user' && (
                <div className={`w-8 h-8 ${avatarShape} ${avatarClass} flex items-center justify-center shrink-0`}>
                    <User size={16} />
                </div>
            )}
        </div>
    );
};

export default AiChatbotMessageBubble;
