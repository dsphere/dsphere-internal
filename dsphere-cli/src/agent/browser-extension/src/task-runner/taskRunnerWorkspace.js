/**
 * Planner workspace identity: reads `workspaceId` from extension storage (options) so server-side
 * `priorContext` / memory hints align with the same workspace the user configured in the popup.
 */
const EXTENSION_CONFIG_STORAGE_KEY = 'dsphere.extension.config';

export const getPlannerWorkspaceId = async () => {
    try {
        const data = await chrome.storage.local.get(EXTENSION_CONFIG_STORAGE_KEY);
        const c = data[EXTENSION_CONFIG_STORAGE_KEY];
        const w = c && typeof c === 'object' ? String(c.workspaceId || '').trim() : '';
        return w || 'browser-extension-default';
    } catch {
        return 'browser-extension-default';
    }
};
