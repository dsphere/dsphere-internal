import { state } from '../../core/state.js';
import { ui } from '../../core/dom.js';
import { send } from '../../core/bridge.js';
import { closeAllInlinePanels, closeMenu, restoreDefaultView } from '../../core/navigation.js';

const RUNNER_WORKSPACE_DIR = '.runner-workspace';

const computeWorkspaceDir = (jobFolderPath) => {
    const raw = String(jobFolderPath || '').trim();
    if (!raw) return '';
    const sep = raw.includes('\\') ? '\\' : '/';
    const base = raw.replace(/[\\/]+$/, '');
    return `${base}${sep}${RUNNER_WORKSPACE_DIR}`;
};

const syncWorkspaceFromServer = async () => {
    try {
        const runnerCfg = await send('runnerConfig.get');
        const jobFolder = String(runnerCfg?.jobFolderPath || '').trim();
        if (!jobFolder) return null;
        return computeWorkspaceDir(jobFolder);
    } catch {
        return null;
    }
};

const openSettingsView = async () => {
    closeAllInlinePanels();
    ui.signinView.setAttribute('hidden', '');
    ui.welcomeView.setAttribute('hidden', '');
    ui.agentWelcomeView.setAttribute('hidden', '');
    ui.chatMessages.setAttribute('hidden', '');
    ui.cliGuideView.setAttribute('hidden', '');
    ui.aiConfigView.setAttribute('hidden', '');
    state.cliGuideOpen = false;
    state.aiConfigOpen = false;
    ui.settingsView.removeAttribute('hidden');
    ui.inputBar.setAttribute('hidden', '');
    ui.settingsStatus.textContent = '';
    state.settingsOpen = true;
    try {
        const [config, serverWorkspace] = await Promise.all([
            send('config.get'),
            state.isSignedIn ? syncWorkspaceFromServer() : Promise.resolve(null)
        ]);
        ui.settingsServerUrl.value = config?.serverUrl || '';

        const localWs = (config?.workspaceId || '').trim();
        if (serverWorkspace && !localWs) {
            ui.settingsWorkspaceId.value = serverWorkspace;
            await send('config.set', { workspaceId: serverWorkspace });
            ui.settingsStatus.textContent = 'Workspace synced from server.';
        } else if (serverWorkspace && localWs !== serverWorkspace) {
            ui.settingsWorkspaceId.value = localWs;
            ui.settingsStatus.textContent = `Server workspace: ${serverWorkspace}`;
        } else {
            ui.settingsWorkspaceId.value = localWs;
        }
    } catch (e) {
        ui.settingsStatus.textContent = e?.message || 'Failed to load settings.';
    }
};

export const closeSettingsView = () => {
    ui.settingsView.setAttribute('hidden', '');
    state.settingsOpen = false;
    restoreDefaultView();
};

export const toggleSettingsPanel = () => {
    if (state.settingsOpen) closeSettingsView();
    else openSettingsView();
};

const saveSettings = async (fields) => {
    const btn = fields.btn;
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Saving...';
    ui.settingsStatus.textContent = '';
    try {
        await send('config.set', fields.payload);
        ui.settingsStatus.textContent = 'Saved.';
    } catch (e) {
        ui.settingsStatus.textContent = e?.message || 'Failed to save settings.';
    } finally {
        btn.disabled = false;
        btn.textContent = origText;
    }
};

export const initSettings = () => {
    ui.settingsBtn.addEventListener('click', () => {
        closeMenu();
        toggleSettingsPanel();
    });

    ui.settingsCloseBtn.addEventListener('click', closeSettingsView);

    ui.settingsSaveBtn.addEventListener('click', () => {
        saveSettings({
            btn: ui.settingsSaveBtn,
            payload: {
                serverUrl: ui.settingsServerUrl.value,
                workspaceId: ui.settingsWorkspaceId.value.trim()
            }
        });
    });

    ui.settingsWsSaveBtn.addEventListener('click', () => {
        saveSettings({
            btn: ui.settingsWsSaveBtn,
            payload: { workspaceId: ui.settingsWorkspaceId.value.trim() }
        });
    });

    ui.settingsWsSyncBtn.addEventListener('click', async () => {
        const btn = ui.settingsWsSyncBtn;
        const origText = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Syncing...';
        ui.settingsStatus.textContent = '';
        try {
            const serverWs = await syncWorkspaceFromServer();
            if (serverWs) {
                ui.settingsWorkspaceId.value = serverWs;
                await send('config.set', { workspaceId: serverWs });
                ui.settingsStatus.textContent = 'Workspace synced from server.';
            } else {
                ui.settingsStatus.textContent = 'No runner-workspace configured on server for this user.';
            }
        } catch (e) {
            ui.settingsStatus.textContent = e?.message || 'Failed to sync workspace.';
        } finally {
            btn.disabled = false;
            btn.textContent = origText;
        }
    });
};
