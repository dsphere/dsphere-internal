import { state } from '../../core/state.js';
import { ui } from '../../core/dom.js';
import { closeAllInlinePanels, restoreDefaultView } from '../../core/navigation.js';

const openCliGuideView = () => {
    closeAllInlinePanels();
    ui.moreMenu.setAttribute('hidden', '');
    ui.signinView.setAttribute('hidden', '');
    ui.welcomeView.setAttribute('hidden', '');
    ui.agentWelcomeView.setAttribute('hidden', '');
    ui.chatMessages.setAttribute('hidden', '');
    ui.settingsView.setAttribute('hidden', '');
    ui.aiConfigView.setAttribute('hidden', '');
    state.settingsOpen = false;
    state.aiConfigOpen = false;
    ui.cliGuideView.removeAttribute('hidden');
    ui.inputBar.setAttribute('hidden', '');
    state.cliGuideOpen = true;
};

const closeCliGuideView = () => {
    ui.cliGuideView.setAttribute('hidden', '');
    state.cliGuideOpen = false;
    restoreDefaultView();
};

export const initCliGuide = () => {
    ui.cliGuideBtn.addEventListener('click', () => {
        if (state.cliGuideOpen) closeCliGuideView();
        else openCliGuideView();
    });

    ui.cliGuideClose.addEventListener('click', closeCliGuideView);

    document.querySelectorAll('.cli-guide-tab').forEach((tab) => {
        tab.addEventListener('click', () => {
            const platform = tab.dataset.platform;
            document.querySelectorAll('.cli-guide-tab').forEach((t) => t.classList.remove('active'));
            tab.classList.add('active');
            document.querySelectorAll('.cli-guide-platform-content').forEach((el) => {
                if (el.dataset.platform === platform) el.removeAttribute('hidden');
                else el.setAttribute('hidden', '');
            });
        });
    });

    document.querySelectorAll('.cli-guide-code, .cli-guide-cmd').forEach((el) => {
        el.addEventListener('click', async () => {
            const text = el.dataset.copy || el.textContent.trim();
            try {
                await navigator.clipboard.writeText(text);
                el.classList.add('copied');
                setTimeout(() => el.classList.remove('copied'), 1500);
            } catch { /* clipboard not available */ }
        });
    });
};
