export const createSidePanelController = ({
    setActiveWebCliRelayClientRequestId,
    getActiveWebCliRelayClientRequestId,
    notifySidepanelRecordingStart,
    notificationId = 'dsphere.sidepanel.open.recording',
    actionIconPath = 'src/logo.png'
} = {}) => {
    const resolveSidePanelOpenTarget = async () => {
        try {
            const focusedWindow = await chrome.windows.getLastFocused({
                populate: true,
                windowTypes: ['normal']
            });
            const focusedWindowId = Number(focusedWindow?.id);
            if (Number.isFinite(focusedWindowId) && focusedWindowId > 0) {
                const tabs = Array.isArray(focusedWindow?.tabs) ? focusedWindow.tabs : [];
                const activeTab = tabs.find((tab) => tab?.active && Number.isFinite(Number(tab?.id)))
                    || tabs.find((tab) => Number.isFinite(Number(tab?.id)));
                const activeTabId = Number(activeTab?.id);
                return {
                    windowId: focusedWindowId,
                    tabId: Number.isFinite(activeTabId) && activeTabId > 0 ? activeTabId : null
                };
            }
        } catch {
            // Fall through to broader lookups.
        }
        try {
            const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
            const windowId = Number(activeTab?.windowId);
            const tabId = Number(activeTab?.id);
            if (Number.isFinite(windowId) && windowId > 0) {
                return {
                    windowId,
                    tabId: Number.isFinite(tabId) && tabId > 0 ? tabId : null
                };
            }
        } catch {
            // Fall through to global window scan.
        }
        try {
            const windows = await chrome.windows.getAll({ populate: true, windowTypes: ['normal'] });
            const candidate = windows.find((item) => Boolean(item?.focused)) || windows[0];
            const windowId = Number(candidate?.id);
            if (!Number.isFinite(windowId) || windowId <= 0) return { windowId: null, tabId: null };
            const tabs = Array.isArray(candidate?.tabs) ? candidate.tabs : [];
            const tab = tabs.find((item) => item?.active && Number.isFinite(Number(item?.id)))
                || tabs.find((item) => Number.isFinite(Number(item?.id)));
            const tabId = Number(tab?.id);
            return {
                windowId,
                tabId: Number.isFinite(tabId) && tabId > 0 ? tabId : null
            };
        } catch {
            return { windowId: null, tabId: null };
        }
    };

    const tryOpenSidePanelAtTarget = async ({ windowId, tabId }) => {
        if (Number.isFinite(Number(tabId)) && Number(tabId) > 0) {
            try {
                await chrome.sidePanel.setOptions({
                    tabId: Number(tabId),
                    path: 'src/sidepanel.html',
                    enabled: true
                });
            } catch {
                // Keep trying to open even if options update fails.
            }
            await chrome.sidePanel.open({ tabId: Number(tabId) });
            return true;
        }
        if (Number.isFinite(Number(windowId)) && Number(windowId) > 0) {
            await chrome.sidePanel.open({ windowId: Number(windowId) });
            return true;
        }
        return false;
    };

    const showOpenSidePanelNotification = async () => {
        try {
            await chrome.notifications.create(notificationId, {
                type: 'basic',
                iconUrl: chrome.runtime.getURL(actionIconPath),
                title: 'Recording Started',
                message: 'Browser policy blocked auto-open. Click this notification to open the DSphere side panel.',
                priority: 2,
                requireInteraction: true
            });
        } catch {
            // Notifications may be unavailable; fallback is action icon click.
        }
    };

    const openSidePanelForRecording = async ({ relayClientRequestId = '' } = {}) => {
        const normalizedRelayClientRequestId = String(relayClientRequestId || '').trim();
        if (normalizedRelayClientRequestId) {
            await setActiveWebCliRelayClientRequestId(normalizedRelayClientRequestId);
        }
        const target = await resolveSidePanelOpenTarget();
        let opened = false;
        let blockedByGesturePolicy = false;
        try {
            opened = await tryOpenSidePanelAtTarget(target);
        } catch (e) {
            blockedByGesturePolicy = /user gesture/i.test(String(e?.message || ''));
            console.warn('[DSphere] auto sidePanel.open failed:', e?.message || e);
        }
        if (!opened) {
            const hasTarget = Number.isFinite(Number(target?.tabId)) || Number.isFinite(Number(target?.windowId));
            if (!hasTarget) {
                console.warn('[DSphere] auto sidePanel.open skipped: no suitable browser window/tab found.');
            }
            if (blockedByGesturePolicy) {
                console.warn('[DSphere] side panel requires user gesture. Prompting notification fallback.');
                await showOpenSidePanelNotification();
            }
        }
        await notifySidepanelRecordingStart({
            relayClientRequestId: normalizedRelayClientRequestId || null
        });
    };

    const handleNotificationClick = async (clickedNotificationId) => {
        if (clickedNotificationId !== notificationId) return;
        try {
            await chrome.notifications.clear(notificationId);
        } catch {
            // ignore clear errors
        }
        try {
            const target = await resolveSidePanelOpenTarget();
            const opened = await tryOpenSidePanelAtTarget(target);
            if (!opened) {
                console.warn('[DSphere] sidePanel notification click: no suitable browser window/tab found.');
                return;
            }
            const relayClientRequestId = await getActiveWebCliRelayClientRequestId();
            await notifySidepanelRecordingStart({
                relayClientRequestId: relayClientRequestId || null
            });
        } catch (e) {
            console.warn('[DSphere] sidePanel notification click open failed:', e?.message || e);
        }
    };

    return {
        openSidePanelForRecording,
        handleNotificationClick
    };
};
