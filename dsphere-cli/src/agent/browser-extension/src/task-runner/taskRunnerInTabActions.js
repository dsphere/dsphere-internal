/**
 * In-tab execution of planner actions: `click_xy` (viewport-aligned coordinates from screenshots) and
 * `executePlannedAction` for structured steps (clicks, scroll, wait, etc.) via `chrome.scripting` in MAIN world.
 */
import { getViewportLayoutMetrics } from './taskRunnerPageContext.js';
import { throwIfTaskCancelled } from './taskRunnerCancel.js';

export const executeClickXYAction = async ({ tabId, xImg, yImg, shotWidth, shotHeight }) => {
    const metrics = await getViewportLayoutMetrics(tabId);
    const sw = Math.max(0, Number(shotWidth) || 0);
    const sh = Math.max(0, Number(shotHeight) || 0);
    const xCss = sw > 0 && sh > 0 ? (Number(xImg) / sw) * metrics.innerWidth : Number(xImg);
    const yCss = sw > 0 && sh > 0 ? (Number(yImg) / sh) * metrics.innerHeight : Number(yImg);
    const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId },
        world: 'MAIN',
        func: (input) => {
            const x = Number(input?.xCss);
            const y = Number(input?.yCss);
            const OPERATED_SELECTED_ATTR = 'data-selected';
            const OPERATED_PSEUDO_ATTR = 'data-pseudo-select';
            const OPERATED_MARKER_ATTR = 'data-dsphere-operated-focus';
            const OPERATED_STYLE_ID = 'dsphere-operated-focus-style';
            const OPERATED_LABEL_ID = 'dsphere-operated-focus-label';
            const ensureOperatedFocusStyle = () => {
                if (document.getElementById(OPERATED_STYLE_ID)) return;
                const style = document.createElement('style');
                style.id = OPERATED_STYLE_ID;
                style.textContent = `
body:not([testing]) [${OPERATED_SELECTED_ATTR}="true"] { transition: all 0.15s ease; }
[${OPERATED_PSEUDO_ATTR}="true"] { outline: 1px dashed hsl(267, 100%, 58%); }
[data-selected-hide="true"][${OPERATED_SELECTED_ATTR}="true"]::after { display: none; }
[${OPERATED_SELECTED_ATTR}="true"][contenteditable="true"] { caret-color: var(--neon-pink); }
[data-measuring="true"] { cursor: crosshair; }
#${OPERATED_LABEL_ID} {
  position: fixed;
  z-index: 2147483647;
  pointer-events: none;
  top: -9999px;
  left: -9999px;
  max-width: min(88vw, 980px);
  padding: 2px 8px;
  border-radius: 8px;
  background: hsl(296, 100%, 45%);
  color: #fff;
  font-size: 12px;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.22);
}
`;
                (document.head || document.documentElement).appendChild(style);
            };
            const getOperatedLabelNode = () => {
                let node = document.getElementById(OPERATED_LABEL_ID);
                if (node instanceof HTMLElement) return node;
                node = document.createElement('div');
                node.id = OPERATED_LABEL_ID;
                node.setAttribute('aria-hidden', 'true');
                (document.body || document.documentElement).appendChild(node);
                return node;
            };
            const cssEscapeLocal = (value) => {
                if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(String(value || ''));
                return String(value || '').replace(/[^a-zA-Z0-9_-]/g, '\\$&');
            };
            const formatOperatedSelectorLabel = (node) => {
                if (!(node instanceof HTMLElement)) return '';
                const tag = String(node.tagName || '').toLowerCase() || 'element';
                const id = String(node.id || '').trim();
                if (id) return `<${tag}>#${cssEscapeLocal(id)}`;
                const classes = Array.from(node.classList || []).filter(Boolean).slice(0, 12);
                if (classes.length > 0) return `<${tag}>.${classes.map((c) => cssEscapeLocal(c)).join('.')}`;
                return `<${tag}>`;
            };
            const updateOperatedLabel = (node) => {
                if (!(node instanceof HTMLElement)) return;
                const label = getOperatedLabelNode();
                const text = formatOperatedSelectorLabel(node);
                if (!text) {
                    label.style.top = '-9999px';
                    label.style.left = '-9999px';
                    return;
                }
                label.textContent = text;
                label.style.top = '-9999px';
                label.style.left = '-9999px';
                const rect = node.getBoundingClientRect();
                const labelRect = label.getBoundingClientRect();
                const viewportW = Math.max(0, window.innerWidth || document.documentElement.clientWidth || 0);
                const viewportH = Math.max(0, window.innerHeight || document.documentElement.clientHeight || 0);
                const maxLeft = Math.max(4, viewportW - labelRect.width - 4);
                const left = Math.min(Math.max(rect.left, 4), maxLeft);
                const preferredTop = rect.top - labelRect.height - 6;
                const top = preferredTop >= 4
                    ? preferredTop
                    : Math.min(Math.max(4, rect.bottom + 6), Math.max(4, viewportH - labelRect.height - 4));
                label.style.left = `${Math.round(left)}px`;
                label.style.top = `${Math.round(top)}px`;
            };
            const clearOperatedFocus = () => {
                const marked = document.querySelectorAll(`[${OPERATED_MARKER_ATTR}="1"]`);
                for (const node of marked) {
                    if (!(node instanceof HTMLElement)) continue;
                    node.removeAttribute(OPERATED_SELECTED_ATTR);
                    node.removeAttribute(OPERATED_PSEUDO_ATTR);
                    node.removeAttribute(OPERATED_MARKER_ATTR);
                }
                const label = document.getElementById(OPERATED_LABEL_ID);
                if (label instanceof HTMLElement) {
                    label.style.top = '-9999px';
                    label.style.left = '-9999px';
                }
            };
            const applyOperatedPseudoFocus = (node) => {
                if (!(node instanceof HTMLElement)) return;
                ensureOperatedFocusStyle();
                clearOperatedFocus();
                node.setAttribute(OPERATED_MARKER_ATTR, '1');
                node.setAttribute(OPERATED_PSEUDO_ATTR, 'true');
                updateOperatedLabel(node);
            };
            const applyOperatedSelectedFocus = (node) => {
                if (!(node instanceof HTMLElement)) return;
                ensureOperatedFocusStyle();
                clearOperatedFocus();
                node.setAttribute(OPERATED_MARKER_ATTR, '1');
                node.setAttribute(OPERATED_SELECTED_ATTR, 'true');
                node.setAttribute(OPERATED_PSEUDO_ATTR, 'true');
                updateOperatedLabel(node);
            };
            if (!Number.isFinite(x) || !Number.isFinite(y)) {
                return { ok: false, error: 'click_xy_invalid_coords' };
            }
            const el = document.elementFromPoint(x, y);
            if (!el) {
                return { ok: false, error: 'click_xy_no_element' };
            }
            if (el instanceof HTMLElement) {
                applyOperatedPseudoFocus(el);
            }
            try {
                el.scrollIntoView({ block: 'center', inline: 'nearest' });
            } catch {
                // ignore
            }
            const base = {
                bubbles: true,
                cancelable: true,
                clientX: x,
                clientY: y,
                view: window,
                button: 0
            };
            try {
                el.dispatchEvent(new PointerEvent('pointerdown', { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
                el.dispatchEvent(new MouseEvent('mousedown', base));
                el.dispatchEvent(new PointerEvent('pointerup', { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
                el.dispatchEvent(new MouseEvent('mouseup', base));
                el.click();
            } catch {
                el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y, view: window }));
            }
            if (el instanceof HTMLElement) {
                applyOperatedSelectedFocus(el);
            }
            return { ok: true, observation: `click_xy:${Math.round(x)},${Math.round(y)}` };
        },
        args: [{ xCss, yCss }]
    });
    return result && typeof result === 'object'
        ? result
        : { ok: false, error: 'action_execution_failed' };
};

