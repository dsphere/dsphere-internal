import { state } from '../../core/state.js';
import { ui } from '../../core/dom.js';
import { send } from '../../core/bridge.js';
import { esc, scrollToBottom } from '../../core/helpers.js';
import { CLI_MODES, showChat, setSendMode, syncQuickActions, syncStopButton } from '../../core/navigation.js';
import { t } from '../../core/i18n.js';

const CLI_AVATAR_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>';
const AI_AVATAR_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l2.09 6.26L20.18 9l-5 4.08L16.82 20 12 16.27 7.18 20l1.64-6.92L3.82 9l6.09-.74z"/></svg>';
const INTERNAL_AVATAR_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2m16 0h2m-7-1v2m-6-2v2"/></svg>';

const isCli = () => CLI_MODES.has(state.sendMode);
const isInternal = () => state.sendMode === 'internal';

const resolveSource = () => {
    if (isCli()) return 'cli';
    if (isInternal()) return 'internal';
    return 'assistant';
};

const addBubble = (role, html, extraClass = '') => {
    const row = document.createElement('div');
    const source = resolveSource();
    row.className = `chat-row ${role}`;

    if (role === 'user') {
        const userAvatarHtml = state.userAvatarUrl
            ? `<img class="chat-avatar-img" src="${esc(state.userAvatarUrl)}" alt="" />`
            : esc(state.userInitials);
        row.innerHTML =
            `<div class="chat-content"><div class="chat-bubble user ${extraClass}">${html}</div></div>` +
            `<div class="chat-avatar user-avatar${state.userAvatarUrl ? ' has-image' : ''}">${userAvatarHtml}</div>`;
    } else {
        const avatarMap = { cli: 'cli-avatar', internal: 'internal-avatar', assistant: 'ai-avatar' };
        const svgMap = { cli: CLI_AVATAR_SVG, internal: INTERNAL_AVATAR_SVG, assistant: AI_AVATAR_SVG };
        const labelMap = { cli: 'CLI', internal: 'DSphere AI', assistant: 'AI' };
        row.innerHTML =
            `<div class="chat-avatar ${avatarMap[source]}" title="${labelMap[source]}">${svgMap[source]}</div>` +
            `<div class="chat-content"><div class="chat-bubble bot ${source} ${extraClass}">${html}</div></div>`;
    }

    ui.chatMessages.appendChild(row);
    scrollToBottom();
    return row;
};

const removeTypingIndicator = () => {
    const el = ui.chatMessages.querySelector('.typing-row');
    if (el) el.remove();
};

const addTypingIndicator = () => {
    removeTypingIndicator();
    const row = document.createElement('div');
    row.className = 'chat-row bot typing-row';
    const source = resolveSource();
    const avatarMap = { cli: 'cli-avatar', internal: 'internal-avatar', assistant: 'ai-avatar' };
    const svgMap = { cli: CLI_AVATAR_SVG, internal: INTERNAL_AVATAR_SVG, assistant: AI_AVATAR_SVG };
    row.innerHTML =
        `<div class="chat-avatar ${avatarMap[source]}">${svgMap[source]}</div>` +
        `<div class="chat-content"><div class="typing-indicator"><span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span></div></div>`;
    ui.chatMessages.appendChild(row);
    scrollToBottom();
};

