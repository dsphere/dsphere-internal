const STORAGE_RECORDING = 'dsphere.extension.workflowRecording';
const STORAGE_QUEUE = 'dsphere.extension.workflowRecorderQueue';
const STORAGE_SESSION_LOG = 'dsphere.extension.workflowRecorderSessionLog';
const STORAGE_CONFIG = 'dsphere.extension.config';

export const getStoredConfig = async () => {
    const data = await chrome.storage.local.get(STORAGE_CONFIG);
    const c = data[STORAGE_CONFIG];
    return c && typeof c === 'object' ? c : {};
};

export const getWorkflowRecordingState = async () => {
    const data = await chrome.storage.local.get(STORAGE_RECORDING);
    const s = data[STORAGE_RECORDING];
    if (!s || typeof s !== 'object' || !s.active) return null;
    return s;
};

export const setWorkflowRecordingState = async (state) => {
    if (state == null) {
        await chrome.storage.local.remove([STORAGE_RECORDING]);
        return;
    }
    await chrome.storage.local.set({ [STORAGE_RECORDING]: state });
};

export const getQueue = async () => {
    const data = await chrome.storage.local.get(STORAGE_QUEUE);
    const q = data[STORAGE_QUEUE];
    return Array.isArray(q) ? q : [];
};

export const setQueue = async (items) => {
    await chrome.storage.local.set({ [STORAGE_QUEUE]: items });
};

export const setSessionLog = async (items) => {
    await chrome.storage.local.set({ [STORAGE_SESSION_LOG]: Array.isArray(items) ? items : [] });
};

export const clearSessionLog = async () => {
    await setSessionLog([]);
};

export const getSessionLog = async () => {
    const data = await chrome.storage.local.get(STORAGE_SESSION_LOG);
    const raw = data[STORAGE_SESSION_LOG];
    return Array.isArray(raw) ? raw : [];
};
