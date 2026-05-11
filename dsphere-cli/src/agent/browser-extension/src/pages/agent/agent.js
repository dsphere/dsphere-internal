import { state } from '../../core/state.js';
import { ui } from '../../core/dom.js';
import { send } from '../../core/bridge.js';
import { setSendMode, closeAllInlinePanels, restoreDefaultView, syncQuickActions } from '../../core/navigation.js';
import { t } from '../../core/i18n.js';

const checkCliOnline = async () => {
    if (!state.isSignedIn) return false;
    try {
        const result = await send('cli.runnerStatus');
        return Boolean(result?.online);
    } catch {
        return false;
    }
};

const showAgentView = (online) => {
    state.cliRunnerOnline = online;
    if (online) {
        ui.agentHeroContent.removeAttribute('hidden');
        ui.agentOfflineNotice.setAttribute('hidden', '');
        const video = ui.agentWelcomeView.querySelector('.agent-hero-video');
        if (video) video.play().catch(() => {});
    } else {
        ui.agentHeroContent.setAttribute('hidden', '');
        ui.agentOfflineNotice.removeAttribute('hidden');
    }
    syncQuickActions();
};

const hideAllViews = () => {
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
};

const enterAgentMode = async () => {
    closeAllInlinePanels();
    state.agentModeActive = true;
    state.internalModeActive = false;
    setSendMode('agent');
    ui.app.classList.add('dark-theme');
    ui.cliStatus.removeAttribute('hidden');

    hideAllViews();
    ui.inputBar.removeAttribute('hidden');

    if (state.chatHistory.length > 0) {
        ui.chatMessages.removeAttribute('hidden');
    } else {
        ui.chatMessages.setAttribute('hidden', '');
        ui.agentWelcomeView.removeAttribute('hidden');
        const online = await checkCliOnline();
        showAgentView(online);
    }
};

const exitAgentMode = () => {
    state.agentModeActive = false;
    ui.app.classList.remove('dark-theme');
    ui.cliStatus.setAttribute('hidden', '');
    ui.agentWelcomeView.setAttribute('hidden', '');
};

const enterInternalMode = () => {
    closeAllInlinePanels();
    state.internalModeActive = true;
    state.agentModeActive = false;
    setSendMode('internal');
    ui.app.classList.remove('dark-theme');

    hideAllViews();
    ui.inputBar.removeAttribute('hidden');

    if (state.chatHistory.length > 0) {
        ui.chatMessages.removeAttribute('hidden');
    } else {
        ui.chatMessages.setAttribute('hidden', '');
        ui.internalWelcomeView.removeAttribute('hidden');
    }
};

const exitInternalMode = () => {
    state.internalModeActive = false;
    ui.internalWelcomeView.setAttribute('hidden', '');
};

const enterGeneralMode = () => {
    closeAllInlinePanels();
    state.agentModeActive = false;
    state.internalModeActive = false;
    setSendMode('assistant');
    ui.app.classList.remove('dark-theme');

    hideAllViews();
    ui.inputBar.removeAttribute('hidden');
    restoreDefaultView();
};

const switchToMode = (mode) => {
    if (state.agentModeActive && mode !== 'agent') exitAgentMode();
    if (state.internalModeActive && mode !== 'internal') exitInternalMode();

    if (mode === 'agent') enterAgentMode();
    else if (mode === 'internal') enterInternalMode();
    else enterGeneralMode();

    updateDropdownActiveState(mode);
    ui.modeSelectorLabel.textContent = t(`mode.${mode === 'assistant' ? 'general' : mode}`);
};

export const activateAgentMode = () => {
    switchToMode('agent');
};

const updateDropdownActiveState = (activeMode) => {
    const options = ui.modeSelectorDropdown.querySelectorAll('.mode-option');
    options.forEach(opt => {
        opt.classList.toggle('active', opt.dataset.mode === activeMode);
    });
};

const toggleDropdown = () => {
    if (ui.modeSelectorDropdown.hasAttribute('hidden')) {
        ui.modeSelectorDropdown.removeAttribute('hidden');
    } else {
        ui.modeSelectorDropdown.setAttribute('hidden', '');
    }
};

const closeDropdown = () => {
    ui.modeSelectorDropdown.setAttribute('hidden', '');
};

const retryCliCheck = async () => {
    ui.agentRetryBtn.disabled = true;
    ui.agentRetryBtn.textContent = t('agent.checking');
    const online = await checkCliOnline();
    showAgentView(online);
    ui.agentRetryBtn.disabled = false;
    ui.agentRetryBtn.textContent = t('agent.checkAgain');
};

export const initAgent = () => {
    ui.modeSelectorBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleDropdown();
    });

    ui.modeSelectorDropdown.addEventListener('click', (e) => {
        const option = e.target.closest('.mode-option');
        if (!option) return;
        const mode = option.dataset.mode;
        closeDropdown();
        switchToMode(mode);
    });

    document.addEventListener('click', (e) => {
        if (!e.target.closest('.mode-selector')) closeDropdown();
    });

    ui.agentRetryBtn.addEventListener('click', retryCliCheck);
};