export const executePlannedAction = async ({ tabId, action, context = null }) => {
    throwIfTaskCancelled(context, null);
    const actionType = String(action?.type || '').trim().toLowerCase();
    if (!actionType || actionType === 'wait') {
        const waitMs = Math.max(200, Math.min(8000, Math.floor(Number(action?.seconds || 1) * 1000)));
        const shouldCancel = context?.shouldCancel;
        if (typeof shouldCancel === 'function') {
            let remaining = waitMs;
            while (remaining > 0) {
                throwIfTaskCancelled(context, null);
                const step = Math.min(remaining, 250);
                await new Promise((resolve) => setTimeout(resolve, step));
                remaining -= step;
            }
        } else {
            await new Promise((resolve) => setTimeout(resolve, waitMs));
        }
        return { ok: true, observation: `waited ${waitMs}ms` };
    }
    if (
        actionType === 'extract_table'
        || actionType === 'emit_extracted_data'
        || actionType === 'extractor_script'
        || actionType === 'finish'
    ) {
        return { ok: true, observation: `skip local execution for action=${actionType}` };
    }
    if (actionType === 'click_xy') {
        return { ok: false, error: 'click_xy_use_executeClickXYAction' };
    }
    const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId },
        world: 'MAIN',
        func: (inputAction = {}) => {
            const type = String(inputAction.type || '').toLowerCase();
            const selector = String(inputAction.selector || '').trim();
            const candidateId = String(inputAction.candidateId || '').trim();
            const text = String(inputAction.text || '');
            const locatorRaw = inputAction?.locator && typeof inputAction.locator === 'object'
                ? inputAction.locator
                : {};
            const key = String(inputAction.key || 'Enter').trim() || 'Enter';
            const direction = String(inputAction.direction || 'down').toLowerCase() === 'up' ? -1 : 1;
            const amount = Number.isFinite(Number(inputAction.amount)) ? Math.max(80, Math.min(2000, Number(inputAction.amount))) : 500;
            const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
            const rawNorm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
            const OPERATED_SELECTED_ATTR = 'data-selected';
            const OPERATED_PSEUDO_ATTR = 'data-pseudo-select';
            const OPERATED_MARKER_ATTR = 'data-dsphere-operated-focus';
            const OPERATED_STYLE_ID = 'dsphere-operated-focus-style';
            const OPERATED_LABEL_ID = 'dsphere-operated-focus-label';
            const ensureOperatedFocusStyle = () => {
                if (document.getElementById(OPERATED_STYLE_ID)) return;
                const style = document.createElement('style');
                style.id = OPERATED_STYLE_ID;
                style.textContent = `
body:not([testing]) [${OPERATED_SELECTED_ATTR}="true"] { transition: all 0.15s ease; }
[${OPERATED_PSEUDO_ATTR}="true"] { outline: 1px dashed hsl(267, 100%, 58%); }
[data-selected-hide="true"][${OPERATED_SELECTED_ATTR}="true"]::after { display: none; }
[${OPERATED_SELECTED_ATTR}="true"][contenteditable="true"] { caret-color: var(--neon-pink); }
[data-measuring="true"] { cursor: crosshair; }
#${OPERATED_LABEL_ID} {
  position: fixed;
  z-index: 2147483647;
  pointer-events: none;
  top: -9999px;
  left: -9999px;
  max-width: min(88vw, 980px);
  padding: 2px 8px;
  border-radius: 8px;
  background: hsl(296, 100%, 45%);
  color: #fff;
  font-size: 12px;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.22);
}
`;
                (document.head || document.documentElement).appendChild(style);
            };
            const getOperatedLabelNode = () => {
                let node = document.getElementById(OPERATED_LABEL_ID);
                if (node instanceof HTMLElement) return node;
                node = document.createElement('div');
                node.id = OPERATED_LABEL_ID;
                node.setAttribute('aria-hidden', 'true');
                (document.body || document.documentElement).appendChild(node);
                return node;
            };
            const cssEscapeLocal = (value) => {
                if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(String(value || ''));
                return String(value || '').replace(/[^a-zA-Z0-9_-]/g, '\\$&');
            };
            const formatOperatedSelectorLabel = (node) => {
                if (!(node instanceof HTMLElement)) return '';
                const tag = String(node.tagName || '').toLowerCase() || 'element';
                const id = String(node.id || '').trim();
                if (id) return `<${tag}>#${cssEscapeLocal(id)}`;
                const classes = Array.from(node.classList || []).filter(Boolean).slice(0, 12);
                if (classes.length > 0) return `<${tag}>.${classes.map((c) => cssEscapeLocal(c)).join('.')}`;
                return `<${tag}>`;
            };
            const updateOperatedLabel = (node) => {
                if (!(node instanceof HTMLElement)) return;
                const label = getOperatedLabelNode();
                const text = formatOperatedSelectorLabel(node);
                if (!text) {
                    label.style.top = '-9999px';
                    label.style.left = '-9999px';
                    return;
                }
                label.textContent = text;
                label.style.top = '-9999px';
                label.style.left = '-9999px';
                const rect = node.getBoundingClientRect();
                const labelRect = label.getBoundingClientRect();
                const viewportW = Math.max(0, window.innerWidth || document.documentElement.clientWidth || 0);
                const viewportH = Math.max(0, window.innerHeight || document.documentElement.clientHeight || 0);
                const maxLeft = Math.max(4, viewportW - labelRect.width - 4);
                const left = Math.min(Math.max(rect.left, 4), maxLeft);
                const preferredTop = rect.top - labelRect.height - 6;
                const top = preferredTop >= 4
                    ? preferredTop
                    : Math.min(Math.max(4, rect.bottom + 6), Math.max(4, viewportH - labelRect.height - 4));
                label.style.left = `${Math.round(left)}px`;
                label.style.top = `${Math.round(top)}px`;
            };
            const clearOperatedFocus = () => {
                const marked = document.querySelectorAll(`[${OPERATED_MARKER_ATTR}="1"]`);
                for (const node of marked) {
                    if (!(node instanceof HTMLElement)) continue;
                    node.removeAttribute(OPERATED_SELECTED_ATTR);
                    node.removeAttribute(OPERATED_PSEUDO_ATTR);
                    node.removeAttribute(OPERATED_MARKER_ATTR);
                }
                const label = document.getElementById(OPERATED_LABEL_ID);
                if (label instanceof HTMLElement) {
                    label.style.top = '-9999px';
                    label.style.left = '-9999px';
                }
            };
            const applyOperatedPseudoFocus = (node) => {
                if (!(node instanceof HTMLElement)) return;
                ensureOperatedFocusStyle();
                clearOperatedFocus();
                node.setAttribute(OPERATED_MARKER_ATTR, '1');
                node.setAttribute(OPERATED_PSEUDO_ATTR, 'true');
                updateOperatedLabel(node);
            };
            const applyOperatedSelectedFocus = (node) => {
                if (!(node instanceof HTMLElement)) return;
                ensureOperatedFocusStyle();
                clearOperatedFocus();
                node.setAttribute(OPERATED_MARKER_ATTR, '1');
                node.setAttribute(OPERATED_SELECTED_ATTR, 'true');
                node.setAttribute(OPERATED_PSEUDO_ATTR, 'true');
                updateOperatedLabel(node);
            };
            const normalizeLocator = (locator) => {
                const cleaned = locator && typeof locator === 'object' ? locator : {};
                const selectorHints = [];
                for (const raw of (Array.isArray(cleaned.selectorHints) ? cleaned.selectorHints : [])) {
                    const hint = rawNorm(raw);
                    if (!hint || selectorHints.includes(hint)) continue;
                    selectorHints.push(hint);
                    if (selectorHints.length >= 8) break;
                }
                return {
                    tag: rawNorm(cleaned.tag || ''),
                    role: rawNorm(cleaned.role || ''),
                    name: rawNorm(cleaned.name || ''),
                    textSnippet: rawNorm(cleaned.textSnippet || ''),
                    href: rawNorm(cleaned.href || ''),
                    testId: rawNorm(cleaned.testId || ''),
                    ariaLabel: rawNorm(cleaned.ariaLabel || ''),
                    title: rawNorm(cleaned.title || ''),
                    placeholder: rawNorm(cleaned.placeholder || ''),
                    primarySelector: rawNorm(cleaned.primarySelector || ''),
                    selectorHints
                };
            };
            const locator = normalizeLocator(locatorRaw);
            const pushUniqueHint = (arr, raw, max = 12) => {
                const v = rawNorm(raw);
                if (!v || arr.includes(v) || arr.length >= max) return;
                arr.push(v);
            };
            const isLikelyIconPathSelector = (rawSelector) => {
                const s = String(rawSelector || '').trim().toLowerCase();
                if (!s) return false;
                if (/(^|[\s>+~])(path|svg|use)([.#:[\s>+~]|$)/.test(s)) return true;
                return /lucide|icon/.test(s);
            };
            const deriveAncestorSelectors = (rawSelector, maxDepth = 4) => {
                const sel = rawNorm(rawSelector);
                if (!sel || sel.indexOf('>') < 0) return [];
                const parts = sel
                    .split('>')
                    .map((part) => part.trim())
                    .filter(Boolean);
                if (parts.length < 2) return [];
                const out = [];
                for (let cut = parts.length - 1; cut >= 1 && (parts.length - cut) <= maxDepth; cut -= 1) {
                    pushUniqueHint(out, parts.slice(0, cut).join(' > '), maxDepth + 4);
                }
                return out;
            };
            const isClickableElement = (el) => {
                if (!(el instanceof HTMLElement)) return false;
                if (
                    el instanceof HTMLButtonElement
                    || el instanceof HTMLAnchorElement
                    || (el instanceof HTMLInputElement && (
                        String(el.type || '').toLowerCase() === 'button'
                        || String(el.type || '').toLowerCase() === 'submit'
                    ))
                ) {
                    return true;
                }
                const role = String(el.getAttribute('role') || '').toLowerCase();
                if (role === 'button' || role === 'link' || role === 'tab' || role === 'menuitem') return true;
                if (typeof el.onclick === 'function') return true;
                const className = String(el.className || '').toLowerCase();
                if (/\bcursor-pointer\b/.test(className)) return true;
                return false;
            };
            const resolveClickableTarget = (el) => {
                if (!(el instanceof HTMLElement)) return null;
                if (isClickableElement(el)) return el;
                const closest = el.closest('button, a, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [onclick], input[type="button"], input[type="submit"]');
                return closest instanceof HTMLElement ? closest : null;
            };
            const isFocusableElement = (el) => {
                if (!(el instanceof HTMLElement)) return false;
                if (
                    el instanceof HTMLInputElement
                    || el instanceof HTMLTextAreaElement
                    || el instanceof HTMLSelectElement
                    || el instanceof HTMLButtonElement
                    || el instanceof HTMLAnchorElement
                    || el instanceof HTMLFormElement
                ) {
                    return true;
                }
                if (el.isContentEditable) return true;
                const tabindexRaw = el.getAttribute('tabindex');
                if (tabindexRaw != null) {
                    const n = Number(tabindexRaw);
                    if (Number.isFinite(n) && n >= -1) return true;
                }
                return false;
            };
            const resolvePressTarget = (el, keyName = 'Enter') => {
                if (!(el instanceof HTMLElement)) return null;
                const visibleTarget = visible(el) ? el : null;
                const keyNorm = String(keyName || 'Enter').trim() || 'Enter';
                if (keyNorm === 'Enter') {
                    if (visibleTarget && (
                        visibleTarget instanceof HTMLInputElement
                        || visibleTarget instanceof HTMLTextAreaElement
                        || visibleTarget instanceof HTMLSelectElement
                        || visibleTarget instanceof HTMLFormElement
                        || visibleTarget.isContentEditable
                    )) {
                        return visibleTarget;
                    }
                    const closestForm = el.closest('form');
                    if (closestForm instanceof HTMLFormElement && visible(closestForm)) {
                        return closestForm;
                    }
                    const clickable = resolveClickableTarget(el);
                    if (clickable && visible(clickable)) {
                        return clickable;
                    }
                }
                if (visibleTarget && isFocusableElement(visibleTarget)) {
                    return visibleTarget;
                }
                const clickable = resolveClickableTarget(el);
                if (clickable && visible(clickable)) {
                    return clickable;
                }
                return null;
            };
            const pickVisibleClickable = (el) => {
                if (!(el instanceof HTMLElement)) return null;
                const clickable = resolveClickableTarget(el) || el;
                if (!(clickable instanceof HTMLElement)) return null;
                return visible(clickable) ? clickable : null;
            };
            const pickVisibleClickableAncestor = (el, maxDepth = 8) => {
                if (!(el instanceof HTMLElement)) return null;
                let cur = el;
                let depth = 0;
                while (cur instanceof HTMLElement && depth <= maxDepth) {
                    const picked = pickVisibleClickable(cur);
                    if (picked) return picked;
                    cur = cur.parentElement;
                    depth += 1;
                }
                return null;
            };
            const pickVisibleField = (el) => {
                if (!(el instanceof HTMLElement)) return null;
                return visible(el) ? el : null;
            };
            const queryVisibleBySelector = (selectorRaw, { clickLike = false } = {}) => {
                const sel = rawNorm(selectorRaw);
                if (!sel) return null;
                try {
                    const matches = document.querySelectorAll(sel);
                    for (const node of matches) {
                        if (!(node instanceof HTMLElement)) continue;
                        const picked = clickLike ? pickVisibleClickable(node) : pickVisibleField(node);
                        if (picked) return picked;
                    }
                } catch {
                    return null;
                }
                return null;
            };
            const queryPressBySelector = (selectorRaw, keyName = 'Enter') => {
                const sel = rawNorm(selectorRaw);
                if (!sel) return null;
                try {
                    const matches = document.querySelectorAll(sel);
                    for (const node of matches) {
                        if (!(node instanceof HTMLElement)) continue;
                        const picked = resolvePressTarget(node, keyName);
                        if (picked) return picked;
                    }
                } catch {
                    return null;
                }
                return null;
            };
            const buildActionableSelectorHints = (requestedSelector, locatorMeta) => {
                const hints = [];
                pushUniqueHint(hints, requestedSelector);
                pushUniqueHint(hints, locatorMeta.primarySelector);
                for (const raw of (Array.isArray(locatorMeta.selectorHints) ? locatorMeta.selectorHints : [])) {
                    pushUniqueHint(hints, raw);
                    for (const ancestor of deriveAncestorSelectors(raw)) {
                        pushUniqueHint(hints, ancestor);
                    }
                }
                for (const ancestor of deriveAncestorSelectors(requestedSelector)) {
                    pushUniqueHint(hints, ancestor);
                }
                for (const ancestor of deriveAncestorSelectors(locatorMeta.primarySelector)) {
                    pushUniqueHint(hints, ancestor);
                }
                return hints;
            };
            const iconPathTarget = Boolean(
                (type === 'click' || type === 'press')
                && (
                    isLikelyIconPathSelector(selector)
                    || isLikelyIconPathSelector(locator.primarySelector)
                    || String(locator.tag || '').toLowerCase() === 'path'
                    || String(locator.tag || '').toLowerCase() === 'svg'
                    || String(locator.tag || '').toLowerCase() === 'use'
                    || (Array.isArray(locator.selectorHints) && locator.selectorHints.some((hint) => isLikelyIconPathSelector(hint)))
                )
            );
            const extractTextHint = (sel, textField) => {
                const t = String(textField || '').trim();
                if (t) return t;
                const m = /has-text\s*\(\s*['"]([^'"]+)['"]\s*\)/i.exec(sel);
                if (m) return String(m[1] || '').trim();
                const q = /['"]([^'"]{2,120})['"]/.exec(sel);
                if (q && /has-text|text=/i.test(sel)) return String(q[1] || '').trim();
                return '';
            };
            const visible = (el) => {
                if (!(el instanceof HTMLElement)) return false;
                const r = el.getBoundingClientRect();
                const style = window.getComputedStyle(el);
                return r.width >= 1
                    && r.height >= 1
                    && style.visibility !== 'hidden'
                    && style.display !== 'none';
            };
            const buildSelectorHint = (el) => {
                const tag = String(el.tagName || '').toLowerCase() || 'div';
                const id = rawNorm(el.id || '');
                if (id) return `#${id}`;
                const testId = rawNorm(el.getAttribute('data-testid') || el.getAttribute('data-test') || '');
                if (testId) return `[data-testid="${testId}"]`;
                const name = rawNorm(el.getAttribute('name') || '');
                if (name) return `${tag}[name="${name}"]`;
                const role = rawNorm(el.getAttribute('role') || '');
                const aria = rawNorm(el.getAttribute('aria-label') || '');
                if (role && aria) return `${tag}[role="${role}"][aria-label="${aria}"]`;
                if (aria) return `${tag}[aria-label="${aria}"]`;
                const titleText = rawNorm(el.getAttribute('title') || '');
                if (titleText) return `${tag}[title="${titleText}"]`;
                const href = rawNorm(el.getAttribute('href') || '');
                if (href) return `${tag}[href="${href}"]`;
                return tag;
            };
            const getElementLabel = (el) => {
                const chunks = [
                    rawNorm(el.getAttribute('aria-label') || ''),
                    rawNorm(el.getAttribute('title') || ''),
                    rawNorm(el.getAttribute('placeholder') || ''),
                    rawNorm(el.getAttribute('value') || ''),
                    rawNorm(el.innerText || ''),
                    rawNorm(el.textContent || '')
                ].filter(Boolean);
                return chunks[0] || '';
            };
            const scoreCandidateConfidence = (el, label) => {
                let score = 0.45;
                const tag = String(el.tagName || '').toLowerCase();
                const role = String(el.getAttribute('role') || '').toLowerCase();
                const inputType = String(el.getAttribute('type') || '').toLowerCase();
                if (tag === 'button' || tag === 'a' || tag === 'select' || tag === 'textarea') score += 0.14;
                if (tag === 'input' && inputType && inputType !== 'hidden') score += 0.12;
                if (role === 'button' || role === 'link' || role === 'tab' || role === 'menuitem') score += 0.1;
                if (el.id || el.getAttribute('data-testid') || el.getAttribute('name')) score += 0.1;
                if (inputType === 'submit' || inputType === 'button') score += 0.08;
                if (String(el.getAttribute('href') || '').trim()) score += 0.05;
                if (label && label.length >= 2 && label.length <= 80) score += 0.08;
                return Math.min(0.99, Math.round(score * 100) / 100);
            };
            const getCandidateKind = (el) => {
                const tag = String(el.tagName || '').toLowerCase();
                const role = String(el.getAttribute('role') || '').toLowerCase();
                if (tag === 'input' || tag === 'textarea' || tag === 'select') return 'input';
                if (role === 'tab') return 'tab';
                if (tag === 'a' || role === 'link') return 'link';
                return 'click';
            };
            const collectActionCandidates = () => {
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
                const candidates = [];
                const seen = new Set();
                for (const el of document.querySelectorAll(selectors.join(','))) {
                    if (!(el instanceof HTMLElement) || seen.has(el) || !visible(el)) continue;
                    seen.add(el);
                    const label = getElementLabel(el);
                    if (!label && !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) continue;
                    const rect = el.getBoundingClientRect();
                    candidates.push({
                        candidateId: `cand_${candidates.length + 1}`,
                        kind: getCandidateKind(el),
                        tagName: String(el.tagName || '').toLowerCase(),
                        role: rawNorm(el.getAttribute('role') || ''),
                        label: label.slice(0, 160),
                        labelNorm: norm(label).slice(0, 160),
                        selectorHint: buildSelectorHint(el).slice(0, 240),
                        name: rawNorm(el.getAttribute('name') || '').slice(0, 80),
                        placeholder: rawNorm(el.getAttribute('placeholder') || '').slice(0, 120),
                        href: rawNorm(el.getAttribute('href') || '').slice(0, 240),
                        centerX: Math.round(rect.left + rect.width / 2),
                        centerY: Math.round(rect.top + rect.height / 2),
                        width: Math.round(rect.width),
                        height: Math.round(rect.height),
                        confidence: scoreCandidateConfidence(el, label),
                        element: el
                    });
                    if (candidates.length >= 40) break;
                }
                return candidates;
            };
            /**
             * Controlled React/Vue inputs ignore plain `el.value = x`; the next render/blur restores
             * framework state and clears the field. Use the native value descriptor + input events.
             */
            const setReactFriendlyInputValue = (el, nextText) => {
                const value = String(nextText ?? '');
                if (el instanceof HTMLSelectElement) {
                    el.value = value;
                    try {
                        el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
                    } catch {
                        /* ignore */
                    }
                    el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
                    return true;
                }
                if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return false;
                const tracker = el._valueTracker;
                if (tracker && typeof tracker.setValue === 'function') {
                    tracker.setValue('');
                }
                const proto = el instanceof HTMLTextAreaElement
                    ? window.HTMLTextAreaElement.prototype
                    : window.HTMLInputElement.prototype;
                const desc = Object.getOwnPropertyDescriptor(proto, 'value');
                if (desc && typeof desc.set === 'function') {
                    desc.set.call(el, value);
                } else {
                    el.value = value;
                }
                try {
                    el.dispatchEvent(
                        new InputEvent('input', {
                            bubbles: true,
                            cancelable: true,
                            inputType: 'insertFromPaste',
                            data: value
                        })
                    );
                } catch {
                    el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
                }
                el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
                return true;
            };
            const labelMatchesHint = (el, hintNorm) => {
                if (!hintNorm || hintNorm.length < 2) return false;
                const chunks = [
                    norm(el.getAttribute('aria-label') || ''),
                    norm(el.getAttribute('title') || ''),
                    norm(el.innerText || ''),
                    norm(el.textContent || '')
                ];
                return chunks.some((c) => c && (c === hintNorm || c.includes(hintNorm)));
            };
            const isGenericSelector = (sel) => {
                const s = String(sel || '').trim();
                if (!s) return false;
                if (/[#[.\s,:>]/.test(s)) return false;
                return /^[a-z][a-z0-9-]*$/i.test(s);
            };
            const actionCandidates = collectActionCandidates();
            const candidateSample = actionCandidates.slice(0, 5).map((item) => ({
                candidateId: item.candidateId,
                kind: item.kind,
                label: item.label,
                selectorHint: item.selectorHint,
                confidence: item.confidence,
                centerX: item.centerX,
                centerY: item.centerY
            }));
            const findBestCandidateByTextHint = (hint, expectedKinds = []) => {
                const h = norm(hint);
                if (!h || h.length < 2) return null;
                const allowedKinds = Array.isArray(expectedKinds) && expectedKinds.length > 0
                    ? new Set(expectedKinds)
                    : null;
                const ranked = actionCandidates
                    .filter((item) => !allowedKinds || allowedKinds.has(item.kind))
                    .map((item) => {
                        let score = 0;
                        if (item.labelNorm === h) score += 100;
                        else if (item.labelNorm && item.labelNorm.includes(h)) score += 82;
                        else if (h.length >= 4 && h.includes(item.labelNorm)) score += 74;
                        if (item.selectorHint.toLowerCase().includes(h)) score += 18;
                        if (item.name.toLowerCase().includes(h)) score += 12;
                        if (item.placeholder.toLowerCase().includes(h)) score += 12;
                        score += Math.round((Number(item.confidence) || 0) * 10);
                        return { item, score };
                    })
                    .filter((entry) => entry.score > 0)
                    .sort((a, b) => b.score - a.score);
                if (ranked.length <= 0) return null;
                if (ranked[0].score < 75) return null;
                if (ranked[1] && ranked[1].score >= ranked[0].score - 3) return null;
                return ranked[0].item;
            };
            const findBestCandidateByLocator = (locatorMeta, expectedKinds = []) => {
                if (!locatorMeta || typeof locatorMeta !== 'object') return null;
                const locatorSignals = [
                    locatorMeta.name,
                    locatorMeta.textSnippet,
                    locatorMeta.href,
                    locatorMeta.testId,
                    locatorMeta.ariaLabel,
                    locatorMeta.role,
                    locatorMeta.tag,
                    locatorMeta.title,
                    locatorMeta.placeholder
                ].filter(Boolean);
                if (locatorSignals.length < 1 && (!Array.isArray(locatorMeta.selectorHints) || locatorMeta.selectorHints.length < 1)) {
                    return null;
                }
                const allowedKinds = Array.isArray(expectedKinds) && expectedKinds.length > 0
                    ? new Set(expectedKinds)
                    : null;
                const locatorName = norm(locatorMeta.name || locatorMeta.ariaLabel || '');
                const locatorText = norm(locatorMeta.textSnippet || '');
                const locatorHref = rawNorm(locatorMeta.href || '').toLowerCase();
                const locatorRole = rawNorm(locatorMeta.role || '').toLowerCase();
                const locatorTag = rawNorm(locatorMeta.tag || '').toLowerCase();
                const locatorTitle = norm(locatorMeta.title || '');
                const locatorPlaceholder = norm(locatorMeta.placeholder || '');
                const locatorTestId = rawNorm(locatorMeta.testId || '').toLowerCase();
                const locatorHints = Array.isArray(locatorMeta.selectorHints)
                    ? locatorMeta.selectorHints.map((v) => rawNorm(v).toLowerCase()).filter(Boolean)
                    : [];
                const ranked = actionCandidates
                    .filter((item) => !allowedKinds || allowedKinds.has(item.kind))
                    .map((item) => {
                        let score = 0;
                        const itemLabel = String(item.labelNorm || '').toLowerCase();
                        const itemName = String(item.name || '').toLowerCase();
                        const itemRole = String(item.role || '').toLowerCase();
                        const itemTag = String(item.tagName || '').toLowerCase();
                        const itemHref = String(item.href || '').toLowerCase();
                        const itemSelectorHint = String(item.selectorHint || '').toLowerCase();
                        const itemPlaceholder = String(item.placeholder || '').toLowerCase();
                        if (locatorName) {
                            if (itemLabel === locatorName || itemName === locatorName) score += 90;
                            else if ((itemLabel && itemLabel.includes(locatorName)) || (itemName && itemName.includes(locatorName))) score += 60;
                        }
                        if (locatorText) {
                            if (itemLabel === locatorText) score += 70;
                            else if (itemLabel && itemLabel.includes(locatorText)) score += 44;
                        }
                        if (locatorRole) {
                            if (itemRole === locatorRole) score += 30;
                            else if (itemRole && locatorRole && itemRole.includes(locatorRole)) score += 14;
                        }
                        if (locatorTag) {
                            if (itemTag === locatorTag) score += 22;
                        }
                        if (locatorHref) {
                            if (itemHref === locatorHref) score += 72;
                            else if (itemHref && itemHref.includes(locatorHref)) score += 34;
                        }
                        if (locatorTitle && itemLabel && itemLabel.includes(locatorTitle)) score += 22;
                        if (locatorPlaceholder && itemPlaceholder && itemPlaceholder.includes(locatorPlaceholder)) score += 24;
                        if (locatorTestId && itemSelectorHint.includes(locatorTestId)) score += 54;
                        if (locatorHints.length > 0) {
                            for (const hint of locatorHints) {
                                if (!hint) continue;
                                if (itemSelectorHint === hint) {
                                    score += 42;
                                    break;
                                }
                                if (itemSelectorHint && itemSelectorHint.includes(hint)) {
                                    score += 20;
                                    break;
                                }
                            }
                        }
                        score += Math.round((Number(item.confidence) || 0) * 10);
                        return { item, score };
                    })
                    .filter((entry) => entry.score > 0)
                    .sort((a, b) => b.score - a.score);
                if (ranked.length < 1) return null;
                if (ranked[0].score < 78) return null;
                if (ranked[1] && ranked[1].score >= ranked[0].score - 4) return null;
                return ranked[0].item;
            };
            const findInputFallback = (hint) => {
                const candidate = findBestCandidateByTextHint(hint, ['input']);
                if (candidate?.element) return candidate.element;
                const inputs = actionCandidates.filter((item) => item.kind === 'input');
                for (const item of inputs) {
                    if (item.element instanceof HTMLInputElement || item.element instanceof HTMLTextAreaElement || item.element instanceof HTMLSelectElement) {
                        return item.element;
                    }
                }
                if (document.activeElement && (document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement)) {
                    return document.activeElement;
                }
                return null;
            };
            const buildFailureResult = (error, diagnostics = {}) => ({
                ok: false,
                error,
                observation: String(diagnostics.observation || error || 'action_failed'),
                diagnostics: {
                    requestedCandidateId: candidateId || null,
                    requestedSelector: selector || null,
                    actionType: type || null,
                    locator: {
                        tag: locator.tag || null,
                        role: locator.role || null,
                        name: locator.name || null,
                        textSnippet: locator.textSnippet || null,
                        testId: locator.testId || null,
                        selectorHints: locator.selectorHints || []
                    },
                    availableCandidateCount: actionCandidates.length,
                    candidateSample,
                    ...diagnostics
                }
            });
            const resolveTarget = () => {
                const diagnostics = {
                    requestedCandidateId: candidateId || null,
                    requestedSelector: selector || null,
                    resolution: '',
                    selfHealUsed: false,
                    locatorHintsCount: locator.selectorHints.length,
                    iconPathTarget
                };
                let resolvedTarget = null;
                let resolvedCandidate = null;

                if (candidateId) {
                    const byId = actionCandidates.find((item) => item.candidateId === candidateId) || null;
                    if (byId?.element) {
                        resolvedTarget = byId.element;
                        resolvedCandidate = byId;
                        diagnostics.resolution = 'candidate_id';
                        diagnostics.resolvedCandidateId = byId.candidateId;
                    } else {
                        diagnostics.candidateIdMiss = true;
                    }
                }

                if (!resolvedTarget && selector) {
                    try {
                        resolvedTarget = document.querySelector(selector);
                        if (resolvedTarget instanceof HTMLElement) {
                            diagnostics.resolution = 'selector';
                            if (iconPathTarget) {
                                const originalTarget = resolvedTarget;
                                const clickableTarget = resolveClickableTarget(originalTarget);
                                if (clickableTarget) {
                                    resolvedTarget = clickableTarget;
                                    diagnostics.resolution = clickableTarget === originalTarget ? 'icon_selector' : 'icon_selector_ancestor';
                                    diagnostics.selfHealUsed = true;
                                } else {
                                    resolvedTarget = null;
                                    diagnostics.iconSelectorDeprioritized = true;
                                }
                            }
                        } else {
                            resolvedTarget = null;
                        }
                    } catch {
                        diagnostics.selectorInvalid = true;
                    }
                }

                if (!resolvedTarget && iconPathTarget) {
                    const actionableHints = buildActionableSelectorHints(selector, locator);
                    diagnostics.iconActionableHintCount = actionableHints.length;
                    for (const hintSelector of actionableHints) {
                        try {
                            const byHint = document.querySelector(hintSelector);
                            if (!(byHint instanceof HTMLElement)) continue;
                            const clickableTarget = resolveClickableTarget(byHint);
                            if (!clickableTarget) continue;
                            resolvedTarget = clickableTarget;
                            diagnostics.resolution = 'icon_hint_ancestor';
                            diagnostics.selfHealUsed = true;
                            diagnostics.resolvedSelectorHint = hintSelector;
                            break;
                        } catch {
                            diagnostics.iconHintSelectorInvalid = true;
                        }
                    }
                }

                if (!resolvedTarget && locator.selectorHints.length > 0) {
                    for (const hintSelector of locator.selectorHints) {
                        try {
                            const byHint = document.querySelector(hintSelector);
                            if (byHint instanceof HTMLElement) {
                                if (iconPathTarget) {
                                    const clickableTarget = resolveClickableTarget(byHint);
                                    if (!clickableTarget) continue;
                                    resolvedTarget = clickableTarget;
                                    diagnostics.resolution = 'icon_locator_hint';
                                    diagnostics.selfHealUsed = true;
                                    diagnostics.resolvedSelectorHint = hintSelector;
                                    break;
                                }
                                resolvedTarget = byHint;
                                diagnostics.resolution = 'locator_selector_hint';
                                diagnostics.selfHealUsed = true;
                                diagnostics.resolvedSelectorHint = hintSelector;
                                break;
                            }
                        } catch {
                            diagnostics.locatorSelectorInvalid = true;
                        }
                    }
                }

                const hint = extractTextHint(selector, text)
                    || locator.name
                    || locator.ariaLabel
                    || locator.title
                    || locator.textSnippet;
                diagnostics.hint = hint || null;
                if ((type === 'click' || type === 'press') && hint) {
                    const healed = findBestCandidateByTextHint(hint, ['click', 'link', 'tab']);
                    if (healed?.element) {
                        const currentMatches = resolvedTarget && labelMatchesHint(resolvedTarget, norm(hint));
                        if (!resolvedTarget || isGenericSelector(selector) || !currentMatches) {
                            resolvedTarget = healed.element;
                            resolvedCandidate = healed;
                            diagnostics.resolution = resolvedTarget && currentMatches ? diagnostics.resolution : 'text_heal';
                            diagnostics.selfHealUsed = true;
                            diagnostics.resolvedCandidateId = healed.candidateId;
                        }
                    }
                }
                if (type === 'type' && hint) {
                    const healed = findBestCandidateByTextHint(hint, ['input']);
                    if (healed?.element && !resolvedTarget) {
                        resolvedTarget = healed.element;
                        resolvedCandidate = healed;
                        diagnostics.resolution = 'input_hint_heal';
                        diagnostics.selfHealUsed = true;
                        diagnostics.resolvedCandidateId = healed.candidateId;
                    }
                }
                if (!resolvedTarget && hint) {
                    if (type === 'click') {
                        const healed = findBestCandidateByTextHint(hint, ['click', 'link', 'tab']);
                        if (healed?.element) {
                            resolvedTarget = healed.element;
                            resolvedCandidate = healed;
                            diagnostics.resolution = 'text_fallback';
                            diagnostics.selfHealUsed = true;
                            diagnostics.resolvedCandidateId = healed.candidateId;
                        }
                    }
                    if (type === 'type' && hint.length >= 3) {
                        resolvedTarget = findInputFallback(hint);
                        if (resolvedTarget) {
                            const match = actionCandidates.find((item) => item.element === resolvedTarget) || null;
                            resolvedCandidate = match;
                            diagnostics.resolution = 'input_fallback';
                            diagnostics.selfHealUsed = true;
                            diagnostics.resolvedCandidateId = match?.candidateId || null;
                        }
                    }
                }
                if (!resolvedTarget) {
                    const expectedKinds = type === 'type'
                        ? ['input']
                        : ((type === 'click' || type === 'press') ? ['click', 'link', 'tab'] : []);
                    const locatorMatch = findBestCandidateByLocator(locator, expectedKinds);
                    if (locatorMatch?.element) {
                        resolvedTarget = locatorMatch.element;
                        resolvedCandidate = locatorMatch;
                        diagnostics.resolution = 'locator_match';
                        diagnostics.selfHealUsed = true;
                        diagnostics.resolvedCandidateId = locatorMatch.candidateId;
                    }
                }
                if (!resolvedTarget && !selector && (type === 'click' || type === 'press' || type === 'type')) {
                    resolvedTarget = document.activeElement instanceof HTMLElement ? document.activeElement : null;
                    if (resolvedTarget) diagnostics.resolution = 'active_element';
                }

                diagnostics.resolvedSelectorHint = resolvedCandidate?.selectorHint || null;
                diagnostics.targetLabel = resolvedCandidate?.label || (resolvedTarget ? getElementLabel(resolvedTarget) : '');
                diagnostics.targetTag = resolvedTarget ? String(resolvedTarget.tagName || '').toLowerCase() : null;
                return { target: resolvedTarget, resolvedCandidate, diagnostics };
            };
            let { target, resolvedCandidate, diagnostics } = resolveTarget();
            const recoverPressTarget = () => {
                const bySelector = queryPressBySelector(selector, key);
                if (bySelector) {
                    diagnostics.resolution = 'press_selector_fallback';
                    diagnostics.selfHealUsed = true;
                    return bySelector;
                }
                const actionableHints = buildActionableSelectorHints(selector, locator);
                diagnostics.pressActionableHintCount = actionableHints.length;
                for (const hintSelector of actionableHints) {
                    const byHint = queryPressBySelector(hintSelector, key);
                    if (byHint) {
                        diagnostics.resolution = 'press_ancestor_fallback';
                        diagnostics.selfHealUsed = true;
                        diagnostics.resolvedSelectorHint = hintSelector;
                        return byHint;
                    }
                }
                for (const hintSelector of locator.selectorHints) {
                    const byHint = queryPressBySelector(hintSelector, key);
                    if (byHint) {
                        diagnostics.resolution = 'press_locator_hint_fallback';
                        diagnostics.selfHealUsed = true;
                        diagnostics.resolvedSelectorHint = hintSelector;
                        return byHint;
                    }
                }
                const healedByText = findBestCandidateByTextHint(
                    diagnostics.hint || extractTextHint(selector, text),
                    ['input', 'click', 'link', 'tab']
                );
                if (healedByText?.element) {
                    const pressHealed = resolvePressTarget(healedByText.element, key);
                    if (pressHealed) {
                        resolvedCandidate = healedByText;
                        diagnostics.resolution = 'press_text_fallback';
                        diagnostics.selfHealUsed = true;
                        diagnostics.resolvedCandidateId = healedByText.candidateId;
                        diagnostics.targetLabel = healedByText.label || diagnostics.targetLabel || null;
                        return pressHealed;
                    }
                }
                const healedByLocator = findBestCandidateByLocator(locator, ['input', 'click', 'link', 'tab']);
                if (healedByLocator?.element) {
                    const pressHealed = resolvePressTarget(healedByLocator.element, key);
                    if (pressHealed) {
                        resolvedCandidate = healedByLocator;
                        diagnostics.resolution = 'press_locator_fallback';
                        diagnostics.selfHealUsed = true;
                        diagnostics.resolvedCandidateId = healedByLocator.candidateId;
                        diagnostics.targetLabel = healedByLocator.label || diagnostics.targetLabel || null;
                        return pressHealed;
                    }
                }
                const activeEl = document.activeElement instanceof HTMLElement
                    ? resolvePressTarget(document.activeElement, key)
                    : null;
                if (activeEl) {
                    diagnostics.resolution = 'press_active_element_fallback';
                    diagnostics.selfHealUsed = true;
                    return activeEl;
                }
                if (String(key || '').trim() === 'Enter') {
                    for (const form of document.querySelectorAll('form')) {
                        if (!(form instanceof HTMLFormElement)) continue;
                        if (!visible(form)) continue;
                        diagnostics.resolution = 'press_form_fallback';
                        diagnostics.selfHealUsed = true;
                        return form;
                    }
                    const firstInput = actionCandidates.find(
                        (item) => item.kind === 'input' && item.element instanceof HTMLElement && visible(item.element)
                    );
                    if (firstInput?.element instanceof HTMLElement) {
                        diagnostics.resolution = 'press_input_fallback';
                        diagnostics.selfHealUsed = true;
                        diagnostics.resolvedCandidateId = firstInput.candidateId;
                        diagnostics.targetLabel = firstInput.label || diagnostics.targetLabel || null;
                        return firstInput.element;
                    }
                }
                return null;
            };
            if ((type === 'click' || type === 'type' || type === 'press') && !target) {
                if (type === 'press') {
                    const keyNorm = String(key || '').trim() || 'Enter';
                    const recoveredPressTarget = recoverPressTarget();
                    if (recoveredPressTarget) {
                        target = recoveredPressTarget;
                    } else if (keyNorm === 'Enter') {
                        const globalEnterTarget = document.activeElement instanceof HTMLElement
                            ? document.activeElement
                            : (document.body instanceof HTMLElement ? document.body : document.documentElement);
                        if (globalEnterTarget instanceof HTMLElement) {
                            target = globalEnterTarget;
                            diagnostics.resolution = 'press_global_enter_fallback';
                            diagnostics.selfHealUsed = true;
                            diagnostics.pressNoTargetFallback = true;
                        } else {
                            return buildFailureResult(
                                candidateId ? `candidate_not_found:${candidateId}` : `selector_not_found:${selector || '(empty)'}`,
                                {
                                    resolution: diagnostics.resolution || 'not_found',
                                    hint: diagnostics.hint,
                                    observation: `Unable to resolve ${type} target locally`
                                }
                            );
                        }
                    } else {
                        return buildFailureResult(
                            candidateId ? `candidate_not_found:${candidateId}` : `selector_not_found:${selector || '(empty)'}`,
                            {
                                resolution: diagnostics.resolution || 'not_found',
                                hint: diagnostics.hint,
                                observation: `Unable to resolve ${type} target locally`
                            }
                        );
                    }
                } else {
                    return buildFailureResult(
                        candidateId ? `candidate_not_found:${candidateId}` : `selector_not_found:${selector || '(empty)'}`,
                        {
                            resolution: diagnostics.resolution || 'not_found',
                            hint: diagnostics.hint,
                            observation: `Unable to resolve ${type} target locally`
                        }
                    );
                }
            }
            if (type === 'click') {
                const recoverHiddenClickTarget = () => {
                    const byAncestor = pickVisibleClickableAncestor(clickTarget);
                    if (byAncestor) {
                        diagnostics.resolution = 'selector_parent_visible_fallback';
                        diagnostics.selfHealUsed = true;
                        return byAncestor;
                    }
                    const selectorVisible = queryVisibleBySelector(selector, { clickLike: true });
                    if (selectorVisible) {
                        diagnostics.resolution = 'selector_visible_fallback';
                        diagnostics.selfHealUsed = true;
                        return selectorVisible;
                    }
                    const actionableHints = buildActionableSelectorHints(selector, locator);
                    diagnostics.actionableHintCount = actionableHints.length;
                    for (const hintSelector of actionableHints) {
                        const byHint = queryVisibleBySelector(hintSelector, { clickLike: true });
                        if (byHint) {
                            diagnostics.resolution = 'selector_ancestor_visible_fallback';
                            diagnostics.selfHealUsed = true;
                            diagnostics.resolvedSelectorHint = hintSelector;
                            return byHint;
                        }
                    }
                    for (const hintSelector of locator.selectorHints) {
                        const byHint = queryVisibleBySelector(hintSelector, { clickLike: true });
                        if (byHint) {
                            diagnostics.resolution = 'locator_hint_visible_fallback';
                            diagnostics.selfHealUsed = true;
                            diagnostics.resolvedSelectorHint = hintSelector;
                            return byHint;
                        }
                    }
                    const healedByText = findBestCandidateByTextHint(
                        diagnostics.hint || extractTextHint(selector, text),
                        ['click', 'link', 'tab']
                    );
                    if (healedByText?.element) {
                        const visibleHealed = pickVisibleClickable(healedByText.element);
                        if (visibleHealed) {
                            resolvedCandidate = healedByText;
                            diagnostics.resolution = 'text_visible_fallback';
                            diagnostics.selfHealUsed = true;
                            diagnostics.resolvedCandidateId = healedByText.candidateId;
                            diagnostics.targetLabel = healedByText.label || diagnostics.targetLabel || null;
                            return visibleHealed;
                        }
                    }
                    const healedByLocator = findBestCandidateByLocator(locator, ['click', 'link', 'tab']);
                    if (healedByLocator?.element) {
                        const visibleHealed = pickVisibleClickable(healedByLocator.element);
                        if (visibleHealed) {
                            resolvedCandidate = healedByLocator;
                            diagnostics.resolution = 'locator_visible_fallback';
                            diagnostics.selfHealUsed = true;
                            diagnostics.resolvedCandidateId = healedByLocator.candidateId;
                            diagnostics.targetLabel = healedByLocator.label || diagnostics.targetLabel || null;
                            return visibleHealed;
                        }
                    }
                    return null;
                };

                let clickTarget = target;
                const initialVisibleTarget = pickVisibleClickableAncestor(clickTarget);
                if (initialVisibleTarget && initialVisibleTarget !== clickTarget) {
                    clickTarget = initialVisibleTarget;
                    diagnostics.resolution = 'selector_parent_visible_fallback';
                    diagnostics.selfHealUsed = true;
                }
                const ariaDisabled = String(clickTarget.getAttribute?.('aria-disabled') || '').toLowerCase() === 'true';
                const disabled = Boolean(clickTarget.disabled || ariaDisabled);
                if (disabled) {
                    return buildFailureResult('click_target_disabled', {
                        resolution: diagnostics.resolution || 'disabled_target',
                        resolvedCandidateId: diagnostics.resolvedCandidateId || null,
                        observation: `Resolved click target is disabled: ${diagnostics.targetLabel || diagnostics.resolvedSelectorHint || selector || candidateId || 'unknown'}`
                    });
                }
                applyOperatedPseudoFocus(clickTarget);
                try {
                    clickTarget.scrollIntoView({ block: 'center', inline: 'nearest' });
                } catch {
                    // ignore scroll errors
                }
                let rect = clickTarget.getBoundingClientRect();
                if (rect.width < 1 || rect.height < 1) {
                    const recovered = recoverHiddenClickTarget();
                    if (recovered) {
                        clickTarget = recovered;
                        try {
                            clickTarget.scrollIntoView({ block: 'center', inline: 'nearest' });
                        } catch {
                            // ignore scroll errors
                        }
                        rect = clickTarget.getBoundingClientRect();
                    }
                }
                if (rect.width < 1 || rect.height < 1) {
                    return buildFailureResult('click_target_not_visible', {
                        resolution: diagnostics.resolution || 'not_visible',
                        resolvedCandidateId: diagnostics.resolvedCandidateId || null,
                        targetRect: { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
                        observation: 'Resolved click target is not visible'
                    });
                }
                const cx = rect.left + rect.width / 2;
                const cy = rect.top + rect.height / 2;
                const mouseOpts = { bubbles: true, cancelable: true, view: window, clientX: cx, clientY: cy };
                try {
                    clickTarget.dispatchEvent(new PointerEvent('pointerdown', { ...mouseOpts, pointerId: 1 }));
                    clickTarget.dispatchEvent(new MouseEvent('mousedown', mouseOpts));
                    clickTarget.focus?.();
                    clickTarget.dispatchEvent(new PointerEvent('pointerup', { ...mouseOpts, pointerId: 1 }));
                    clickTarget.dispatchEvent(new MouseEvent('mouseup', mouseOpts));
                    clickTarget.dispatchEvent(new MouseEvent('click', mouseOpts));
                } catch (error) {
                    try {
                        clickTarget.click();
                    } catch {
                        return buildFailureResult(`click_dispatch_failed:${String(error?.message || error || 'unknown')}`, {
                            resolution: diagnostics.resolution || 'dispatch_failed',
                            resolvedCandidateId: diagnostics.resolvedCandidateId || null,
                            targetRect: { x: Math.round(rect.left), y: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) },
                            observation: 'DOM click dispatch failed'
                        });
                    }
                }
                applyOperatedSelectedFocus(clickTarget);
                return {
                    ok: true,
                    observation: `clicked:${diagnostics.resolvedCandidateId || selector || 'text-hint'}`,
                    diagnostics: {
                        resolution: diagnostics.resolution || 'selector',
                        selfHealUsed: diagnostics.selfHealUsed,
                        resolvedCandidateId: diagnostics.resolvedCandidateId || null,
                        resolvedSelectorHint: diagnostics.resolvedSelectorHint || null,
                        targetLabel: diagnostics.targetLabel || null,
                        targetRect: { x: Math.round(rect.left), y: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) },
                        candidateConfidence: resolvedCandidate?.confidence ?? null,
                        clickPoint: { x: Math.round(cx), y: Math.round(cy) }
                    }
                };
            }
            if (type === 'type') {
                const isNativeField =
                    target instanceof HTMLInputElement
                    || target instanceof HTMLTextAreaElement
                    || target instanceof HTMLSelectElement;
                if (isNativeField) {
                    applyOperatedPseudoFocus(target);
                    target.focus();
                    setReactFriendlyInputValue(target, text);
                    applyOperatedSelectedFocus(target);
                    return {
                        ok: true,
                        observation: `typed:${diagnostics.resolvedCandidateId || selector || diagnostics.resolution || 'input'}`,
                        diagnostics: {
                            resolution: diagnostics.resolution || 'selector',
                            selfHealUsed: diagnostics.selfHealUsed,
                            resolvedCandidateId: diagnostics.resolvedCandidateId || null,
                            resolvedSelectorHint: diagnostics.resolvedSelectorHint || null
                        }
                    };
                }
                applyOperatedPseudoFocus(target);
                target.focus();
                document.execCommand('insertText', false, text);
                applyOperatedSelectedFocus(target);
                return {
                    ok: true,
                    observation: `typed_exec:${diagnostics.resolvedCandidateId || selector || diagnostics.resolution || 'input'}`,
                    diagnostics: {
                        resolution: diagnostics.resolution || 'selector',
                        selfHealUsed: diagnostics.selfHealUsed,
                        resolvedCandidateId: diagnostics.resolvedCandidateId || null,
                        resolvedSelectorHint: diagnostics.resolvedSelectorHint || null
                    }
                };
            }
            if (type === 'press') {
                let pressTarget = target;
                if (!(pressTarget instanceof HTMLElement) || !visible(pressTarget)) {
                    const recoveredPressTarget = recoverPressTarget();
                    if (recoveredPressTarget) {
                        pressTarget = recoveredPressTarget;
                    }
                }
                if (!(pressTarget instanceof HTMLElement)) {
                    return buildFailureResult('press_target_not_found', {
                        resolution: diagnostics.resolution || 'not_found',
                        resolvedCandidateId: diagnostics.resolvedCandidateId || null,
                        observation: 'Resolved press target is not available'
                    });
                }
                const keyMap = {
                    Enter: { code: 'Enter', keyCode: 13 },
                    Escape: { code: 'Escape', keyCode: 27 },
                    Tab: { code: 'Tab', keyCode: 9 },
                    ArrowDown: { code: 'ArrowDown', keyCode: 40 },
                    ArrowUp: { code: 'ArrowUp', keyCode: 38 }
                };
                const mapped = keyMap[key] || { code: `Key${key}`, keyCode: 0 };
                const kbBase = {
                    key,
                    code: mapped.code,
                    keyCode: mapped.keyCode,
                    which: mapped.keyCode,
                    bubbles: true,
                    cancelable: true,
                    composed: true,
                    view: window
                };

                applyOperatedPseudoFocus(pressTarget);
                try { pressTarget.focus(); } catch { /* best effort */ }

                const receivedBy = document.activeElement?.tagName || 'UNKNOWN';
                const actualTarget = document.activeElement || pressTarget;

                actualTarget.dispatchEvent(new KeyboardEvent('keydown', kbBase));
                if (key === 'Enter') {
                    actualTarget.dispatchEvent(new KeyboardEvent('keypress', kbBase));
                }
                actualTarget.dispatchEvent(new KeyboardEvent('keyup', kbBase));

                if (key === 'Enter' && actualTarget instanceof HTMLFormElement) {
                    try { actualTarget.requestSubmit(); } catch { /* not all forms support */ }
                }
                if (actualTarget instanceof HTMLElement) {
                    applyOperatedSelectedFocus(actualTarget);
                } else {
                    applyOperatedSelectedFocus(pressTarget);
                }

                return {
                    ok: true,
                    observation: `pressed:${key}`,
                    diagnostics: {
                        resolution: diagnostics.resolution || 'selector',
                        selfHealUsed: diagnostics.selfHealUsed,
                        resolvedCandidateId: diagnostics.resolvedCandidateId || null,
                        resolvedSelectorHint: diagnostics.resolvedSelectorHint || null,
                        receivedBy,
                        activeElementTag: document.activeElement?.tagName || null,
                        selectorUsed: selector || null,
                        targetLabel: diagnostics.targetLabel || null
                    }
                };
            }
            if (type === 'scroll') {
                window.scrollBy({ top: direction * amount, left: 0, behavior: 'smooth' });
                return { ok: true, observation: `scrolled:${direction > 0 ? 'down' : 'up'}:${amount}` };
            }
            return { ok: false, error: `unsupported_action:${type}` };
        },
        args: [action]
    });
    return result || { ok: false, error: 'action_execution_failed' };
};

export const clearOperatedFocusArtifactsInTab = async (tabId) => {
    const safeTabId = Number(tabId);
    if (!Number.isFinite(safeTabId) || safeTabId <= 0) return;
    try {
        await chrome.scripting.executeScript({
            target: { tabId: safeTabId },
            world: 'MAIN',
            func: () => {
                const markerAttr = 'data-dsphere-operated-focus';
                const selectedAttr = 'data-selected';
                const pseudoAttr = 'data-pseudo-select';
                const labelId = 'dsphere-operated-focus-label';
                const marked = document.querySelectorAll(`[${markerAttr}="1"]`);
                for (const node of marked) {
                    if (!(node instanceof HTMLElement)) continue;
                    node.removeAttribute(selectedAttr);
                    node.removeAttribute(pseudoAttr);
                    node.removeAttribute(markerAttr);
                }
                const label = document.getElementById(labelId);
                if (label instanceof HTMLElement) {
                    label.remove();
                }
            }
        });
    } catch {
        // Best-effort cleanup only.
    }
};
