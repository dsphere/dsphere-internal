export const createActionBadgeController = ({
    getWorkflowRecordingState,
    queryCrawlState,
    defaultActionTitle = 'DSphere',
    actionIconPath = 'src/logo.png'
} = {}) => {
    const ACTION_ICON_SIZES = [16, 32];
    const ACTION_INDICATOR_COLOR = '#22c55e';
    const ACTION_INDICATOR_RING = 'rgba(255,255,255,0.92)';
    const ACTION_INDICATOR_BLINK_MS = 700;

    let actionIndicatorTimer = null;
    let actionIndicatorVisible = false;
    let actionIndicatorEnabled = false;
    let cachedBaseActionIcons = null;

    const buildBaseActionIcons = async () => {
        if (cachedBaseActionIcons) return cachedBaseActionIcons;
        const resp = await fetch(chrome.runtime.getURL(actionIconPath));
        if (!resp.ok) throw new Error(`Failed to load action icon: ${actionIconPath}`);
        const blob = await resp.blob();
        const bitmap = await createImageBitmap(blob);
        const out = {};
        for (const size of ACTION_ICON_SIZES) {
            const canvas = new OffscreenCanvas(size, size);
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, size, size);
            ctx.drawImage(bitmap, 0, 0, size, size);
            out[size] = ctx.getImageData(0, 0, size, size);
        }
        bitmap.close();
        cachedBaseActionIcons = out;
        return out;
    };

    const buildActionIconVariant = async ({ indicatorVisible = false } = {}) => {
        const base = await buildBaseActionIcons();
        if (!indicatorVisible) return base;
        const out = {};
        for (const size of ACTION_ICON_SIZES) {
            const canvas = new OffscreenCanvas(size, size);
            const ctx = canvas.getContext('2d');
            ctx.putImageData(base[size], 0, 0);
            const dotRadius = Math.max(2, Math.floor(size * 0.16));
            const ringRadius = dotRadius + 1;
            const cx = size - ringRadius - 1;
            const cy = size - ringRadius - 1;
            ctx.beginPath();
            ctx.fillStyle = ACTION_INDICATOR_RING;
            ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.fillStyle = ACTION_INDICATOR_COLOR;
            ctx.arc(cx, cy, dotRadius, 0, Math.PI * 2);
            ctx.fill();
            out[size] = ctx.getImageData(0, 0, size, size);
        }
        return out;
    };

    const applyActionIcon = async ({ indicatorVisible = false } = {}) => {
        const actionApi = chrome?.action;
        if (!actionApi?.setIcon) return;
        try {
            const imageData = await buildActionIconVariant({ indicatorVisible });
            await actionApi.setIcon({ imageData });
        } catch (error) {
            console.warn('[DSphere] failed to render action icon indicator:', error?.message || error);
            await actionApi.setIcon({
                path: {
                    16: actionIconPath,
                    32: actionIconPath,
                    48: actionIconPath
                }
            });
        }
    };

    const startActionIndicatorBlink = async () => {
        if (actionIndicatorEnabled) return;
        actionIndicatorEnabled = true;
        actionIndicatorVisible = true;
        await applyActionIcon({ indicatorVisible: true });
        actionIndicatorTimer = setInterval(() => {
            actionIndicatorVisible = !actionIndicatorVisible;
            void applyActionIcon({ indicatorVisible: actionIndicatorVisible });
        }, ACTION_INDICATOR_BLINK_MS);
    };

    const stopActionIndicatorBlink = async () => {
        actionIndicatorEnabled = false;
        actionIndicatorVisible = false;
        if (actionIndicatorTimer) {
            clearInterval(actionIndicatorTimer);
            actionIndicatorTimer = null;
        }
        await applyActionIcon({ indicatorVisible: false });
    };

    const setActionBadge = async ({ active = false, taskSessionId = '', taskType = '' } = {}) => {
        const actionApi = chrome?.action;
        if (!actionApi) return;
        await actionApi.setBadgeText({ text: '' });
        if (active) {
            const trimmedTaskType = String(taskType || '').trim() || 'task';
            const shortTaskSessionId = String(taskSessionId || '').trim().slice(0, 8) || '-';
            const title = `DSphere: Running ${trimmedTaskType} (${shortTaskSessionId})`;
            await actionApi.setTitle({ title });
            await startActionIndicatorBlink();
            return;
        }
        const rec = await getWorkflowRecordingState();
        if (rec?.active) {
            await actionApi.setTitle({ title: 'DSphere: Recording workflow' });
            await startActionIndicatorBlink();
            return;
        }
        const crawlState = await queryCrawlState();
        if (crawlState?.active) {
            await actionApi.setTitle({ title: 'DSphere: Crawl HTML active' });
            await startActionIndicatorBlink();
            return;
        }
        await stopActionIndicatorBlink();
        await actionApi.setTitle({ title: defaultActionTitle });
    };

    return {
        setActionBadge
    };
};
