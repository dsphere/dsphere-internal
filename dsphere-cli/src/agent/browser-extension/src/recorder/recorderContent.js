/* global chrome */
/**
 * Captures high-level DOM interactions for workflow recording (http/https pages only).
 * Does not record password field values.
 */

let recordingActive = false;
let sessionId = '';
let historyHooked = false;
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

const formatOperatedSelectorLabel = (node) => {
    if (!(node instanceof HTMLElement)) return '';
    const tag = String(node.tagName || '').toLowerCase() || 'element';
    const id = String(node.id || '').trim();
    if (id) return `<${tag}>#${cssEscape(id)}`;
    const classes = Array.from(node.classList || []).filter(Boolean).slice(0, 12);
    if (classes.length > 0) {
        return `<${tag}>.${classes.map((c) => cssEscape(c)).join('.')}`;
    }
    const fallback = buildSelector(node);
    return fallback ? `<${tag}>.${fallback}` : `<${tag}>`;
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

const sendAction = (payload) => {
    if (!recordingActive) return;
    try {
        chrome.runtime.sendMessage({
            type: 'workflowRecorder.pageAction',
            payload: { ...payload, pageSessionId: sessionId }
        });
    } catch {
        /* ignore */
    }
};

const truncate = (s, max) => {
    const t = String(s || '').replace(/\s+/g, ' ').trim();
    if (t.length <= max) return t;
    return `${t.slice(0, max)}…`;
};

const cssEscape = (id) => {
    if (typeof CSS !== 'undefined' && CSS.escape) return CSS.escape(id);
    return String(id).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
};

const attrEscape = (value) => String(value || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');

const pushUnique = (arr, value, maxItems = 8, maxLen = 240) => {
    const v = String(value || '').trim();
    if (!v || v.length > maxLen) return;
    if (arr.includes(v)) return;
    if (arr.length >= maxItems) return;
    arr.push(v);
};

const buildSelector = (el) => {
    if (!el || el.nodeType !== 1) return '';
    if (el.id) return `#${cssEscape(el.id)}`;
    const parts = [];
    let node = el;
    let depth = 0;
    while (node && node.nodeType === 1 && depth < 6) {
        const tag = String(node.tagName || '').toLowerCase() || 'node';
        let part = tag;
        if (node.classList && node.classList.length > 0) {
            const cls = Array.from(node.classList)
                .slice(0, 2)
                .map((c) => `.${cssEscape(c)}`)
                .join('');
            part += cls;
        }
        const parent = node.parentElement;
        if (parent) {
            const same = Array.from(parent.children).filter((c) => c.tagName === node.tagName);
            if (same.length > 1) {
                const idx = same.indexOf(node) + 1;
                part += `:nth-of-type(${idx})`;
            }
        }
        parts.unshift(part);
        node = parent;
        depth += 1;
        if (node && node.id) {
            parts.unshift(`#${cssEscape(node.id)}`);
            break;
        }
    }
    return parts.join(' > ');
};

const buildSelectorFragments = (selector) => {
    const raw = String(selector || '').trim();
    if (!raw) return [];
    const parts = raw.split('>').map((s) => s.trim()).filter(Boolean);
    if (parts.length < 1) return [];
    const sanitizePart = (part) => String(part || '').replace(/:nth-of-type\(\d+\)/g, '').trim();
    const out = [];
    const tail1 = sanitizePart(parts[parts.length - 1]);
    const tail2 = parts.length >= 2
        ? `${sanitizePart(parts[parts.length - 2])} > ${sanitizePart(parts[parts.length - 1])}`.trim()
        : '';
    const tail3 = parts.length >= 3
        ? `${sanitizePart(parts[parts.length - 3])} > ${sanitizePart(parts[parts.length - 2])} > ${sanitizePart(parts[parts.length - 1])}`.trim()
        : '';
    pushUnique(out, tail1, 6);
    pushUnique(out, tail2, 6);
    pushUnique(out, tail3, 6);
    return out;
};

const buildSelectorHints = (el, selector) => {
    if (!el || el.nodeType !== 1) return [];
    const tag = String(el.tagName || '').toLowerCase() || 'div';
    const hints = [];

    const id = truncate(el.getAttribute?.('id') || '', 80);
    const testId = truncate(el.getAttribute?.('data-testid') || el.getAttribute?.('data-test') || '', 120);
    const role = truncate(el.getAttribute?.('role') || '', 40);
    const name = truncate(el.getAttribute?.('name') || '', 80);
    const ariaLabel = truncate(el.getAttribute?.('aria-label') || '', 120);
    const title = truncate(el.getAttribute?.('title') || '', 120);
    const href = truncate(el.getAttribute?.('href') || '', 200);
    const placeholder = truncate(el.getAttribute?.('placeholder') || '', 120);

    if (id) {
        pushUnique(hints, `#${cssEscape(id)}`);
        pushUnique(hints, `${tag}#${cssEscape(id)}`);
    }
    if (testId) {
        const esc = attrEscape(testId);
        pushUnique(hints, `[data-testid="${esc}"]`);
        pushUnique(hints, `${tag}[data-testid="${esc}"]`);
        pushUnique(hints, `[data-test="${esc}"]`);
        pushUnique(hints, `${tag}[data-test="${esc}"]`);
    }
    if (name) {
        const esc = attrEscape(name);
        pushUnique(hints, `${tag}[name="${esc}"]`);
        pushUnique(hints, `[name="${esc}"]`);
    }
    if (ariaLabel) {
        const esc = attrEscape(ariaLabel);
        pushUnique(hints, `${tag}[aria-label="${esc}"]`);
        pushUnique(hints, `[aria-label="${esc}"]`);
    }
    if (role) {
        const esc = attrEscape(role);
        pushUnique(hints, `${tag}[role="${esc}"]`);
        pushUnique(hints, `[role="${esc}"]`);
    }
    if (title) {
        const esc = attrEscape(title);
        pushUnique(hints, `${tag}[title="${esc}"]`);
        pushUnique(hints, `[title="${esc}"]`);
    }
    if (placeholder) {
        const esc = attrEscape(placeholder);
        pushUnique(hints, `${tag}[placeholder="${esc}"]`);
        pushUnique(hints, `[placeholder="${esc}"]`);
    }
    if (href) {
        const esc = attrEscape(href);
        pushUnique(hints, `${tag}[href="${esc}"]`);
    }

    for (const fragment of buildSelectorFragments(selector)) {
        pushUnique(hints, fragment);
    }
    return hints;
};

const elementMeta = (el) => {
    if (!el || el.nodeType !== 1) {
        return { tag: '', selector: '', textSnippet: '', role: '' };
    }
    const tag = String(el.tagName || '').toLowerCase();
    const role = el.getAttribute?.('role') || '';
    const textSnippet = truncate(el.innerText || el.textContent || '', 120);
    const selector = buildSelector(el);
    const name = truncate(el.getAttribute?.('name') || el.getAttribute?.('aria-label') || '', 80);
    const href = tag === 'a' ? truncate(el.getAttribute?.('href') || '', 200) : '';
    const locator = {
        version: 1,
        primarySelector: selector,
        selectorHints: buildSelectorHints(el, selector),
        tag,
        role: truncate(role, 40),
        name,
        textSnippet,
        href,
        testId: truncate(el.getAttribute?.('data-testid') || el.getAttribute?.('data-test') || '', 120),
        ariaLabel: truncate(el.getAttribute?.('aria-label') || '', 120),
        title: truncate(el.getAttribute?.('title') || '', 120),
        placeholder: truncate(el.getAttribute?.('placeholder') || '', 120)
    };
    return {
        tag,
        selector,
        textSnippet,
        role,
        name,
        href,
        locator
    };
};

const onClickCapture = (ev) => {
    if (!recordingActive) return;
    const t = ev.target;
    if (!t || t.nodeType !== 1) return;
    if (t.closest?.('[data-dsphere-ignore-recorder="1"]')) return;
    if (t instanceof HTMLElement) {
        applyOperatedSelectedFocus(t);
    }
    const meta = elementMeta(t);
    sendAction({
        commandName: 'browser.workflow.click',
        intentKey: 'click',
        payload: {
            type: 'click',
            url: truncate(window.location.href, 2000),
            title: truncate(document.title, 200),
            ...meta,
            button: ev.button,
            ctrlKey: ev.ctrlKey,
            shiftKey: ev.shiftKey,
            metaKey: ev.metaKey
        }
    });
};

const onHoverCapture = (ev) => {
    if (!recordingActive) return;
    const t = ev.target;
    if (!t || t.nodeType !== 1) return;
    if (t.closest?.('[data-dsphere-ignore-recorder="1"]')) return;
    if (t instanceof HTMLElement) {
        applyOperatedPseudoFocus(t);
    }
};

let inputDebounce = null;
const flushInput = (el) => {
    if (!recordingActive || !el || el.nodeType !== 1) return;
    if (el instanceof HTMLElement) {
        applyOperatedSelectedFocus(el);
    }
    const type = String(el.type || '').toLowerCase();
    if (type === 'password') {
        sendAction({
            commandName: 'browser.workflow.input',
            intentKey: 'input_password',
            payload: {
                type: 'input',
                inputKind: 'password',
                url: truncate(window.location.href, 2000),
                ...elementMeta(el),
                valueLength: el.value ? String(el.value).length : 0
            }
        });
        return;
    }
    const raw = el.value != null ? String(el.value) : '';
    sendAction({
        commandName: 'browser.workflow.input',
        intentKey: 'input_text',
        payload: {
            type: 'input',
            inputKind: type || 'text',
            url: truncate(window.location.href, 2000),
            title: truncate(document.title, 200),
            ...elementMeta(el),
            valueLength: raw.length,
            valuePreview: truncate(raw, 80),
            value: truncate(raw, 500)
        }
    });
};

const onInput = (ev) => {
    if (!recordingActive) return;
    const el = ev.target;
    if (!el || el.nodeType !== 1) return;
    const tag = String(el.tagName || '').toLowerCase();
    if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') return;
    clearTimeout(inputDebounce);
    inputDebounce = setTimeout(() => flushInput(el), 600);
};

const onChange = (ev) => {
    if (!recordingActive) return;
    const el = ev.target;
    if (!el || el.nodeType !== 1) return;
    if (el instanceof HTMLElement) {
        applyOperatedSelectedFocus(el);
    }
    const tag = String(el.tagName || '').toLowerCase();
    if (tag === 'select') {
        const opt = el.options?.[el.selectedIndex];
        sendAction({
            commandName: 'browser.workflow.change',
            intentKey: 'select_change',
            payload: {
                type: 'change',
                changeKind: 'select',
                url: truncate(window.location.href, 2000),
                title: truncate(document.title, 200),
                ...elementMeta(el),
                selectedText: truncate(opt?.text || '', 120)
            }
        });
        return;
    }
    if (tag === 'input') {
        const type = String(el.type || '').toLowerCase();
        if (type === 'checkbox' || type === 'radio') {
            sendAction({
                commandName: 'browser.workflow.change',
                intentKey: 'toggle',
                payload: {
                    type: 'change',
                    changeKind: type,
                    url: truncate(window.location.href, 2000),
                    title: truncate(document.title, 200),
                    ...elementMeta(el),
                    checked: Boolean(el.checked)
                }
            });
        }
    }
};

const onSubmit = (ev) => {
    if (!recordingActive) return;
    const form = ev.target;
    if (!form || form.nodeType !== 1 || String(form.tagName || '').toLowerCase() !== 'form') return;
    if (form instanceof HTMLElement) {
        applyOperatedSelectedFocus(form);
    }
    sendAction({
        commandName: 'browser.workflow.submit',
        intentKey: 'form_submit',
        payload: {
            type: 'submit',
            url: truncate(window.location.href, 2000),
            title: truncate(document.title, 200),
            ...elementMeta(form),
            method: String(form.getAttribute('method') || 'get').toLowerCase(),
            action: truncate(form.getAttribute('action') || '', 500)
        }
    });
};

const hookHistory = () => {
    if (historyHooked) return;
    historyHooked = true;
    const wrap = (fnName) => {
        const orig = history[fnName];
        if (typeof orig !== 'function') return;
        history[fnName] = function patched(...args) {
            const ret = orig.apply(this, args);
            if (recordingActive) {
                sendAction({
                    commandName: 'browser.workflow.spa_navigation',
                    intentKey: 'history',
                    payload: {
                        type: 'spa_navigation',
                        method: fnName,
                        url: truncate(window.location.href, 2000),
                        title: truncate(document.title, 200)
                    }
                });
            }
            return ret;
        };
    };
    wrap('pushState');
    wrap('replaceState');
};

let listenersBound = false;
const bindListeners = () => {
    if (listenersBound) return;
    listenersBound = true;
    ensureOperatedFocusStyle();
    document.addEventListener('mouseover', onHoverCapture, true);
    document.addEventListener('click', onClickCapture, true);
    document.addEventListener('input', onInput, true);
    document.addEventListener('change', onChange, true);
    document.addEventListener('submit', onSubmit, true);
    hookHistory();
};

const unbindListeners = () => {
    if (!listenersBound) return;
    listenersBound = false;
    document.removeEventListener('mouseover', onHoverCapture, true);
    document.removeEventListener('click', onClickCapture, true);
    document.removeEventListener('input', onInput, true);
    document.removeEventListener('change', onChange, true);
    document.removeEventListener('submit', onSubmit, true);
    clearOperatedFocus();
};

const applyState = (msg) => {
    const active = Boolean(msg?.active);
    sessionId = String(msg?.sessionId || '');
    recordingActive = active;
    if (active) {
        bindListeners();
    } else {
        unbindListeners();
    }
};

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'workflowRecorder.state') {
        applyState(message);
        sendResponse({ ok: true });
        return true;
    }
    return false;
});

void chrome.runtime.sendMessage({ type: 'workflowRecorder.queryState' }, (res) => {
    if (chrome.runtime.lastError) return;
    if (res?.ok && res.data?.active) {
        applyState({
            active: true,
            sessionId: res.data.sessionId,
            taskDescription: res.data.taskDescription
        });
    }
});
