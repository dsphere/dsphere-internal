import { state } from './core/state.js';
import { ui } from './core/dom.js';
import { send } from './core/bridge.js';
import { showChat, closeMenu, openMenu, syncStopButton } from './core/navigation.js';
import { setCliStatus, refreshCliStatus, addBubble, stopPolling, startPolling } from './pages/chat/chat.js';
import { initChat } from './pages/chat/chat.js';
import { initSignin } from './pages/signin/signin.js';
import { initSettings, toggleSettingsPanel } from './pages/settings/settings.js';
import { initCliGuide } from './pages/cli-guide/cli-guide.js';
import { initAiConfig } from './pages/ai-config/ai-config.js';
import { initRecording, updateRecordingState } from './pages/recording/recording.js';
import { buildRecordingStopStatusHtml } from './pages/recording/recordingStopSummary.js';
import { initCrawl, updateCrawlState } from './pages/crawl/crawl.js';
import { initAgent, activateAgentMode } from './pages/agent/agent.js';
import { esc } from './core/helpers.js';
import { t, getLang, setLang, loadLang, SUPPORTED_LANGS } from './core/i18n.js';

const WEB_CLI_RELAY_ACTIVE_REQUEST_KEY = 'dsphere.extension.webCliRelay.activeClientRequestId';

/* ── Permissions ── */
const refreshPermissionState = async () => {
    try {
        const status = await send('permissions.status');
        state.permissionsGranted = Boolean(status?.granted);
    } catch {
        state.permissionsGranted = false;
    }
    if (state.permissionsGranted) {
        ui.permissionBanner.setAttribute('hidden', '');
        ui.menuPermsBadge.setAttribute('hidden', '');
    } else {
        if (!state.permsBannerDismissed) ui.permissionBanner.removeAttribute('hidden');
        ui.menuPermsBadge.removeAttribute('hidden');
    }
};

const grantPermissions = async () => {
    try {
        const status = await send('permissions.ensure');
        state.permissionsGranted = Boolean(status?.granted);
        if (state.permissionsGranted) {
            ui.permissionBanner.setAttribute('hidden', '');
            ui.menuPermsBadge.setAttribute('hidden', '');
        }
    } catch (e) {
        console.warn('[sidepanel] grant permissions error:', e);
    }
};

/* ── Session / profile ── */
const refreshSession = async () => {
    try {
        const session = await send('auth.getSession');
        const user = session?.user;
        state.isSignedIn = Boolean(user);

        if (user) {
            state.userInitials = (user.name || user.email || '?')
                .split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase();
            const rawAvatar = user.avatarUrl || '';
            if (rawAvatar && rawAvatar !== state._lastRawAvatar) {
                state._lastRawAvatar = rawAvatar;
                send('avatar.resolve', { url: rawAvatar }).then(res => {
                    const dataUrl = res?.dataUrl || '';
                    state.userAvatarUrl = dataUrl;
                    if (dataUrl) {
                        ui.profileAvatar.textContent = '';
                        ui.profileAvatar.style.backgroundImage = `url(${dataUrl})`;
                        ui.profileAvatar.classList.add('has-image');
                    } else {
                        ui.profileAvatar.textContent = state.userInitials;
                        ui.profileAvatar.style.backgroundImage = '';
                        ui.profileAvatar.classList.remove('has-image');
                    }
                }).catch(() => { /* avatar fetch failed, keep initials */ });
            } else if (!rawAvatar) {
                state._lastRawAvatar = '';
                state.userAvatarUrl = '';
                ui.profileAvatar.textContent = state.userInitials;
                ui.profileAvatar.style.backgroundImage = '';
                ui.profileAvatar.classList.remove('has-image');
            }
            ui.profileName.textContent = user.name || 'User';
            ui.profileEmail.textContent = user.email || '';
            ui.profileRole.textContent = user.role || '';
            ui.signinBtn.setAttribute('hidden', '');
            ui.signoutBtn.removeAttribute('hidden');
            const firstName = (user.name || '').split(' ')[0] || 'there';
            ui.welcomeTitle.textContent = t('welcome.hello', { name: firstName });
            ui.signinView.setAttribute('hidden', '');
            if (!state.settingsOpen && !state.cliGuideOpen && !state.aiConfigOpen && ui.chatMessages.hasAttribute('hidden') && !state.agentModeActive && !state.internalModeActive) {
                ui.welcomeView.removeAttribute('hidden');
                ui.inputBar.removeAttribute('hidden');
            }
        } else {
            state.userAvatarUrl = '';
            ui.profileAvatar.textContent = '?';
            ui.profileAvatar.style.backgroundImage = '';
            ui.profileAvatar.classList.remove('has-image');
            ui.profileName.textContent = t('profile.notSignedIn');
            ui.profileEmail.textContent = '';
            ui.profileRole.textContent = '';
            ui.signinBtn.removeAttribute('hidden');
            ui.signoutBtn.setAttribute('hidden', '');
            ui.welcomeTitle.textContent = t('welcome.helloDefault');
            ui.welcomeView.setAttribute('hidden', '');
            ui.chatMessages.setAttribute('hidden', '');
            if (!state.settingsOpen && !state.cliGuideOpen && !state.aiConfigOpen) {
                ui.signinView.removeAttribute('hidden');
                ui.inputBar.setAttribute('hidden', '');
            }
        }

        ui.sendBtn.disabled = !state.isSignedIn || !ui.messageInput.value.trim();
        refreshPermissionState();
        updateRecordingState();
        updateCrawlState();
        await refreshBridgeTaskState();
        await refreshCliStatus();
        syncStopButton();
    } catch (e) {
        console.warn('[sidepanel] refreshSession error:', e);
        state.isSignedIn = false;
        setCliStatus('offline');
        syncStopButton();
    }
};

