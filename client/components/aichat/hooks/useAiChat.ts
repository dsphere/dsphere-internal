import { useState, useRef, useEffect, useCallback } from 'react';
import { api } from '../../../services/api';
import type { AiChatSession } from '../../../services/api/apiClient/apiClientTypes';
import type { Message, AiModelConfig, Suggestion, ChatAttachmentMeta, InFlightMessage } from '../types';
import { 
    CLI_ASSISTANT_LS_KEY, 
    INPUT_HISTORY_KEY, 
    MAX_INPUT_HISTORY, 
    SUGGESTION_CACHE_KEY, 
    SUGGESTION_CACHE_TTL_MS,
    LAST_SESSION_KEY,
    SELECTED_MODEL_KEY
} from '../constants';
import { buildAiConfigKey, parseHistoryContentJson } from '../utils';
import {
    initAiChatTelemetry,
    trackPanelOpen,
    trackPanelClose,
    trackHistoryOpen,
    trackHistoryClose,
    trackSessionSwitch,
    trackSessionDelete,
    trackSuggestionRender,
    trackNewChat,
    trackStopGenerating,
} from '../../../services/aiChatTelemetry';

interface UseAiChatOptions {
    language: string;
    t: (key: string) => string;
    prefillRequest?: { text: string; token: number } | null;
    onClose?: () => void;
}

