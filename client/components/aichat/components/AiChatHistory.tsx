import React from 'react';
import { History, Loader2, Search, Trash2, X } from 'lucide-react';
import type { AiChatSession } from '../../../services/api/apiClient/apiClientTypes';
import { isFollowUpPrompt } from '../utils';

interface AiChatHistoryProps {
    sessions: AiChatSession[];
    sessionsLoading: boolean;
    sessionsError: string | null;
    currentSessionId: string | null;
    historySearchQuery: string;
    setHistorySearchQuery: (query: string) => void;
    setIsHistoryPanelOpen: (open: boolean) => void;
    handleOpenSession: (sessionId: string) => void;
    handleTerminateSessionFromList: (sessionId: string) => void;
    fetchSessions: () => void;
    language: string;
    t: (key: string) => string;
}

export const AiChatHistory: React.FC<AiChatHistoryProps> = ({
    sessions,
    sessionsLoading,
    sessionsError,
    currentSessionId,
    historySearchQuery,
    setHistorySearchQuery,
    setIsHistoryPanelOpen,
    handleOpenSession,
    handleTerminateSessionFromList,
    fetchSessions,
    language,
    t,
}) => {
    const getSessionTimeLabel = (session: AiChatSession): string => {
        try {
            const date = new Date(session.created_at);
            return date.toLocaleString(language === 'zh' ? 'zh-CN' : 'en-US', {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
            });
        } catch {
            return session.session_id.slice(0, 12) + '...';
        }
    };

    const getSessionPromptPreview = (session: AiChatSession): string => {
        const preview = String(session.preview_title || '').trim().replace(/\s+/g, ' ');
        if (!preview) return '';
        if (isFollowUpPrompt(preview)) return '';
        return preview.length > 120 ? `${preview.slice(0, 117)}...` : preview;
    };

    const visibleSessions = sessions.filter(
        (s) => !isFollowUpPrompt(String(s.preview_title || ''))
    );
    const searchLower = historySearchQuery.toLowerCase().trim();
    const filteredSessions = searchLower
        ? visibleSessions.filter((s) => {
            const preview = String(s.preview_title || '').toLowerCase();
            const timeLabel = getSessionTimeLabel(s).toLowerCase();
            return preview.includes(searchLower) || timeLabel.includes(searchLower);
        })
        : visibleSessions;

    return (
        <div
            className="absolute inset-x-0 bottom-0 top-16 z-40 bg-white flex flex-col"
            role="region"
            aria-label={t('ai.history.title') || 'Chat History'}
        >
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 bg-white shrink-0">
                <h4 className="text-sm font-medium text-gray-700 flex items-center gap-2">
                    <History size={14} className="text-gray-500" aria-hidden="true" />
                    {t('ai.history.title') || 'Chat History'}
                </h4>
                <button
                    onClick={() => setIsHistoryPanelOpen(false)}
                    className="p-1.5 hover:bg-gray-100 rounded text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1"
                    aria-label={t('ai.history.close') || 'Close history'}
                >
                    <X size={14} aria-hidden="true" />
                </button>
            </div>

            <div className="px-3 py-2 border-b border-gray-100 bg-gray-50/50 shrink-0">
                <div className="relative">
                    <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
                    <input
                        type="text"
                        value={historySearchQuery}
                        onChange={(e) => setHistorySearchQuery(e.target.value)}
                        placeholder={t('ai.history.searchPlaceholder') || 'Search conversations...'}
                        className="w-full pl-8 pr-8 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white"
                        aria-label={t('ai.history.searchPlaceholder') || 'Search conversations'}
                    />
                    {historySearchQuery && (
                        <button
                            onClick={() => setHistorySearchQuery('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 hover:bg-gray-200 rounded text-gray-400 hover:text-gray-600"
                            aria-label={t('ai.history.clearSearch') || 'Clear search'}
                        >
                            <X size={12} aria-hidden="true" />
                        </button>
                    )}
                </div>
            </div>

            {sessionsLoading && (
                <div className="flex-1 flex items-center justify-center py-8" role="status" aria-live="polite">
                    <Loader2 size={20} className="animate-spin text-gray-400" aria-hidden="true" />
                    <span className="sr-only">Loading...</span>
                </div>
            )}

            {sessionsError && !sessionsLoading && (
                <div className="flex-1 px-4 py-6 text-center text-sm text-red-500" role="alert">
                    {sessionsError}
                    <button
                        onClick={() => void fetchSessions()}
                        className="block mx-auto mt-2 text-xs text-blue-600 hover:underline focus:outline-none focus:ring-2 focus:ring-blue-500 rounded px-1"
                    >
                        {t('ai.history.retry') || 'Retry'}
                    </button>
                </div>
            )}

            {!sessionsLoading && !sessionsError && sessions.length === 0 && (
                <div className="flex-1 px-4 py-8 text-center text-sm text-gray-400">
                    {t('ai.history.empty') || 'No chat history yet'}
                </div>
            )}

            {!sessionsLoading && !sessionsError && sessions.length > 0 && (
                filteredSessions.length === 0 ? (
                    <div className="flex-1 px-4 py-8 text-center text-sm text-gray-400">
                        {t('ai.history.noResults') || 'No matching conversations'}
                    </div>
                ) : (
                    <ul
                        className="flex-1 overflow-y-auto divide-y divide-gray-100"
                        role="listbox"
                        aria-label={t('ai.history.title') || 'Chat sessions'}
                    >
                        {filteredSessions.map((session) => {
                            const isActive = session.session_id === currentSessionId;
                            return (
                                <li
                                    key={session.session_id}
                                    className={`group flex items-center gap-2 px-4 py-2.5 hover:bg-gray-50 transition-colors ${isActive ? 'bg-blue-50 border-l-2 border-blue-500' : ''}`}
                                    role="option"
                                    aria-selected={isActive}
                                >
                                    <button
                                        onClick={() => handleOpenSession(session.session_id)}
                                        className="flex-1 text-left min-w-0 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-inset rounded-sm"
                                        aria-current={isActive ? 'true' : undefined}
                                    >
                                        <div className={`text-sm truncate ${isActive ? 'text-blue-700 font-medium' : 'text-gray-700'}`}>
                                            {getSessionTimeLabel(session)}
                                        </div>
                                        {getSessionPromptPreview(session) && (
                                            <div className="text-xs text-gray-500 truncate mt-0.5">
                                                {getSessionPromptPreview(session)}
                                            </div>
                                        )}
                                        <div className="text-xs text-gray-400 flex items-center gap-2 mt-0.5">
                                            <span>{session.message_count} {t('ai.history.messages') || 'messages'}</span>
                                        </div>
                                    </button>
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            void handleTerminateSessionFromList(session.session_id);
                                        }}
                                        className="p-1.5 rounded hover:bg-red-50 text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-red-500 transition-opacity"
                                        title={t('ai.history.delete') || 'Delete'}
                                        aria-label={`${t('ai.history.delete') || 'Delete'} ${getSessionTimeLabel(session)}`}
                                    >
                                        <Trash2 size={14} aria-hidden="true" />
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )
            )}
        </div>
    );
};
