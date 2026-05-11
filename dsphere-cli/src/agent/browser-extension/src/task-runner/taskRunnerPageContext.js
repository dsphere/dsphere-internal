/**
 * Gather planner-facing page signals: title/URL/table samples, optional viewport screenshot, and bounded main-document HTML
 * (with UTF-8-safe truncation) for server-side planning and DOM cleaning.
 */
import { waitForTabLoad } from './taskRunnerWait.js';
import {
    DEFAULT_PLANNER_DOM_MAX_BYTES,
    HARD_MAX_HTML_BYTES_PER_FRAME
} from './taskRunnerDomCaptureConstants.js';

export const collectPageContext = async (tabId) => {
    const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId },
        world: 'MAIN',
        func: () => {
            const MAX_ACTION_CANDIDATES = 40;
            const norm = (value) => String(value || '').replace(/\s+/g, ' ').trim();
            const normLower = (value) => norm(value).toLowerCase();
            const visible = (el) => {
                if (!(el instanceof HTMLElement)) return false;
                const rect = el.getBoundingClientRect();
                const style = window.getComputedStyle(el);
                return rect.width >= 1
                    && rect.height >= 1
                    && style.visibility !== 'hidden'
                    && style.display !== 'none';
            };
            const buildSelectorHint = (el) => {
                const tag = String(el.tagName || '').toLowerCase() || 'div';
                const id = norm(el.id || '');
                if (id) return `#${id}`;
                const testId = norm(el.getAttribute('data-testid') || el.getAttribute('data-test') || '');
                if (testId) return `[data-testid="${testId}"]`;
                const name = norm(el.getAttribute('name') || '');
                if (name) return `${tag}[name="${name}"]`;
                const role = norm(el.getAttribute('role') || '');
                const aria = norm(el.getAttribute('aria-label') || '');
                if (role && aria) return `${tag}[role="${role}"][aria-label="${aria}"]`;
                if (aria) return `${tag}[aria-label="${aria}"]`;
                const titleText = norm(el.getAttribute('title') || '');
                if (titleText) return `${tag}[title="${titleText}"]`;
                const href = norm(el.getAttribute('href') || '');
                if (href) return `${tag}[href="${href}"]`;
                return tag;
            };
            const getElementLabel = (el) => {
                const parts = [
                    norm(el.getAttribute('aria-label') || ''),
                    norm(el.getAttribute('title') || ''),
                    norm(el.getAttribute('placeholder') || ''),
                    norm(el.getAttribute('value') || ''),
                    norm(el.innerText || ''),
                    norm(el.textContent || '')
                ].filter(Boolean);
                return parts[0] || '';
            };
            const getCandidateKind = (el) => {
                const tag = String(el.tagName || '').toLowerCase();
                const role = String(el.getAttribute('role') || '').toLowerCase();
                if (tag === 'input' || tag === 'textarea' || tag === 'select') return 'input';
                if (role === 'tab') return 'tab';
                if (tag === 'a' || role === 'link') return 'link';
                return 'click';
            };
            const scoreCandidateConfidence = (el, label) => {
                let score = 0.45;
                const tag = String(el.tagName || '').toLowerCase();
                const role = String(el.getAttribute('role') || '').toLowerCase();
                const type = String(el.getAttribute('type') || '').toLowerCase();
                if (tag === 'button' || tag === 'a' || tag === 'select' || tag === 'textarea') score += 0.14;
                if (tag === 'input' && type && type !== 'hidden') score += 0.12;
                if (role === 'button' || role === 'link' || role === 'tab' || role === 'menuitem') score += 0.1;
                if (el.id || el.getAttribute('data-testid') || el.getAttribute('name')) score += 0.1;
                if (type === 'submit' || type === 'button') score += 0.08;
                if (String(el.getAttribute('href') || '').trim()) score += 0.05;
                if (label && label.length >= 2 && label.length <= 80) score += 0.08;
                return Math.min(0.99, Math.round(score * 100) / 100);
            };
            const selectors = [
                'button',
                'a[href]',
                '[role="button"]',
                '[role="link"]',
                '[role="menuitem"]',
                '[role="tab"]',
                'input:not([type="hidden"])',
                'textarea',
                'select'
            ];
            const actionCandidates = [];
            const seen = new Set();
            for (const el of document.querySelectorAll(selectors.join(','))) {
                if (!(el instanceof HTMLElement)) continue;
                if (seen.has(el) || !visible(el)) continue;
                seen.add(el);
                const rect = el.getBoundingClientRect();
                const label = getElementLabel(el);
                const labelNorm = normLower(label);
                if (!label && !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) continue;
                actionCandidates.push({
                    candidateId: `cand_${actionCandidates.length + 1}`,
                    kind: getCandidateKind(el),
                    tagName: String(el.tagName || '').toLowerCase(),
                    role: norm(el.getAttribute('role') || ''),
                    label: label.slice(0, 160),
                    labelNorm: labelNorm.slice(0, 160),
                    selectorHint: buildSelectorHint(el).slice(0, 240),
                    name: norm(el.getAttribute('name') || '').slice(0, 80),
                    placeholder: norm(el.getAttribute('placeholder') || '').slice(0, 120),
                    href: norm(el.getAttribute('href') || '').slice(0, 240),
                    centerX: Math.round(rect.left + rect.width / 2),
                    centerY: Math.round(rect.top + rect.height / 2),
                    width: Math.round(rect.width),
                    height: Math.round(rect.height),
                    confidence: scoreCandidateConfidence(el, label)
                });
                if (actionCandidates.length >= MAX_ACTION_CANDIDATES) break;
            }
            const title = String(document.title || '').trim();
            const url = String(window.location.href || '').trim();
            const tables = Array.from(document.querySelectorAll('table'));
            const firstTable = tables[0] || null;
            const headers = firstTable
                ? Array.from(firstTable.querySelectorAll('thead th')).map((th) => String(th.textContent || '').trim()).filter(Boolean)
                : [];
            return {
                title,
                url,
                tableCount: tables.length,
                headerSample: headers.slice(0, 12),
                bodyTextSample: String(document.body?.innerText || '').slice(0, 1200),
                actionCandidates
            };
        }
    });
    return result || {};
};