export function useAiChat({ language, t, prefillRequest, onClose }: UseAiChatOptions) {
    const [messages, setMessages] = useState<Message[]>([]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const [cliAssistantMode, setCliAssistantMode] = useState(() => {
        if (typeof window === 'undefined') return false;
        try {
            return window.localStorage.getItem(CLI_ASSISTANT_LS_KEY) === '1';
        } catch {
            return false;
        }
    });
    const [availableModels, setAvailableModels] = useState<AiModelConfig[]>([]);
    const [selectedModel, setSelectedModel] = useState<AiModelConfig | null>(null);
    const [showModelSelector, setShowModelSelector] = useState(false);
    const [showMoreMenu, setShowMoreMenu] = useState(false);
    const [showInputMenu, setShowInputMenu] = useState(false);
    const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
    const isNewSessionRef = useRef(false);
    const [contextEnabled, setContextEnabled] = useState(false);
    const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
    const [followUps, setFollowUps] = useState<string[]>([]);
    const [loadingSuggestions, setLoadingSuggestions] = useState(false);
    const [pendingAttachments, setPendingAttachments] = useState<ChatAttachmentMeta[]>([]);
    const pendingAttachmentsRef = useRef<ChatAttachmentMeta[]>([]);
    const [uploadBusy, setUploadBusy] = useState(false);
    const [inputHistory, setInputHistory] = useState<string[]>(() => {
        try {
            const saved = localStorage.getItem(INPUT_HISTORY_KEY);
            return saved ? JSON.parse(saved) : [];
        } catch {
            return [];
        }
    });
    const [inputHistoryIndex, setInputHistoryIndex] = useState(-1);
    const [speechListening, setSpeechListening] = useState(false);
    const [toastMessage, setToastMessage] = useState<string | null>(null);
    const [inFlightMessage, setInFlightMessage] = useState<InFlightMessage | null>(null);
    const [sessions, setSessions] = useState<AiChatSession[]>([]);
    const [sessionsLoading, setSessionsLoading] = useState(false);
    const [sessionsError, setSessionsError] = useState<string | null>(null);
    const [isHistoryPanelOpen, setIsHistoryPanelOpen] = useState(false);
    const [historySearchQuery, setHistorySearchQuery] = useState('');
    const [historyLoading, setHistoryLoading] = useState(false);
    const [autocompleteHint, setAutocompleteHint] = useState<string | null>(null);
    const [autocompleteDismissedPrefix, setAutocompleteDismissedPrefix] = useState<string | null>(null);
    const [isComposing, setIsComposing] = useState(false);

    const messagesEndRef = useRef<HTMLDivElement>(null);
    const modelSelectorRef = useRef<HTMLDivElement>(null);
    const moreMenuRef = useRef<HTMLDivElement>(null);
    const inputMenuRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const chatInputRef = useRef<HTMLTextAreaElement>(null);
    const chatFormRef = useRef<HTMLFormElement>(null);
    const recognitionRef = useRef<{ stop: () => void; abort: () => void } | null>(null);
    const inFlightChatAbortRef = useRef<AbortController | null>(null);
    const toastTimerRef = useRef<number | null>(null);
    const cliRelayLogByRequestRef = useRef<Record<string, string>>({});
    const lastWebToolProgressRef = useRef<string>('');
    const pendingSessionRef = useRef<string | null>(null);
    const autocompleteAbortRef = useRef<AbortController | null>(null);

    const showToast = useCallback((message: string, duration = 2000) => {
        setToastMessage(message);
        if (toastTimerRef.current != null) {
            window.clearTimeout(toastTimerRef.current);
        }
        toastTimerRef.current = window.setTimeout(() => {
            setToastMessage(null);
            toastTimerRef.current = null;
        }, duration);
    }, []);

    const scrollToBottom = useCallback(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, []);

    const loadActiveModel = useCallback(async () => {
        try {
            const configs = await api.getAiConfigs();
            const models = Array.isArray(configs)
                ? configs.map((c: any) => ({
                    key: buildAiConfigKey(String(c.provider || ''), String(c.model_name || c.provider || '')),
                    provider: String(c.provider || ''),
                    modelName: String(c.model_name || c.provider || ''),
                    isActive: c.is_active === 1 || c.is_active === true,
                    hasKey: c.hasKey === true || String(c.apiKey || '').trim() !== ''
                }))
                : [];

            const deduped = Array.from(new Map(models.map((m: any) => [m.key, m])).values());
            deduped.sort((a: any, b: any) => {
                if (a.isActive !== b.isActive) return Number(b.isActive) - Number(a.isActive);
                if (a.hasKey !== b.hasKey) return Number(b.hasKey) - Number(a.hasKey);
                return a.provider.localeCompare(b.provider);
            });
            setAvailableModels(deduped);

            if (deduped.length > 0) {
                const savedKey = localStorage.getItem(SELECTED_MODEL_KEY);
                const savedModel = deduped.find((m: any) => m.key === savedKey);
                const defaultModel = deduped.find((m: any) => m.hasKey) || deduped[0];
                setSelectedModel((savedModel && savedModel.hasKey) ? savedModel : defaultModel);
            } else {
                setSelectedModel(null);
            }
        } catch (e) {
            console.error("Failed to load active AI models", e);
        }
    }, []);

    const fetchSuggestions = useCallback(async () => {
        if (cliAssistantMode) return;
        setLoadingSuggestions(true);
        const suggestionStartTime = Date.now();
        try {
            const cacheKey = `${SUGGESTION_CACHE_KEY}_${language}`;
            const cachedStr = localStorage.getItem(cacheKey);
            const now = Date.now();

            if (cachedStr) {
                try {
                    const cached = JSON.parse(cachedStr);
                    if (now - cached.fetchedAt < SUGGESTION_CACHE_TTL_MS && cached.suggestions.length > 0) {
                        const sorted = [...cached.suggestions].sort((a: Suggestion, b: Suggestion) => b.weight - a.weight);
                        setSuggestions(sorted.slice(0, 5));
                        setLoadingSuggestions(false);
                        trackSuggestionRender(currentSessionId, suggestionStartTime, sorted.slice(0, 5).length);
                        return;
                    }
                } catch {
                    // Invalid cache
                }
            }

            const res = await api.getAiChatSuggestions(language, 10) as { suggestions: Suggestion[] };
            if (res?.suggestions && res.suggestions.length > 0) {
                const cacheData = {
                    suggestions: res.suggestions,
                    fetchedAt: now,
                    language,
                };
                localStorage.setItem(cacheKey, JSON.stringify(cacheData));
                const sorted = [...res.suggestions].sort((a, b) => b.weight - a.weight);
                setSuggestions(sorted.slice(0, 5));
                trackSuggestionRender(currentSessionId, suggestionStartTime, sorted.slice(0, 5).length);
            } else {
                trackSuggestionRender(currentSessionId, suggestionStartTime, 0);
            }
        } catch (e) {
            console.error("[AiChatbot] Failed to fetch suggestions", e);
            trackSuggestionRender(currentSessionId, suggestionStartTime, 0);
        } finally {
            setLoadingSuggestions(false);
        }
    }, [cliAssistantMode, language, currentSessionId]);

    const fetchSessions = useCallback(async () => {
        if (cliAssistantMode) return;
        setSessionsLoading(true);
        setSessionsError(null);
        try {
            const rows = await api.getChatSessions();
            setSessions(rows || []);
        } catch (e) {
            console.error('[AiChatbot] Failed to fetch sessions', e);
            setSessionsError(t('ai.history.fetchError') || 'Failed to load history');
        } finally {
            setSessionsLoading(false);
        }
    }, [cliAssistantMode, t]);

    const loadHistory = useCallback(async (sessionId: string) => {
        try {
            setHistoryLoading(true);
            const history = await api.getChatHistory(sessionId);
            if (!history || history.length === 0) {
                console.warn('[AiChatbot] Session empty or missing:', sessionId);
                setMessages([]);
                setCurrentSessionId(null);
                localStorage.removeItem(LAST_SESSION_KEY);
                showToast(t('ai.history.sessionExpired') || 'Previous session expired', 2500);
                return;
            }
            setMessages(
                history.map((m: any) => ({
                    role: m.role,
                    content: m.content || '',
                    contentJson: parseHistoryContentJson(m.content_json),
                }))
            );
        } catch (e) {
            console.error('[AiChatbot] Failed to load history:', e);
            setMessages([]);
            setCurrentSessionId(null);
            localStorage.removeItem(LAST_SESSION_KEY);
            showToast(t('ai.history.loadError') || 'Could not restore session', 2500);
        } finally {
            setHistoryLoading(false);
        }
    }, [t, showToast]);

    const terminateSession = useCallback(async (sessionId: string | null) => {
        const sid = String(sessionId || '').trim();
        if (!sid) return;
        try {
            await api.terminateAiChatSession(sid);
        } catch (e) {
            console.error('Failed to terminate AI chat session', e);
        }
    }, []);

    const clearCliRelayTracking = useCallback((clientRequestId?: string) => {
        if (!clientRequestId) {
            cliRelayLogByRequestRef.current = {};
            return;
        }
        delete cliRelayLogByRequestRef.current[clientRequestId];
    }, []);

    const ensureSessionId = useCallback((): string => {
        if (currentSessionId) return currentSessionId;
        if (pendingSessionRef.current) return pendingSessionRef.current;
        const sessionId = `session-${Date.now()}`;
        pendingSessionRef.current = sessionId;
        isNewSessionRef.current = true;
        setCurrentSessionId(sessionId);
        return sessionId;
    }, [currentSessionId]);

    const handleNewChat = useCallback(() => {
        const prevSessionId = currentSessionId;
        trackNewChat(prevSessionId || undefined);
        try {
            inFlightChatAbortRef.current?.abort();
        } catch {
            /* ignore */
        } finally {
            inFlightChatAbortRef.current = null;
        }
        setLoading(false);
        setCurrentSessionId(null);
        setMessages([]);
        setPendingAttachments([]);
        clearCliRelayTracking();
        pendingSessionRef.current = null;
    }, [currentSessionId, clearCliRelayTracking]);

    const handleCloseChatbot = useCallback(() => {
        trackPanelClose(currentSessionId || undefined, 'button');
        try {
            inFlightChatAbortRef.current?.abort();
        } catch {
            /* ignore */
        } finally {
            inFlightChatAbortRef.current = null;
        }
        setLoading(false);
        clearCliRelayTracking();
        onClose?.();
    }, [currentSessionId, clearCliRelayTracking, onClose]);

    const stopGenerating = useCallback(() => {
        trackStopGenerating(currentSessionId || undefined);
        try {
            inFlightChatAbortRef.current?.abort();
        } catch {
            /* ignore */
        } finally {
            inFlightChatAbortRef.current = null;
        }
        setLoading(false);
        setInFlightMessage(null);
        showToast(t('ai.status.stopped') || 'Stopped', 1500);
    }, [currentSessionId, t, showToast]);

    const handleOpenSession = useCallback((sessionId: string) => {
        if (sessionId === currentSessionId) {
            setIsHistoryPanelOpen(false);
            return;
        }
        trackSessionSwitch(currentSessionId || undefined, sessionId);
        try {
            inFlightChatAbortRef.current?.abort();
        } catch {
            /* ignore */
        } finally {
            inFlightChatAbortRef.current = null;
        }
        setLoading(false);
        setInFlightMessage(null);
        setCurrentSessionId(sessionId);
        setIsHistoryPanelOpen(false);
    }, [currentSessionId]);

    const handleTerminateSessionFromList = useCallback(async (sessionId: string) => {
        const isActive = sessionId === currentSessionId;
        trackSessionDelete(sessionId, isActive);
        try {
            await api.terminateAiChatSession(sessionId);
            await fetchSessions();
            if (isActive) {
                try {
                    inFlightChatAbortRef.current?.abort();
                } catch {
                    /* ignore */
                } finally {
                    inFlightChatAbortRef.current = null;
                }
                setLoading(false);
                setInFlightMessage(null);
                setCurrentSessionId(null);
                setMessages([]);
                setPendingAttachments([]);
                clearCliRelayTracking();
                pendingSessionRef.current = null;
            }
            showToast('Terminated', 1800);
        } catch (e) {
            console.error('[AiChatbot] Failed to terminate session from list', e);
            showToast(t('ai.history.terminateError') || 'Failed to delete');
        }
    }, [currentSessionId, fetchSessions, clearCliRelayTracking, showToast, t]);

    const persistCliAssistantMode = useCallback((next: boolean) => {
        setCliAssistantMode(next);
        if (next) {
            setPendingAttachments([]);
            pendingAttachmentsRef.current = [];
        }
        try {
            window.localStorage.setItem(CLI_ASSISTANT_LS_KEY, next ? '1' : '0');
        } catch {
            /* ignore */
        }
    }, []);

    const submitChatForm = useCallback(() => {
        if (chatFormRef.current) {
            chatFormRef.current.requestSubmit();
        }
    }, []);

    // Initialize telemetry and load model on mount
    useEffect(() => {
        initAiChatTelemetry();
        loadActiveModel();
        const source = prefillRequest?.text ? 'prefill' : 'bubble';
        trackPanelOpen(undefined, source);
    }, []);

    // Restore last session after model is loaded
    useEffect(() => {
        if (selectedModel && !currentSessionId) {
            const lastSessionId = localStorage.getItem(LAST_SESSION_KEY);
            if (lastSessionId) {
                setCurrentSessionId(lastSessionId);
            }
        }
    }, [selectedModel]);

    useEffect(() => {
        pendingAttachmentsRef.current = pendingAttachments;
    }, [pendingAttachments]);

    useEffect(() => {
        if (!prefillRequest?.token) return;
        const text = String(prefillRequest.text || '').trim();
        if (!text) return;
        setInput(text);
    }, [prefillRequest?.token, prefillRequest?.text]);

    useEffect(() => {
        scrollToBottom();
    }, [messages, scrollToBottom]);

    useEffect(() => {
        if (currentSessionId) {
            if (isNewSessionRef.current) {
                isNewSessionRef.current = false;
                localStorage.setItem(LAST_SESSION_KEY, currentSessionId);
                return;
            }
            loadHistory(currentSessionId);
            localStorage.setItem(LAST_SESSION_KEY, currentSessionId);
        } else {
            setMessages([]);
            setPendingAttachments([]);
            pendingSessionRef.current = null;
            localStorage.removeItem(LAST_SESSION_KEY);
        }
    }, [currentSessionId, loadHistory]);

    // Fetch suggestions for new sessions
    useEffect(() => {
        const isNewSession = !currentSessionId || currentSessionId.startsWith('suggestion-') || currentSessionId.startsWith('followup-');
        if (isNewSession && messages.length === 0 && !cliAssistantMode) {
            fetchSuggestions();
        }
    }, [currentSessionId, messages.length, selectedModel, cliAssistantMode, fetchSuggestions]);

    // Cleanup on unmount
    useEffect(() => () => {
        try {
            recognitionRef.current?.stop();
        } catch {
            /* ignore */
        }
        if (toastTimerRef.current != null) {
            window.clearTimeout(toastTimerRef.current);
            toastTimerRef.current = null;
        }
    }, []);

    // Auto-resize textarea
    useEffect(() => {
        const textarea = chatInputRef.current;
        if (!textarea) return;
        textarea.style.height = '0px';
        const next = Math.min(textarea.scrollHeight, 220);
        textarea.style.height = `${next}px`;
    }, [input]);

    // History panel tracking
    useEffect(() => {
        if (isHistoryPanelOpen && !cliAssistantMode) {
            trackHistoryOpen(currentSessionId || undefined);
            void fetchSessions();
        } else if (!isHistoryPanelOpen) {
            trackHistoryClose(currentSessionId || undefined);
        }
    }, [isHistoryPanelOpen, cliAssistantMode, fetchSessions, currentSessionId]);

    // Close dropdowns on outside click
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (modelSelectorRef.current && !modelSelectorRef.current.contains(event.target as Node)) {
                setShowModelSelector(false);
            }
            if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
                setShowMoreMenu(false);
            }
            if (inputMenuRef.current && !inputMenuRef.current.contains(event.target as Node)) {
                setShowInputMenu(false);
            }
        };

        if (showModelSelector || showMoreMenu || showInputMenu) {
            document.addEventListener('mousedown', handleClickOutside);
            return () => document.removeEventListener('mousedown', handleClickOutside);
        }
    }, [showModelSelector, showMoreMenu, showInputMenu]);

    return {
        // State
        messages,
        setMessages,
        input,
        setInput,
        loading,
        setLoading,
        cliAssistantMode,
        availableModels,
        selectedModel,
        setSelectedModel,
        showModelSelector,
        setShowModelSelector,
        showMoreMenu,
        setShowMoreMenu,
        showInputMenu,
        setShowInputMenu,
        currentSessionId,
        setCurrentSessionId,
        contextEnabled,
        setContextEnabled,
        suggestions,
        setSuggestions,
        followUps,
        setFollowUps,
        loadingSuggestions,
        pendingAttachments,
        setPendingAttachments,
        uploadBusy,
        setUploadBusy,
        inputHistory,
        setInputHistory,
        inputHistoryIndex,
        setInputHistoryIndex,
        speechListening,
        setSpeechListening,
        toastMessage,
        inFlightMessage,
        setInFlightMessage,
        sessions,
        sessionsLoading,
        sessionsError,
        isHistoryPanelOpen,
        setIsHistoryPanelOpen,
        historySearchQuery,
        setHistorySearchQuery,
        historyLoading,
        autocompleteHint,
        setAutocompleteHint,
        autocompleteDismissedPrefix,
        setAutocompleteDismissedPrefix,
        isComposing,
        setIsComposing,

        // Refs
        messagesEndRef,
        modelSelectorRef,
        moreMenuRef,
        inputMenuRef,
        fileInputRef,
        chatInputRef,
        chatFormRef,
        recognitionRef,
        inFlightChatAbortRef,
        toastTimerRef,
        cliRelayLogByRequestRef,
        lastWebToolProgressRef,
        pendingAttachmentsRef,
        pendingSessionRef,
        autocompleteAbortRef,
        isNewSessionRef,

        // Functions
        showToast,
        scrollToBottom,
        loadActiveModel,
        fetchSuggestions,
        fetchSessions,
        loadHistory,
        terminateSession,
        clearCliRelayTracking,
        ensureSessionId,
        handleNewChat,
        handleCloseChatbot,
        stopGenerating,
        handleOpenSession,
        handleTerminateSessionFromList,
        persistCliAssistantMode,
        submitChatForm,
    };
}
