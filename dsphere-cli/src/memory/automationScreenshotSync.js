import fs from 'fs';

const normalizeString = (value) => String(value || '').trim();

/**
 * When WS is connected, upload step screenshots to private OSS so Technical Center can preview them.
 * @param {object} event - Browser/computer progress event (mutated copy returned on success)
 * @param {{ apiClient?: { uploadFile?: (path: string, folder?: string) => Promise<object> } }} opts
 * @returns {Promise<object>}
 */
export const enrichAutomationProgressEventForMemory = async (event, { apiClient } = {}) => {
    if (!event || typeof event !== 'object') return event;
    const flag = normalizeString(process.env.DSPHERE_AUTOMATION_SCREENSHOT_SYNC || '1').toLowerCase();
    if (flag === '0' || flag === 'false' || flag === 'off') return event;
    const type = normalizeString(event.type);
    if (type !== 'ai_interaction') return event;
    const rawPath = normalizeString(event.screenshotPath);
    if (!rawPath || !apiClient || typeof apiClient.uploadFile !== 'function') return event;

    try {
        const st = await fs.promises.stat(rawPath);
        const maxBytes = Math.max(
            256_000,
            Math.min(
                8 * 1024 * 1024,
                Number(process.env.DSPHERE_AUTOMATION_SCREENSHOT_MAX_BYTES || 4_000_000) || 4_000_000
            )
        );
        if (!st.isFile() || st.size > maxBytes) return event;
    } catch {
        return event;
    }

    try {
        const upload = await apiClient.uploadFile(rawPath, 'cli-automation-screenshots');
        const filePath = normalizeString(upload?.filePath);
        const fileUrl = normalizeString(upload?.url || upload?.ossUrl);
        if (!filePath && !fileUrl) return event;
        return {
            ...event,
            ...(filePath ? { screenshotFilePath: filePath } : {}),
            ...(fileUrl ? { screenshotFileUrl: fileUrl } : {})
        };
    } catch {
        return event;
    }
};
