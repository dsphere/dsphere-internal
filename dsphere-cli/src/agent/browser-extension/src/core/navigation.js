import { state } from './state.js';
import { ui } from './dom.js';
import { t } from './i18n.js';

export const CLI_MODES = new Set(['automate', 'record', 'crawl', 'agent']);

export const setSendMode = (mode) => {
    state.sendMode = mode;
    ui.chipAutomate.classList.toggle('active', mode === 'automate');
    ui.chipRecord.classList.toggle('active', mode === 'record');
    ui.chipCrawl.classList.toggle('active', mode === 'crawl');
    ui.messageInput.placeholder = t(`input.placeholder.${mode}`) || t('input.placeholder.assistant');

    const isAgent = mode === 'agent';
    const isInternal = mode === 'internal';
    if (ui.inputModeLabel) {
        if (isAgent || isInternal) {
            ui.inputModeLabel.removeAttribute('hidden');
            const dot = ui.inputModeLabel.querySelector('.input-mode-dot');
            if (dot) {
                dot.classList.toggle('internal', isInternal);
            }
            if (ui.inputModeText) {
                ui.inputModeText.textContent = isAgent ? t('input.modeLabel.agent') : t('input.modeLabel.internal');
            }
            ui.inputModeLabel.style.color = isInternal ? '#059669' : '';
        } else {
            ui.inputModeLabel.setAttribute('hidden', '');
        }
    }
    syncQuickActions();
};

export const syncQuickActions = () => {
    if (!ui.quickActions) return;
    if (state.internalModeActive) {
        ui.chipRecord.setAttribute('hidden', '');
        ui.chipAutomate.setAttribute('hidden', '');
        ui.chipCrawl.setAttribute('hidden', '');
    } else if (state.agentModeActive) {
        ui.chipRecord.removeAttribute('hidden');
        ui.chipAutomate.removeAttribute('hidden');
        ui.chipCrawl.removeAttribute('hidden');
        const cliReady = state.cliRunnerOnline;
        ui.chipRecord.disabled = !cliReady;
        ui.chipAutomate.disabled = !cliReady;
        ui.chipCrawl.disabled = !cliReady;
    } else {
        ui.chipRecord.setAttribute('hidden', '');
        ui.chipAutomate.setAttribute('hidden', '');
        ui.chipCrawl.setAttribute('hidden', '');
    }
    syncStopButton();
};

export const syncStopButton = () => {
    const stopBtn = ui.stopTaskBtn;
    const stopDock = ui.taskStopDock;
    const stopTargetLabel = ui.stopTargetLabel;
    const inputWrapper = ui.inputWrapper;
    if (!stopBtn) return;
    const isRunning = Boolean(state.stopButtonTaskActive);
    const stopTargetType = String(state.stopButtonTaskType || '').trim().toLowerCase();
    const stopTargetText = stopTargetType
        ? t('task.targetPrefix', { target: t(`task.target.${stopTargetType}`) })
        : '';
    if (isRunning) {
        stopDock?.removeAttribute('hidden');
        if (stopTargetLabel && stopTargetText) {
            stopTargetLabel.textContent = stopTargetText;
            stopTargetLabel.removeAttribute('hidden');
        } else if (stopTargetLabel) {
            stopTargetLabel.setAttribute('hidden', '');
        }
        stopBtn.disabled = false;
        inputWrapper?.setAttribute('hidden', '');
        if (ui.messageInput) {
            ui.messageInput.disabled = true;
            ui.messageInput.blur();
        }
        if (ui.sendBtn) {
            ui.sendBtn.disabled = true;
        }
    } else {
        stopDock?.setAttribute('hidden', '');
        stopTargetLabel?.setAttribute('hidden', '');
        stopBtn.disabled = true;
        inputWrapper?.removeAttribute('hidden');
        if (ui.messageInput) {
            ui.messageInput.disabled = false;
        }
        if (ui.sendBtn) {
            const hasInput = Boolean(String(ui.messageInput?.value || '').trim());
            ui.sendBtn.disabled = !state.isSignedIn || !hasInput;
        }
    }
};

export const showChat = () => {
    ui.signinView.setAttribute('hidden', '');
    ui.welcomeView.setAttribute('hidden', '');
    ui.agentWelcomeView.setAttribute('hidden', '');
    ui.internalWelcomeView.setAttribute('hidden', '');
    ui.settingsView.setAttribute('hidden', '');
    ui.cliGuideView.setAttribute('hidden', '');
    ui.aiConfigView.setAttribute('hidden', '');
    state.settingsOpen = false;
    state.cliGuideOpen = false;
    state.aiConfigOpen = false;
    ui.chatMessages.removeAttribute('hidden');
    ui.inputBar.removeAttribute('hidden');
};

export const closeAllInlinePanels = () => {
    ui.recordingPanel?.setAttribute('hidden', '');
    ui.crawlPanel?.setAttribute('hidden', '');
    if (!state.agentModeActive && !state.internalModeActive) setSendMode('assistant');
};

export const openMenu = () => ui.moreMenu.removeAttribute('hidden');
export const closeMenu = () => {
    ui.moreMenu.setAttribute('hidden', '');
    const langSubmenu = document.getElementById('lang-submenu');
    const langGroup = langSubmenu?.closest('.menu-lang-group');
    if (langSubmenu) langSubmenu.setAttribute('hidden', '');
    if (langGroup) langGroup.classList.remove('open');
};

export const restoreDefaultView = () => {
    ui.inputBar.removeAttribute('hidden');
    if (!state.isSignedIn) {
        ui.signinView.removeAttribute('hidden');
        ui.inputBar.setAttribute('hidden', '');
    } else if (state.agentModeActive) {
        if (state.chatHistory.length > 0) {
            ui.chatMessages.removeAttribute('hidden');
        } else {
            ui.agentWelcomeView.removeAttribute('hidden');
        }
    } else if (state.internalModeActive) {
        if (state.chatHistory.length > 0) {
            ui.chatMessages.removeAttribute('hidden');
        } else {
            ui.internalWelcomeView.removeAttribute('hidden');
        }
    } else if (state.chatHistory.length > 0) {
        ui.chatMessages.removeAttribute('hidden');
    } else {
        ui.welcomeView.removeAttribute('hidden');
    }
};
