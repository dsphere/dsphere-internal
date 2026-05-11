/**
 * Resolve or create the Chrome tab for a bridge task: normalize URLs for reuse, open new tabs when needed,
 * and `ensureTaskTab` so downstream runners have a stable `tabId`.
 */
import { waitForTabLoad } from './taskRunnerWait.js';

/**
 * Canonical form for “same page” tab reuse: stable host casing, no hash, no trailing slash on path
 * (except root), and sorted query parameters so `?b=2&a=1` matches `?a=1&b=2`.
 */
export const normalizePageUrlForMatch = (raw) => {
    const s = String(raw || '').trim();
    if (!s) return '';
    try {
        const u = new URL(s);
        if (!/^https?:$/i.test(u.protocol)) {
            return s.split('#')[0];
        }
        u.hash = '';
        u.hostname = u.hostname.toLowerCase();
        let path = u.pathname;
        if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
        u.pathname = path || '/';
        const sorted = new URLSearchParams();
        const keys = [...new Set([...u.searchParams.keys()])].sort((a, b) => a.localeCompare(b));
        for (const k of keys) {
            const vals = u.searchParams.getAll(k).sort((a, b) => String(a).localeCompare(String(b)));
            for (const v of vals) sorted.append(k, v);
        }
        const q = sorted.toString();
        return `${u.origin}${u.pathname}${q ? `?${q}` : ''}`;
    } catch {
        return s.split('#')[0];
    }
};

const candidateTabHrefStrings = (tab) => {
    const out = [];
    const a = tab && typeof tab === 'object' ? tab : {};
    for (const k of ['url', 'pendingUrl']) {
        const v = String(a[k] || '').trim();
        if (v) out.push(v);
    }
    return out;
};

export const findExistingTabForUrl = async (targetUrl) => {
    const want = normalizePageUrlForMatch(targetUrl);
    if (!want) return null;
    const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
    const matches = [];
    for (const tab of tabs) {
        if (!tab?.id) continue;
        const hit = candidateTabHrefStrings(tab).some((href) => normalizePageUrlForMatch(href) === want);
        if (hit) matches.push(tab);
    }
    if (matches.length === 0) return null;
    const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (active?.id) {
        const preferred = matches.find((t) => t.id === active.id);
        if (preferred) return preferred;
    }
    return matches[0];
};

const isHttpTab = (tab) => /^https?:\/\//i.test(String(tab?.url || ''));

const safeOrigin = (raw) => {
    try { return new URL(String(raw || '')).origin; } catch { return ''; }
};

const shouldActivateTaskTab = (task = {}) => {
    const payload = task?.taskPayload && typeof task.taskPayload === 'object' ? task.taskPayload : {};
    // Background-first by default: only steal focus when explicitly requested.
    return payload.activateTab === true || task?.activateTab === true;
};

export const ensureTaskTab = async (task = {}) => {
    const activateTab = shouldActivateTaskTab(task);
    const tabUrl = String(task?.tabUrl || task?.taskPayload?.tabUrl || '').trim();
    if (!tabUrl) {
        const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        if (!activeTab?.id) throw new Error('No target tab available for extension task');
        return activeTab.id;
    }

    // 1) Exact URL match
    const matchedTab = await findExistingTabForUrl(tabUrl);
    if (matchedTab?.id) {
        const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        if (!activateTab && active?.id && matchedTab.id === active.id) {
            const allExactTabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
            const want = normalizePageUrlForMatch(tabUrl);
            const backgroundCandidate = allExactTabs.find((tab) => (
                tab?.id
                && tab.id !== active.id
                && candidateTabHrefStrings(tab).some((href) => normalizePageUrlForMatch(href) === want)
            ));
            if (backgroundCandidate?.id) {
                await waitForTabLoad(backgroundCandidate.id);
                return backgroundCandidate.id;
            }
        }
        if (activateTab) await chrome.tabs.update(matchedTab.id, { active: true });
        await waitForTabLoad(matchedTab.id);
        return matchedTab.id;
    }

    // 2) Same-origin match (tab may have navigated to a subpage)
    const wantOrigin = safeOrigin(tabUrl);
    if (wantOrigin) {
        const httpTabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
        const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        const originHits = httpTabs.filter(t => t?.id && candidateTabHrefStrings(t).some(h => safeOrigin(h) === wantOrigin));
        if (originHits.length) {
            const preferred = active?.id && originHits.find(t => t.id === active.id);
            const pick = !activateTab
                ? (originHits.find((tab) => tab?.id && tab.id !== active?.id) || originHits[0])
                : (preferred || originHits[0]);
            if (activateTab) await chrome.tabs.update(pick.id, { active: true });
            await waitForTabLoad(pick.id);
            return pick.id;
        }
    }

    // 3) Fall back to active http(s) tab — never target chrome:// pages
    const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (activeTab?.id && isHttpTab(activeTab)) return activeTab.id;

    // 4) Last resort: open new tab
    const created = await chrome.tabs.create({ url: tabUrl, active: activateTab });
    if (!created?.id) throw new Error('Failed to open tab for extension task');
    await waitForTabLoad(created.id);
    return created.id;
};