const ensureRecordingBridgeAgentMode = (bridgeStatus = {}) => {
    const recordingActive = Boolean(bridgeStatus?.workflowRecording?.active);
    const relayClientRequestId = String(bridgeStatus?.webCliRelay?.activeClientRequestId || '').trim();

    // Resume relay polling after side panel refresh/reopen, even when not in recording mode.
    if (relayClientRequestId && state.activePollId !== relayClientRequestId) {
        startPolling(relayClientRequestId);
        addBubble(
            'bot',
            '<span class="step-label">Debug</span><span class="step-text">Auto-resumed relay polling.</span>'
        );
    }

    if (!recordingActive) {
        state.recordingAutoActivatedSessionId = null;
        return;
    }

    const recordingSessionId = String(bridgeStatus?.workflowRecording?.sessionId || '').trim();
    const activationKey = recordingSessionId || 'active-recording';

    if (state.recordingAutoActivatedSessionId !== activationKey) {
        state.recordingAutoActivatedSessionId = activationKey;
        showChat();
        activateAgentMode();
    }
};

const refreshBridgeTaskState = async () => {
    if (!state.isSignedIn) {
        state.bridgeTaskActive = false;
        state.stopButtonTaskActive = false;
        state.stopButtonTaskType = '';
        state.recordingAutoActivatedSessionId = null;
        syncStopButton();
        return;
    }
    try {
        const bridgeStatus = await send('bridge.status').catch(() => ({}));
        const runningActive = Boolean(bridgeStatus?.running?.active);
        const runningTaskType = String(bridgeStatus?.running?.taskType || '').trim().toLowerCase();
        const recordingActive = Boolean(bridgeStatus?.workflowRecording?.active);
        const crawlActive = Boolean(bridgeStatus?.crawlHtml?.active);
        let relayClientRequestId = String(bridgeStatus?.webCliRelay?.activeClientRequestId || '').trim();
        if (!relayClientRequestId) {
            try {
                const stored = await chrome.storage.local.get([WEB_CLI_RELAY_ACTIVE_REQUEST_KEY]);
                relayClientRequestId = String(stored?.[WEB_CLI_RELAY_ACTIVE_REQUEST_KEY] || '').trim();
            } catch {
                relayClientRequestId = '';
            }
        }
        const relayActive = Boolean(relayClientRequestId);
        state.bridgeTaskActive = runningActive || recordingActive || crawlActive || relayActive;
        const automationRunning = relayActive
            || (runningActive && runningTaskType === 'bridge.generic.web_task')
            || Boolean(state.activePollId);
        state.stopButtonTaskActive = recordingActive || crawlActive || automationRunning;
        state.stopButtonTaskType = recordingActive
            ? 'record'
            : crawlActive
                ? 'crawl'
                : automationRunning
                    ? 'automation'
                    : '';
        ensureRecordingBridgeAgentMode({
            ...bridgeStatus,
            webCliRelay: {
                ...(bridgeStatus?.webCliRelay && typeof bridgeStatus.webCliRelay === 'object' ? bridgeStatus.webCliRelay : {}),
                activeClientRequestId: relayClientRequestId || null
            }
        });
    } catch {
        state.stopButtonTaskActive = Boolean(state.activePollId);
        state.stopButtonTaskType = state.stopButtonTaskActive ? 'automation' : '';
        /* keep previous bridgeTaskActive value */
    }
    syncStopButton();
};

