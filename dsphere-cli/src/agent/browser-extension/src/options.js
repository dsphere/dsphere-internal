const serverUrlInput = document.getElementById('server-url');
const workspaceIdInput = document.getElementById('workspace-id');
const saveBtn = document.getElementById('save-btn');
const statusEl = document.getElementById('status');

const send = (type, payload) => new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type, payload }, (response) => {
        const runtimeErr = chrome.runtime.lastError;
        if (runtimeErr) {
            reject(new Error(runtimeErr.message || 'Extension runtime error'));
            return;
        }
        if (!response?.ok) {
            reject(new Error(response?.error || 'Unknown extension error'));
            return;
        }
        resolve(response.data);
    });
});

const setStatus = (text, isError = false) => {
    statusEl.textContent = String(text || '');
    statusEl.style.color = isError ? '#b91c1c' : '#334155';
};

const load = async () => {
    const config = await send('config.get');
    serverUrlInput.value = config?.serverUrl || '';
    workspaceIdInput.value = config?.workspaceId || '';
};

saveBtn.addEventListener('click', async () => {
    setStatus('Saving...');
    try {
        await send('config.set', {
            serverUrl: serverUrlInput.value,
            workspaceId: workspaceIdInput.value.trim()
        });
        setStatus('Saved.');
    } catch (error) {
        setStatus(error?.message || 'Failed to save settings.', true);
    }
});

load().catch((error) => setStatus(error?.message || 'Failed to load settings.', true));
