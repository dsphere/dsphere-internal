import React, { useEffect } from 'react';
import { Bot, Minimize2 } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { UiButton } from '@/components/uicontrols';
import { useAiChat } from './hooks/useAiChat';
import { AiChatHeader } from './components/AiChatHeader';
import { AiChatHistory } from './components/AiChatHistory';
import { AiChatMessages } from './components/AiChatMessages';
import { AiChatInput } from './components/AiChatInput';
import type { AiChatbotProps, Message, AiChatResponse, ChatAttachmentMeta } from './types';
import { INPUT_HISTORY_KEY, MAX_INPUT_HISTORY } from './constants';
import { buildSafePageContext, extractImageFilesFromClipboard, getLocalizedToolProgressText, stripAnsi } from './utils';
import {
    trackChatRequestStart,
    trackFirstFeedback,
    trackFinalAnswer,
    trackChatError,
    trackAutocompleteEvent,
} from '../../services/aiChatTelemetry';

const AiChatbot: React.FC<AiChatbotProps> = ({ 
    onClose, 
    onCollapsePanel, 
    onExpand, 
    variant = 'floating', 
    onDragStart, 
    prefillRequest = null 
}) => {
    const { t, language } = useLanguage();

    const chat = useAiChat({ language, t, prefillRequest, onClose });

    // Autocomplete hint fetching
    useEffect(() => {
        if (chat.input.length < 2 || chat.cliAssistantMode || chat.isComposing) {
            chat.setAutocompleteHint(null);
            return;
        }
        
        if (chat.autocompleteDismissedPrefix && chat.input.toLowerCase().startsWith(chat.autocompleteDismissedPrefix.toLowerCase())) {
            return;
        }
        
        if (chat.autocompleteDismissedPrefix && !chat.input.toLowerCase().startsWith(chat.autocompleteDismissedPrefix.toLowerCase())) {
            chat.setAutocompleteDismissedPrefix(null);
        }

        const timer = setTimeout(async () => {
            try {
                chat.autocompleteAbortRef.current?.abort();
                const controller = new AbortController();
                chat.autocompleteAbortRef.current = controller;
                
                const result = await api.getAiPromptAutocompleteHints(chat.input, { language, limit: 1 });
                
                if (controller.signal.aborted) return;
                
                if (result.hints && result.hints.length > 0) {
                    const bestHint = result.hints[0];
                    if (bestHint.suggestedText.toLowerCase().startsWith(chat.input.toLowerCase()) && 
                        bestHint.suggestedText.length > chat.input.length) {
                        chat.setAutocompleteHint(bestHint.suggestedText);
                        trackAutocompleteEvent('shown', chat.currentSessionId || undefined, { score: bestHint.score });
                    } else {
                        chat.setAutocompleteHint(null);
                    }
                } else {
                    chat.setAutocompleteHint(null);
                }
            } catch {
                chat.setAutocompleteHint(null);
            }
        }, 200);

        return () => {
            clearTimeout(timer);
            chat.autocompleteAbortRef.current?.abort();
        };
    }, [chat.input, language, chat.cliAssistantMode, chat.isComposing, chat.autocompleteDismissedPrefix]);

    const handlePickFiles = () => chat.fileInputRef.current?.click();

    const addAttachmentFiles = async (fileList: File[]) => {
        if (!fileList.length) return;
        const sessionId = chat.ensureSessionId();
        chat.setUploadBusy(true);
        try {
            const next: ChatAttachmentMeta[] = [...chat.pendingAttachmentsRef.current];
            for (let i = 0; i < fileList.length; i += 1) {
                if (next.length >= 8) break;
                const file = fileList[i];
                const row = await api.uploadAiChatAttachment(sessionId, file);
                next.push({
                    id: row.id,
                    ossObjectKey: row.ossObjectKey,
                    originalFileName: row.originalFileName,
                    mimeType: row.mimeType,
                });
            }
            chat.setPendingAttachments(next);
        } catch (err) {
            console.error(err);
            chat.setMessages((prev) => [
                ...prev,
                { role: 'assistant', content: t('ai.attachments.uploadFailed') },
            ]);
        } finally {
            chat.setUploadBusy(false);
        }
    };

    const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files?.length) return;
        await addAttachmentFiles(Array.from(files));
        e.target.value = '';
    };

    const handleInputPaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
        if (chat.uploadBusy || chat.loading || chat.cliAssistantMode) return;
        const images = extractImageFilesFromClipboard(e.clipboardData);
        if (!images.length) return;
        e.preventDefault();
        const plain = e.clipboardData?.getData('text/plain')?.trim();
        if (plain) {
            chat.setInput((prev: string) => (prev ? `${prev} ${plain}` : plain));
        }
        await addAttachmentFiles(images);
    };

    const removePendingAttachment = (id: number) => {
        chat.setPendingAttachments((prev) => prev.filter((a) => a.id !== id));
    };

    const toggleVoice = () => {
        if (chat.speechListening) {
            try {
                chat.recognitionRef.current?.stop();
            } catch {
                /* ignore */
            }
            chat.setSpeechListening(false);
            return;
        }
        const w = typeof window !== 'undefined' ? (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }) : null;
        const SR = w?.SpeechRecognition || w?.webkitSpeechRecognition || null;
        if (!SR) {
            chat.setMessages((prev) => [...prev, { role: 'assistant', content: t('ai.voice.unsupported') }]);
            return;
        }
        const r = new SR();
        r.lang = language === 'zh' ? 'zh-CN' : 'en-US';
        r.continuous = false;
        r.interimResults = false;
        r.onresult = (ev: { results: { 0: { 0: { transcript?: string } } } }) => {
            const tr = ev.results[0]?.[0]?.transcript?.trim();
            if (tr) chat.setInput((prev: string) => (prev ? `${prev} ${tr}` : tr));
        };
        r.onerror = () => chat.setSpeechListening(false);
        r.onend = () => chat.setSpeechListening(false);
        try {
            r.start();
            chat.recognitionRef.current = r;
            chat.setSpeechListening(true);
        } catch {
            chat.setSpeechListening(false);
        }
    };

    const appendCliRelayEventMessages = (clientRequestId: string, chunks: string[]) => {
        if (!Array.isArray(chunks) || chunks.length === 0) return;
        chat.setMessages((prev) => {
            const next = [...prev];
            for (let i = 0; i < chunks.length; i += 1) {
                const text = String(chunks[i] || '').trim();
                if (!text) continue;
                const last = next[next.length - 1];
                if (
                    last &&
                    last.role === 'assistant' &&
                    last.cliRelayClientRequestId === clientRequestId &&
                    last.cliRelayMessageKind === 'event' &&
                    last.content === text
                ) {
                    continue;
                }
                next.push({
                    role: 'assistant',
                    content: text,
                    cliRelayClientRequestId: clientRequestId,
                    cliRelayMessageKind: 'event',
                    timestamp: Date.now(),
                });
            }
            return next;
        });
    };

    const pollCliRelay = async (
        clientRequestId: string,
        patchRelayAssistant: (next: Message) => void
    ) => {
        const pollMs = 500;
        const maxPolls = 600;
        let settled = false;
        for (let i = 0; i < maxPolls; i += 1) {
            await new Promise((r) => setTimeout(r, pollMs));
            let st: Awaited<ReturnType<typeof api.getWebCliRelayStatus>> | null = null;
            try {
                st = await api.getWebCliRelayStatus(clientRequestId);
            } catch {
                continue;
            }
            const job = st?.job;
            if (!job) continue;
            if (job.status === 'queued' || job.status === 'running') {
                const logRaw = String(job.runningLog ?? '').trim();
                const log = stripAnsi(logRaw);
                const previous = chat.cliRelayLogByRequestRef.current[clientRequestId] || '';
                if (log && log !== previous) {
                    const delta = log.startsWith(previous) ? log.slice(previous.length) : log;
                    chat.cliRelayLogByRequestRef.current[clientRequestId] = log;
                    const lines = delta
                        .split('\n')
                        .map((line) => line.trim())
                        .filter(Boolean);
                    appendCliRelayEventMessages(clientRequestId, lines);
                }
                continue;
            }
            if (job.status === 'completed') {
                let body = String(job.resultStdout ?? '').trim() || t('ai.cliAssistant.emptyLocalOutput');
                if (job.exitCode != null && Number(job.exitCode) !== 0) {
                    body += `\n\n${t('ai.cliAssistant.exitCode')}: ${job.exitCode}`;
                }
                const errOut = String(job.resultStderr ?? '').trim();
                if (errOut) body += `\n\nstderr:\n${errOut}`;
                patchRelayAssistant({
                    role: 'assistant',
                    content: body.trim(),
                    cliRelayMessageKind: 'final',
                    timestamp: Date.now(),
                });
                chat.clearCliRelayTracking(clientRequestId);
                settled = true;
                break;
            }
            if (job.status === 'failed') {
                patchRelayAssistant({
                    role: 'assistant',
                    content: String(job.errorMessage ?? '').trim() || t('ai.error.request'),
                    cliRelayMessageKind: 'final',
                    timestamp: Date.now(),
                });
                chat.clearCliRelayTracking(clientRequestId);
                settled = true;
                break;
            }
        }
        if (!settled) {
            patchRelayAssistant({
                role: 'assistant',
                content: t('ai.cliAssistant.runnerTimeout'),
                cliRelayMessageKind: 'final',
            });
            chat.clearCliRelayTracking(clientRequestId);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const text = chat.input.trim();
        if ((!text && chat.pendingAttachments.length === 0) || (!chat.selectedModel && !chat.cliAssistantMode)) return;
        let attachmentsForSend = chat.pendingAttachments;
        if (chat.cliAssistantMode && chat.pendingAttachments.length > 0) {
            if (!text) {
                chat.setMessages((prev) => [
                    ...prev,
                    { role: 'assistant', content: t('ai.cliAssistant.noAttachments') },
                ]);
                return;
            }
            attachmentsForSend = [];
            chat.setPendingAttachments([]);
            chat.pendingAttachmentsRef.current = [];
        }

        const sessionId = chat.ensureSessionId();
        const attachmentIds = attachmentsForSend.map((a) => a.id);
        const pendingSnapshot = [...attachmentsForSend];

        const userMessage: Message = {
            role: 'user',
            content: text || t('ai.attachments.messageWithFiles'),
            contentJson:
                !chat.cliAssistantMode && attachmentsForSend.length > 0
                    ? { userText: text, attachments: [...attachmentsForSend] }
                    : undefined,
            timestamp: Date.now(),
        };
        chat.setMessages((prev) => [...prev, userMessage]);
        chat.setInput('');
        chat.setInputHistoryIndex(-1);
        if (text) {
            chat.setInputHistory((prev: string[]) => {
                const filtered = prev.filter((t) => t !== text);
                const next = [text, ...filtered].slice(0, MAX_INPUT_HISTORY);
                try {
                    localStorage.setItem(INPUT_HISTORY_KEY, JSON.stringify(next));
                } catch {}
                return next;
            });
        }
        chat.setPendingAttachments([]);
        chat.setSuggestions([]);
        chat.setFollowUps([]);
        chat.setLoading(true);
        const requestAbortController = new AbortController();
        chat.inFlightChatAbortRef.current = requestAbortController;

        try {
            let pageContext = '';
            if (chat.contextEnabled) {
                pageContext = buildSafePageContext();
            }

            if (chat.cliAssistantMode) {
                const clientRequestId =
                    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                        ? crypto.randomUUID()
                        : `cli-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
                await api.enqueueWebCliRelay({
                    message: text,
                    clientRequestId,
                    ...(chat.contextEnabled && pageContext ? { pageContext } : {}),
                });
                chat.setMessages((prev) => [
                    ...prev,
                    {
                        role: 'assistant',
                        content: t('ai.cliAssistant.streamWaiting'),
                        cliRelayClientRequestId: clientRequestId,
                        cliRelayMessageKind: 'placeholder',
                    },
                ]);
                const patchRelayAssistant = (next: Message) => {
                    chat.setMessages((prev) => {
                        const targetIndex = prev.findIndex(
                            (m) =>
                                m.cliRelayClientRequestId === clientRequestId &&
                                m.cliRelayMessageKind === 'placeholder'
                        );
                        if (targetIndex === -1) {
                            return [
                                ...prev,
                                {
                                    ...next,
                                    cliRelayClientRequestId: clientRequestId,
                                    cliRelayMessageKind: next.cliRelayMessageKind || 'final',
                                },
                            ];
                        }
                        const patched = [...prev];
                        patched[targetIndex] = {
                            ...next,
                            cliRelayClientRequestId: clientRequestId,
                            cliRelayMessageKind: next.cliRelayMessageKind || 'final',
                        };
                        return patched;
                    });
                };
                await pollCliRelay(clientRequestId, patchRelayAssistant);
            } else {
                const history = [...chat.messages, userMessage].map((m) => ({
                    role: m.role,
                    content: m.content,
                }));

                const recentHistory = history.slice(-15);

                const requestStartMs = Date.now();
                const telemetryStartTime = trackChatRequestStart(sessionId, chat.selectedModel!.provider);
                let firstFeedbackTracked = false;
                chat.lastWebToolProgressRef.current = '';
                
                chat.setInFlightMessage({ toolProgress: [], isStreaming: true });
                
                const res = await api.sendAiChatStream(
                    chat.selectedModel!.provider,
                    recentHistory,
                    sessionId,
                    pageContext,
                    chat.selectedModel!.modelName,
                    attachmentIds,
                    {
                        onToolProgress: (evt) => {
                            const textChunk = getLocalizedToolProgressText(evt, language);
                            if (!textChunk) return;
                            const dedupeKey = `${String(evt?.phase || '')}:${String(evt?.toolName || '')}:${textChunk}`;
                            if (chat.lastWebToolProgressRef.current === dedupeKey) return;
                            chat.lastWebToolProgressRef.current = dedupeKey;
                            if (!firstFeedbackTracked) {
                                trackFirstFeedback(sessionId, telemetryStartTime);
                                firstFeedbackTracked = true;
                            }
                            chat.setInFlightMessage((prev) => ({
                                toolProgress: [...(prev?.toolProgress || []), textChunk],
                                isStreaming: true,
                            }));
                        },
                    },
                    { signal: requestAbortController.signal }
                ) as AiChatResponse;
                const durationMs = Date.now() - requestStartMs;
                trackFinalAnswer(sessionId, telemetryStartTime, chat.selectedModel!.provider);
                
                chat.setInFlightMessage(null);

                const assistantContent = String(res.content || '').trim() || t('ai.error.noResponse');

                const assistantMessage: Message = {
                    role: 'assistant',
                    content: assistantContent,
                    durationMs,
                    modelName: res.modelName || chat.selectedModel!.modelName,
                    timestamp: Date.now(),
                };

                chat.setMessages((prev) => [...prev, assistantMessage]);

                if (!chat.cliAssistantMode && chat.selectedModel) {
                    const currentModel = chat.selectedModel;
                    const historySnapshot = [...chat.messages, userMessage, assistantMessage];
                    setTimeout(async () => {
                        try {
                            const historyForFollowUp = historySnapshot.map((m) => ({
                                role: m.role,
                                content: m.content,
                            }));
                            const followUpPrompt = `Based on the conversation above, suggest 3 short follow-up questions (within 15 words each) that the user might want to ask next. Return only the questions, one per line.`;
                            const followUpRes = await api.sendAiChat(
                                currentModel.provider,
                                [...historyForFollowUp, { role: 'user', content: followUpPrompt }],
                                '',
                                '',
                                currentModel.modelName,
                                [],
                                {}
                            ) as AiChatResponse;
                            if (followUpRes.content) {
                                const cleaned = followUpRes.content
                                    .replace(/<think>[\s\S]*?<\/think>/gi, '')
                                    .replace(/<think>[\s\S]*$/gi, '')
                                    .trim();
                                const lines = cleaned.split('\n').filter((l: string) => l.trim()).slice(0, 3);
                                chat.setFollowUps(lines);
                            }
                        } catch (e) {
                            console.error("[AiChatbot] Failed to fetch follow-ups (deferred)", e);
                        }
                    }, 500);
                }
            }
        } catch (error) {
            chat.setInFlightMessage(null);
            const isAbortError =
                (error as { name?: string })?.name === 'AbortError' ||
                String((error as { message?: string })?.message || '').toLowerCase().includes('aborted');
            if (isAbortError) {
                return;
            }
            console.error(error);
            trackChatError(sessionId, error, false);
            chat.setPendingAttachments(pendingSnapshot);
            chat.setInput(text);
            const errMsg =
                typeof (error as Error)?.message === 'string' && String((error as Error).message).trim()
                    ? String((error as Error).message).trim()
                    : t('ai.error.request');
            chat.setMessages((prev) => [
                ...prev.slice(0, -1),
                { role: 'assistant', content: errMsg },
            ]);
        } finally {
            chat.inFlightChatAbortRef.current = null;
            chat.setLoading(false);
        }
    };

    if (!chat.selectedModel && !chat.cliAssistantMode) {
        const emptyClass =
            variant === 'docked'
                ? 'relative flex flex-col items-center justify-center h-full min-h-0 text-center p-8 bg-gray-50 border-2 border-dashed border-gray-200'
                : 'flex flex-col items-center justify-center h-full text-center p-8 bg-gray-50 rounded-xl border-2 border-dashed border-gray-200';
        return (
            <div className={emptyClass}>
                {variant === 'docked' && onCollapsePanel && (
                    <UiButton
                        type="button"
                        onClick={onCollapsePanel}
                        className="absolute top-3 right-3 p-2 rounded-lg text-gray-500 hover:bg-gray-200 hover:text-gray-800 transition-colors"
                        title={t('ai.chat.collapseToCompact')}
                        aria-label={t('ai.chat.collapseToCompact')}
                    >
                        <Minimize2 size={18} aria-hidden />
                    </UiButton>
                )}
                <Bot size={48} className="text-gray-300 mb-4" />
                <h3 className="text-lg font-bold text-gray-700 mb-2">{t('ai.notConfigured.title')}</h3>
                <p className="text-gray-500 mb-4">{t('ai.notConfigured.message')}</p>
            </div>
        );
    }

    const shellClass = chat.cliAssistantMode
        ? variant === 'docked'
            ? 'relative flex h-full min-h-0 bg-zinc-950 overflow-hidden text-zinc-100'
            : 'relative flex h-full min-h-0 bg-zinc-950 rounded-xl shadow-lg border border-zinc-800 overflow-hidden text-zinc-100'
        : variant === 'docked'
            ? 'relative flex h-full min-h-0 bg-white overflow-hidden'
            : 'relative flex h-full min-h-0 bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden';

    return (
        <div className={shellClass}>
            {chat.toastMessage && (
                <div className="pointer-events-none absolute top-3 right-3 z-[70] rounded-md bg-black/75 px-2.5 py-1.5 text-xs text-white shadow-sm">
                    {chat.toastMessage}
                </div>
            )}
            <div className="flex-1 flex flex-col min-w-0 min-h-0">
                <AiChatHeader
                    cliAssistantMode={chat.cliAssistantMode}
                    selectedModel={chat.selectedModel}
                    availableModels={chat.availableModels}
                    showModelSelector={chat.showModelSelector}
                    setShowModelSelector={chat.setShowModelSelector}
                    showMoreMenu={chat.showMoreMenu}
                    setShowMoreMenu={chat.setShowMoreMenu}
                    isHistoryPanelOpen={chat.isHistoryPanelOpen}
                    setIsHistoryPanelOpen={chat.setIsHistoryPanelOpen}
                    modelSelectorRef={chat.modelSelectorRef}
                    moreMenuRef={chat.moreMenuRef}
                    setSelectedModel={chat.setSelectedModel}
                    handleNewChat={chat.handleNewChat}
                    handleCloseChatbot={chat.handleCloseChatbot}
                    persistCliAssistantMode={chat.persistCliAssistantMode}
                    onCollapsePanel={onCollapsePanel}
                    onExpand={onExpand}
                    onDragStart={onDragStart}
                    t={t}
                />

                {chat.isHistoryPanelOpen && !chat.cliAssistantMode && (
                    <AiChatHistory
                        sessions={chat.sessions}
                        sessionsLoading={chat.sessionsLoading}
                        sessionsError={chat.sessionsError}
                        currentSessionId={chat.currentSessionId}
                        historySearchQuery={chat.historySearchQuery}
                        setHistorySearchQuery={chat.setHistorySearchQuery}
                        setIsHistoryPanelOpen={chat.setIsHistoryPanelOpen}
                        handleOpenSession={chat.handleOpenSession}
                        handleTerminateSessionFromList={chat.handleTerminateSessionFromList}
                        fetchSessions={chat.fetchSessions}
                        language={language}
                        t={t}
                    />
                )}

                <AiChatMessages
                    messages={chat.messages}
                    cliAssistantMode={chat.cliAssistantMode}
                    loading={chat.loading}
                    historyLoading={chat.historyLoading}
                    inFlightMessage={chat.inFlightMessage}
                    suggestions={chat.suggestions}
                    loadingSuggestions={chat.loadingSuggestions}
                    followUps={chat.followUps}
                    currentSessionId={chat.currentSessionId}
                    messagesEndRef={chat.messagesEndRef}
                    setInput={chat.setInput}
                    setSuggestions={chat.setSuggestions}
                    setFollowUps={chat.setFollowUps}
                    submitChatForm={chat.submitChatForm}
                    showToast={chat.showToast}
                    t={t}
                />

                <AiChatInput
                    input={chat.input}
                    setInput={chat.setInput}
                    cliAssistantMode={chat.cliAssistantMode}
                    loading={chat.loading}
                    uploadBusy={chat.uploadBusy}
                    pendingAttachments={chat.pendingAttachments}
                    contextEnabled={chat.contextEnabled}
                    setContextEnabled={chat.setContextEnabled}
                    speechListening={chat.speechListening}
                    showInputMenu={chat.showInputMenu}
                    setShowInputMenu={chat.setShowInputMenu}
                    inputHistory={chat.inputHistory}
                    setInputHistory={chat.setInputHistory}
                    inputHistoryIndex={chat.inputHistoryIndex}
                    setInputHistoryIndex={chat.setInputHistoryIndex}
                    autocompleteHint={chat.autocompleteHint}
                    setAutocompleteHint={chat.setAutocompleteHint}
                    autocompleteDismissedPrefix={chat.autocompleteDismissedPrefix}
                    setAutocompleteDismissedPrefix={chat.setAutocompleteDismissedPrefix}
                    isComposing={chat.isComposing}
                    setIsComposing={chat.setIsComposing}
                    currentSessionId={chat.currentSessionId}
                    fileInputRef={chat.fileInputRef}
                    chatInputRef={chat.chatInputRef}
                    chatFormRef={chat.chatFormRef}
                    inputMenuRef={chat.inputMenuRef}
                    handleSubmit={handleSubmit}
                    handlePickFiles={handlePickFiles}
                    handleFileInputChange={handleFileInputChange}
                    handleInputPaste={handleInputPaste}
                    removePendingAttachment={removePendingAttachment}
                    toggleVoice={toggleVoice}
                    stopGenerating={chat.stopGenerating}
                    t={t}
                />
            </div>
        </div>
    );
};

export default AiChatbot;