/* ── Wire up top-level event listeners ── */
ui.moreBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (ui.moreMenu.hasAttribute('hidden')) openMenu();
    else closeMenu();
});

ui.moreMenu.querySelector('.more-menu-backdrop').addEventListener('click', closeMenu);

ui.grantPermsBtn.addEventListener('click', grantPermissions);

ui.dismissPermsBtn.addEventListener('click', () => {
    state.permsBannerDismissed = true;
    ui.permissionBanner.setAttribute('hidden', '');
});

ui.menuPermissionsBtn.addEventListener('click', async () => {
    closeMenu();
    if (state.permissionsGranted) {
        showChat();
        addBubble('bot', `<span class="step-text">${esc(t('perm.alreadyGranted'))}</span>`);
    } else {
        await grantPermissions();
        if (state.permissionsGranted) {
            showChat();
            addBubble('bot', `<span class="step-text">${esc(t('perm.granted'))}</span>`);
        }
    }
});

ui.stopTaskBtn?.addEventListener('click', async () => {
    if (ui.stopTaskBtn.disabled) return;
    ui.stopTaskBtn.disabled = true;
    let bridgeStatus = {};
    let crawlState = null;
    try {
        bridgeStatus = await send('bridge.status').catch(() => ({}));
        crawlState = await send('crawlHtml.queryState').catch(() => null);
    } catch {
        bridgeStatus = {};
        crawlState = null;
    }
    const recordingActive = Boolean(bridgeStatus?.workflowRecording?.active || state.workflowRecordingActive);
    if (recordingActive) {
        showChat();
        try {
            const stopResult = await send('workflowRecorder.stop');
            const html = buildRecordingStopStatusHtml(stopResult?.summary || {});
            const extraClass = String(stopResult?.summary?.status || '').trim() === 'failed' ? 'error' : '';
            addBubble('bot', html, extraClass);
        } catch (e) {
            addBubble(
                'bot',
                `<span class="step-label">Record</span><span class="step-text">${esc(e?.message || 'Failed to stop recording.')}</span>`,
                'error'
            );
        }
        await updateRecordingState();
        await refreshBridgeTaskState();
        await refreshCliStatus();
        syncStopButton();
        return;
    }
    const crawlActive = Boolean(crawlState?.active || bridgeStatus?.crawlHtml?.active);
    if (crawlActive) {
        showChat();
        try {
            await send('crawlHtml.stop');
            await send('bridge.cancelRunningTask').catch(() => ({}));
            addBubble('bot', '<span class="step-label">Crawl</span><span class="step-text">Crawl HTML has been stopped.</span>');
        } catch (e) {
            addBubble(
                'bot',
                `<span class="step-label">Crawl</span><span class="step-text">${esc(e?.message || 'Failed to stop crawl HTML.')}</span>`,
                'error'
            );
        }
        await updateCrawlState();
        await refreshBridgeTaskState();
        await refreshCliStatus();
        syncStopButton();
        return;
    }
    const activePollId = String(
        state.activePollId
        || bridgeStatus?.webCliRelay?.activeClientRequestId
        || ''
    ).trim();
    const hadPoll = Boolean(activePollId);
    let bridgeCancelled = false;
    let relayCancelled = false;
    try {
        const cancelRes = await send('bridge.cancelRunningTask');
        bridgeCancelled = Boolean(cancelRes?.cancelled);
    } catch { /* best effort */ }
    if (hadPoll) {
        try {
            const cancelRelayRes = await send('chat.cancel', {
                clientRequestId: activePollId,
                reason: 'User requested stop from extension side panel.'
            });
            relayCancelled = Boolean(cancelRelayRes);
        } catch {
            /* best effort */
        }
    }
    if (hadPoll) stopPolling();
    if (hadPoll || bridgeCancelled || relayCancelled) {
        addBubble('bot', `<span class="step-text">${esc(t('task.stopRequested'))}</span>`);
    }
    await refreshBridgeTaskState();
    refreshCliStatus();
    syncStopButton();
});