export const capturePlannerMainDocumentHtml = async (tabId, maxBytes = DEFAULT_PLANNER_DOM_MAX_BYTES) => {
    const cap = Math.min(HARD_MAX_HTML_BYTES_PER_FRAME, Math.max(4096, Math.floor(Number(maxBytes) || DEFAULT_PLANNER_DOM_MAX_BYTES)));
    try {
        const [{ result }] = await chrome.scripting.executeScript({
            target: { tabId },
            world: 'MAIN',
            func: (maxB) => {
                try {
                    const enc = new TextEncoder();
                    const fullHtml = document.documentElement ? document.documentElement.outerHTML : '';
                    const fullBytes = enc.encode(fullHtml);
                    const originalByteLength = fullBytes.length;
                    let html = fullHtml;
                    let truncated = false;
                    if (originalByteLength > maxB) {
                        truncated = true;
                        let low = 0;
                        let high = fullHtml.length;
                        while (low < high) {
                            const mid = Math.floor((low + high + 1) / 2);
                            const slice = fullHtml.slice(0, mid);
                            if (enc.encode(slice).length <= maxB) low = mid;
                            else high = mid - 1;
                        }
                        html = fullHtml.slice(0, low);
                    }
                    return {
                        ok: true,
                        html,
                        truncated,
                        originalByteLength
                    };
                } catch (e) {
                    return {
                        ok: false,
                        error: String(e?.message || e),
                        html: '',
                        truncated: false,
                        originalByteLength: 0
                    };
                }
            },
            args: [cap]
        });
        const r = result || {};
        return {
            ok: r.ok === true,
            html: String(r.html || ''),
            truncated: Boolean(r.truncated),
            originalByteLength: Number(r.originalByteLength) || 0,
            error: r.ok === true ? '' : String(r.error || '')
        };
    } catch (error) {
        console.info(
            `[DSphere extension] planner HTML capture unavailable for tab ${tabId}; ` +
            `treating as transient startup state (${String(error?.message || error || 'capture_main_document_failed')})`
        );
        return {
            ok: false,
            html: '',
            truncated: false,
            originalByteLength: 0,
            error: String(error?.message || error || 'capture_main_document_failed')
        };
    }
};

export const captureTabScreenshot = async (tabId) => {
    try {
        const tab = await chrome.tabs.get(tabId);
        if (!tab?.id) return null;
        if (!tab.active) {
            await chrome.tabs.update(tab.id, { active: true });
            await waitForTabLoad(tab.id);
        }
        const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
        const normalized = String(dataUrl || '').trim();
        if (!normalized.startsWith('data:image')) return null;
        const parts = normalized.split(',');
        if (parts.length !== 2) return null;
        const mimeType = String(parts[0].match(/^data:(.*?);base64$/)?.[1] || 'image/png');
        let width = 0;
        let height = 0;
        try {
            const res = await fetch(normalized);
            const blob = await res.blob();
            const bmp = await createImageBitmap(blob);
            width = bmp.width;
            height = bmp.height;
            bmp.close();
        } catch {
            width = 0;
            height = 0;
        }
        return {
            mimeType,
            dataBase64: parts[1],
            width,
            height
        };
    } catch (err) {
        const msg = err && typeof err === 'object' && 'message' in err
            ? String(err.message || err)
            : String(err || '');
        console.warn('[dsphere-ext] captureTabScreenshot:', msg);
        return null;
    }
};

export const getViewportLayoutMetrics = async (tabId) => {
    const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId },
        world: 'MAIN',
        func: () => ({
            innerWidth: window.innerWidth,
            innerHeight: window.innerHeight,
            dpr: window.devicePixelRatio || 1
        })
    });
    return result && typeof result === 'object'
        ? {
            innerWidth: Math.max(1, Number(result.innerWidth) || 1),
            innerHeight: Math.max(1, Number(result.innerHeight) || 1),
            dpr: Math.max(1, Number(result.dpr) || 1)
        }
        : { innerWidth: 1, innerHeight: 1, dpr: 1 };
};