/* Log-to-step conversion */
const ANSI_ALL_RE = /\x1b\[[0-9;]*[A-Za-z]/g;
const TIMESTAMP_RE = /^\[?\d{1,2}:\d{2}:\d{2}\]?\s*/;
const SPINNER_TRAIL_RE = /\s+[\\|/\-]$/;
const BULLET_PREFIX_RE = /^[•✓✗×▸▹►▶→‣⁃◆◇○●★☆]\s*/;
const emittedStepKeys = new Set();

const classifyLine = (line) => {
    if (/^\[STEP\]\s*/i.test(line))  return { type: 'step',  text: line.replace(/^\[STEP\]\s*/i, '') };
    if (/^\[PLAN\]\s*/i.test(line))  return { type: 'plan',  text: line.replace(/^\[PLAN\]\s*/i, '') };
    if (/^\[DONE\]\s*/i.test(line))  return { type: 'done',  text: line.replace(/^\[DONE\]\s*/i, '') || 'Task completed.' };
    if (/^\[ERROR\]\s*/i.test(line)) return { type: 'error', text: line.replace(/^\[ERROR\]\s*/i, '') };
    if (/^(navigat|click|scroll|type|open|extract|download|wait|submit|select|fill)/i.test(line)) return { type: 'step', text: line };
    if (line.length > 3) return { type: 'info', text: line };
    return null;
};

const cleanLogText = (raw) => {
    let s = raw.replace(ANSI_ALL_RE, '');
    const segments = s.split('\n');
    const out = [];
    for (const seg of segments) {
        const parts = seg.split('\r');
        out.push(parts[parts.length - 1]);
    }
    return out.join('\n');
};

const parseLogToSteps = (rawLog, previousLog) => {
    if (!rawLog) return [];
    const prev = String(previousLog || '');
    const current = String(rawLog || '');
    const newPart = prev && current.startsWith(prev)
        ? current.slice(prev.length)
        : current;
    if (!newPart.trim()) return [];

    const cleaned = cleanLogText(newPart);
    const lines = cleaned
        .split('\n')
        .map(l => l.replace(TIMESTAMP_RE, '').replace(BULLET_PREFIX_RE, '').replace(SPINNER_TRAIL_RE, '').trim())
        .filter(Boolean);

    const steps = [];
    for (const line of lines) {
        const step = classifyLine(line);
        if (!step) continue;
        const key = `${step.type}::${step.text}`;
        if (emittedStepKeys.has(key)) continue;
        emittedStepKeys.add(key);
        steps.push(step);
    }
    return steps;
};

const friendlyStatus = (status) => {
    switch (status) {
        case 'queued': return 'Waiting for CLI runner to pick up the task...';
        case 'running': return null;
        case 'completed': return 'Task completed successfully.';
        case 'cancelled': return 'Task was cancelled.';
        case 'failed': return 'Task failed.';
        default: return status ? `Status: ${status}` : null;
    }
};

/* CLI status indicator */
export const setCliStatus = (status, force) => {
    if (status === state.cliStatusValue && !force) return;
    state.cliStatusValue = status;
    ui.cliStatus.className = `cli-status ${status}`;
    const label = t(`cli.${status}`) || t('cli.offline');
    ui.cliStatusLabel.textContent = label;
    ui.cliStatus.title = `CLI ${label}`;
};

export const refreshCliStatus = async () => {
    if (!state.isSignedIn) { setCliStatus('offline', true); syncQuickActions(); syncStopButton(); return; }
    if (state.activePollId || state.bridgeTaskActive) { setCliStatus('running', true); syncStopButton(); return; }
    try {
        const result = await send('cli.runnerStatus');
        state.cliRunnerOnline = Boolean(result?.online);
    } catch { state.cliRunnerOnline = false; }
    setCliStatus(state.cliRunnerOnline ? 'online' : 'offline', true);
    syncQuickActions();
    syncStopButton();
};

/* Exported for use in permissions menu */
export { addBubble };

/* Chat relay polling */
const POLL_INTERVAL_MS = 2000;
const TERMINAL_STATES = new Set(['completed', 'failed', 'cancelled']);
const WEB_CLI_RELAY_ACTIVE_REQUEST_KEY = 'dsphere.extension.webCliRelay.activeClientRequestId';

export const startPolling = (clientRequestId) => {
    stopPolling();
    state.activePollId = clientRequestId;
    try {
        chrome.storage.local.set({ [WEB_CLI_RELAY_ACTIVE_REQUEST_KEY]: String(clientRequestId || '').trim() });
    } catch {
        // Best-effort cross-tab resume hint.
    }
    state.lastKnownLog = '';
    emittedStepKeys.clear();
    refreshCliStatus();
    addTypingIndicator();

    const poll = async () => {
        if (state.activePollId !== clientRequestId) return;
        try {
            const job = await send('chat.poll', { clientRequestId });
            if (!job || state.activePollId !== clientRequestId) return;
            const runningLog = String(job.runningLog || '');

            const statusMsg = friendlyStatus(job.status);
            if (job.status === 'queued' && statusMsg) {
                removeTypingIndicator();
                const existing = ui.chatMessages.querySelector(`[data-poll-status="${clientRequestId}"]`);
                if (!existing) {
                    const el = addBubble('bot', `<span class="step-text">${esc(statusMsg)}</span>`);
                    el.dataset.pollStatus = clientRequestId;
                }
                addTypingIndicator();
            }

            if (runningLog) {
                const steps = parseLogToSteps(runningLog, state.lastKnownLog);
                if (steps.length > 0) {
                    removeTypingIndicator();
                    const queuedMsg = ui.chatMessages.querySelector(`[data-poll-status="${clientRequestId}"]`);
                    if (queuedMsg) queuedMsg.remove();
                    for (const s of steps) {
                        const label = s.type === 'step' ? 'Step'
                            : s.type === 'plan' ? 'Planning'
                            : s.type === 'done' ? 'Done'
                            : s.type === 'error' ? 'Error'
                            : '';
                        const cls = s.type === 'error' ? 'error' : '';
                        const labelHtml = label ? `<span class="step-label">${esc(label)}</span>` : '';
                        addBubble('bot', `${labelHtml}<span class="step-text">${esc(s.text)}</span>`, cls);
                    }
                    addTypingIndicator();
                }
                state.lastKnownLog = runningLog;
            }

            if (TERMINAL_STATES.has(job.status)) {
                removeTypingIndicator();
                if (job.status === 'completed') {
                    const stdout = job.resultStdout || '';
                    let html = '<span class="step-label">Completed</span>';
                    html += `<span class="step-text">${esc(statusMsg || 'Task completed successfully.')}</span>`;
                    if (stdout.trim()) {
                        html += `<details class="log-details"><summary>Output</summary><pre>${esc(stdout)}</pre></details>`;
                    }
                    addBubble('bot', html);
                } else if (job.status === 'cancelled') {
                    addBubble('bot',
                        `<span class="step-label">Cancelled</span><span class="step-text">${esc(statusMsg || 'Task was cancelled.')}</span>`
                    );
                } else {
                    const errMsg = job.errorMessage || job.resultStderr || 'An error occurred.';
                    addBubble('bot',
                        `<span class="step-label">Error</span><span class="step-text">${esc(errMsg)}</span>`,
                        'error'
                    );
                }
                state.activePollId = null;
                refreshCliStatus();
                return;
            }
        } catch (e) {
            console.warn('[sidepanel] poll error:', e?.message);
        }
        if (state.activePollId === clientRequestId) {
            state.pollTimer = setTimeout(poll, POLL_INTERVAL_MS);
        }
    };

    state.pollTimer = setTimeout(poll, POLL_INTERVAL_MS);
};

export const stopPolling = () => {
    if (state.pollTimer) { clearTimeout(state.pollTimer); state.pollTimer = null; }
    state.activePollId = null;
    removeTypingIndicator();
    refreshCliStatus();
};

/* Input auto-resize */
const autoResizeInput = () => {
    ui.messageInput.style.height = 'auto';
    ui.messageInput.style.height = Math.max(60, Math.min(ui.messageInput.scrollHeight, 150)) + 'px';
    ui.sendBtn.disabled = !ui.messageInput.value.trim() || !state.isSignedIn;
};

/* Send message */
const handleSend = async () => {
    const text = ui.messageInput.value.trim();
    if (!text || !state.isSignedIn) return;

    showChat();
    addBubble('user', esc(text));
    state.chatHistory.push({ role: 'user', text });
    ui.messageInput.value = '';
    autoResizeInput();
    ui.sendBtn.disabled = true;

    if (state.sendMode === 'record') {
        try {
            const bridgeStatus = await send('bridge.status').catch(() => ({}));
            if (Boolean(bridgeStatus?.workflowRecording?.active)) {
                addBubble('bot', '<span class="step-label">Record</span><span class="step-text">Recording is already active. Click Record again to stop it.</span>');
                return;
            }
            const granted = await chrome.permissions.request({
                permissions: ['webNavigation'],
                origins: ['<all_urls>']
            });
            if (!granted) {
                addBubble('bot', '<span class="step-label">Record</span><span class="step-text">Navigation permission is required to start recording.</span>', 'error');
                return;
            }
            const config = await send('config.get');
            await send('workflowRecorder.start', {
                taskDescription: text,
                workspaceId: config?.workspaceId || undefined
            });
            state.workflowRecordingActive = true;
            addBubble('bot', `<span class="step-label">Record</span><span class="step-text">Recording started for: ${esc(text)}</span>`);
            setSendMode(state.agentModeActive ? 'agent' : (state.internalModeActive ? 'internal' : 'assistant'));
            await refreshCliStatus();
        } catch (e) {
            addBubble('bot', `<span class="step-label">Error</span><span class="step-text">${esc(e?.message || 'Failed to start recording.')}</span>`, 'error');
        }
    } else if (CLI_MODES.has(state.sendMode)) {
        try {
            const result = await send('chat.submit', { message: text });
            if (result?.clientRequestId) {
                startPolling(result.clientRequestId);
            } else {
                addBubble('bot', `<span class="step-text">${esc(t('chat.noTrackingId'))}</span>`);
            }
        } catch (e) {
            addBubble('bot', `<span class="step-label">${esc(t('chat.error'))}</span><span class="step-text">${esc(e?.message || t('chat.sendFail'))}</span>`, 'error');
        }
    } else if (state.sendMode === 'internal') {
        const messagesForApi = state.chatHistory
            .filter(h => h.role === 'user' || h.role === 'assistant')
            .slice(-10)
            .map(h => ({ role: h.role, content: h.text }));
        messagesForApi.push({ role: 'user', content: text });
        try {
            addTypingIndicator();
            const result = await send('chat.internal', { messages: messagesForApi });
            removeTypingIndicator();
            const reply = result?.content || '';
            if (reply) {
                addBubble('bot', `<span class="step-text">${esc(reply)}</span>`);
                state.chatHistory.push({ role: 'assistant', text: reply });
            } else {
                addBubble('bot', `<span class="step-text">${esc(t('chat.noResponse'))}</span>`);
            }
        } catch (e) {
            removeTypingIndicator();
            addBubble('bot', `<span class="step-label">${esc(t('chat.error'))}</span><span class="step-text">${esc(e?.message || t('chat.responseFail'))}</span>`, 'error');
        }
    } else {
        const historyForApi = state.chatHistory
            .filter(h => h.role === 'user' || h.role === 'assistant')
            .slice(-10);
        try {
            addTypingIndicator();
            const result = await send('chat.assistant', { message: text, history: historyForApi });
            removeTypingIndicator();
            const reply = result?.reply || '';
            if (reply) {
                addBubble('bot', `<span class="step-text">${esc(reply)}</span>`);
                state.chatHistory.push({ role: 'assistant', text: reply });
            } else {
                addBubble('bot', `<span class="step-text">${esc(t('chat.noResponse'))}</span>`);
            }
        } catch (e) {
            removeTypingIndicator();
            addBubble('bot', `<span class="step-label">${esc(t('chat.error'))}</span><span class="step-text">${esc(e?.message || t('chat.responseFail'))}</span>`, 'error');
        }
    }
};

export const initChat = () => {
    ui.chipAutomate.addEventListener('click', () => {
        setSendMode(state.sendMode === 'automate' ? 'agent' : 'automate');
    });

    ui.messageInput.addEventListener('input', autoResizeInput);
    ui.messageInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    });
    ui.sendBtn.addEventListener('click', handleSend);
};