chrome.runtime.onMessage.addListener((message) => {
    const type = String(message?.type || '').trim();
    if (type === 'recordingRelay.started') {
        const relayClientRequestId = String(message?.payload?.relayClientRequestId || '').trim();
        showChat();
        activateAgentMode();
        if (relayClientRequestId) {
            startPolling(relayClientRequestId);
        } else {
            addBubble('bot', '<span class="step-label">Record</span><span class="step-text">Recording started in Browser Agent mode.</span>');
        }
        return false;
    }
    if (type === 'crawlHtml.log') {
        const payload = message?.payload && typeof message.payload === 'object' ? message.payload : {};
        const level = String(payload.level || '').trim().toLowerCase();
        const text = String(payload.message || '').trim();
        if (!text || (level !== 'warn' && level !== 'error')) return false;
        showChat();
        addBubble(
            'bot',
            `<span class="step-label">Crawl</span><span class="step-text">${esc(text)}</span>`,
            'error'
        );
        return false;
    }
    if (type !== 'workflowRecorder.stepCaptured') return false;
    const payload = message?.payload && typeof message.payload === 'object' ? message.payload : {};
    const p = payload?.payload && typeof payload.payload === 'object' ? payload.payload : {};
    const cmd = String(payload.commandName || '').trim();
    const url = String(p.url || '').trim();
    const selector = String(p.selector || '').trim();
    const label = String(p.textSnippet || p.name || p.selectedText || '').trim();
    const pieces = [
        cmd.replace(/^browser\.workflow\./, '').replace(/_/g, ' ') || 'step',
        label ? `label: ${label}` : '',
        selector ? `selector: ${selector}` : '',
        url ? `url: ${url}` : ''
    ].filter(Boolean);
    showChat();
    addBubble('bot', `<span class="step-label">Record</span><span class="step-text">${esc(pieces.join(' | '))}</span>`);
    return false;
});

/* ── Language submenu ── */
const syncLangSubmenu = () => {
    const lang = getLang();
    ui.langSubmenu.querySelectorAll('.menu-lang-option').forEach(opt => {
        opt.classList.toggle('active', opt.dataset.lang === lang);
    });
};

ui.langSwitchBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const group = ui.langSwitchBtn.closest('.menu-lang-group');
    const open = !ui.langSubmenu.hasAttribute('hidden');
    if (open) {
        ui.langSubmenu.setAttribute('hidden', '');
        group.classList.remove('open');
    } else {
        ui.langSubmenu.removeAttribute('hidden');
        group.classList.add('open');
        syncLangSubmenu();
    }
});

ui.langSubmenu.addEventListener('click', async (e) => {
    const opt = e.target.closest('.menu-lang-option');
    if (!opt) return;
    const lang = opt.dataset.lang;
    if (lang && lang !== getLang()) {
        await setLang(lang);
        syncLangSubmenu();
        refreshSession();
    }
});

/* ── Init all page modules ── */
initChat();
initSignin(refreshSession, toggleSettingsPanel);
initSettings();
initCliGuide();
initAiConfig();
initRecording();
initCrawl();
initAgent();

/* ── Periodic state refresh ── */
let stateRefreshTimer = null;
const startStateRefresh = () => {
    if (stateRefreshTimer) clearInterval(stateRefreshTimer);
    stateRefreshTimer = setInterval(async () => {
        updateRecordingState();
        updateCrawlState();
        await refreshBridgeTaskState();
        await refreshCliStatus();
        syncStopButton();
    }, 5000);
};

/* ── Bootstrap ── */
loadLang()
    .then(() => {
        syncLangSubmenu();
        return refreshSession();
    })
    .then(startStateRefresh)
    .catch((e) => console.warn('[sidepanel] init error:', e));
