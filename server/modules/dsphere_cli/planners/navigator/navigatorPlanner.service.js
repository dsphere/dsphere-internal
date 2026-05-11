/**
 * Browser Navigator AI Planner — Plan + Verify handlers.
 *
 * Plan ("Thinker"): high-reasoning model analyzes page DOM + screenshot + goal → next action.
 * Verify ("Eyes"): vision model compares before/after screenshots → confirms action succeeded.
 *
 * Both use the configured Browser Planner model (dsphere_cli_extension_plan_step).
 */
import crypto from 'crypto';
import { getAiModelForModule, getAllActiveAiModels, getActiveAiModel, callAiModel, callAiModelStream } from '../../../../utils/aiModelHelper.js';
import { requireTenantId } from '../../../../utils/tenantScope.js';
import { parseJsonObjectFromText } from '../../shared/dspherecli.shared.js';
import logger from '../../../../utils/logger.js';

// ── Server-side navigator plan cache ─────────────────────────

const NAV_PLAN_CACHE_MAX = 300;
const NAV_PLAN_CACHE_TTL_MS = 5 * 60 * 1000;
const navigatorPlanCache = new Map();

const buildNavPlanCacheKey = (url, target, domHtml, actionCandidates = []) => {
    const skeleton = String(domHtml || '').replace(/>([^<]*)</g, '><').slice(0, 50_000);
    const candidateDigest = Array.isArray(actionCandidates)
        ? actionCandidates
            .slice(0, 20)
            .map((item) => [
                String(item?.candidateId || '').trim(),
                String(item?.kind || '').trim(),
                String(item?.label || '').trim().toLowerCase(),
                String(item?.selectorHint || '').trim().toLowerCase()
            ].join(':'))
            .join('|')
        : '';
    const raw = [String(url || '').trim().toLowerCase(), String(target || '').trim().toLowerCase(), skeleton, candidateDigest].join('|');
    return crypto.createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 32);
};

const getNavPlanCacheHit = (key) => {
    const entry = navigatorPlanCache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.cachedAt > NAV_PLAN_CACHE_TTL_MS) {
        navigatorPlanCache.delete(key);
        return null;
    }
    entry.lastHitAt = Date.now();
    return entry.value;
};

const setNavPlanCache = (key, value) => {
    if (navigatorPlanCache.size >= NAV_PLAN_CACHE_MAX) {
        let oldest = null;
        let oldestKey = null;
        for (const [k, v] of navigatorPlanCache) {
            if (!oldest || v.lastHitAt < oldest.lastHitAt) {
                oldest = v;
                oldestKey = k;
            }
        }
        if (oldestKey) navigatorPlanCache.delete(oldestKey);
    }
    navigatorPlanCache.set(key, { value, cachedAt: Date.now(), lastHitAt: Date.now() });
};

export const invalidateNavigatorPlanCache = (key) => {
    if (key) navigatorPlanCache.delete(key);
};

// ── Prompt caching helpers ────────────────────────────────────

const buildSystemMessages = (stableContent, dynamicContent, model) => {
    const supportsCache = Boolean(
        model?.provider === 'anthropic'
        || model?.provider === 'openai'
        || model?.promptCacheSupported
    );
    if (supportsCache && dynamicContent) {
        return [
            { role: 'system', content: stableContent, ...(model?.provider === 'anthropic' ? { cache_control: { type: 'ephemeral' } } : {}) },
            { role: 'system', content: dynamicContent }
        ];
    }
    const combined = dynamicContent ? `${stableContent}\n\n${dynamicContent}` : stableContent;
    return [{ role: 'system', content: combined }];
};

// ── Lightweight server-side DOM pruning ───────────────────────

const SERVER_DOM_MAX_BYTES = 80_000;

const pruneForNavigatorServer = (html) => {
    let s = String(html || '');
    if (!s) return s;
    s = s.replace(/<script[\s\S]*?<\/script>/gi, '');
    s = s.replace(/<style[\s\S]*?<\/style>/gi, '');
    s = s.replace(/<noscript[\s\S]*?<\/noscript>/gi, '');
    s = s.replace(/<svg[\s\S]*?<\/svg>/gi, '');
    s = s.replace(/<iframe[\s\S]*?<\/iframe>/gi, '');
    s = s.replace(/\s(data-[a-z0-9-]+)="[^"]*"/gi, '');
    s = s.replace(/\sstyle="[^"]*"/gi, '');
    s = s.replace(/\s(on[a-z]+)="[^"]*"/gi, '');
    s = s.replace(/\s+/g, ' ');
    if (Buffer.byteLength(s, 'utf8') > SERVER_DOM_MAX_BYTES) {
        s = s.slice(0, SERVER_DOM_MAX_BYTES);
    }
    return s;
};

const normalizeNavigatorActionCandidates = (rawCandidates) => {
    if (!Array.isArray(rawCandidates)) return [];
    return rawCandidates
        .slice(0, 40)
        .map((item, index) => ({
            candidateId: String(item?.candidateId || `cand_${index + 1}`).trim(),
            kind: String(item?.kind || '').trim(),
            tagName: String(item?.tagName || '').trim(),
            role: String(item?.role || '').trim(),
            label: String(item?.label || '').trim().slice(0, 160),
            selectorHint: String(item?.selectorHint || '').trim().slice(0, 240),
            name: String(item?.name || '').trim().slice(0, 80),
            placeholder: String(item?.placeholder || '').trim().slice(0, 120),
            href: String(item?.href || '').trim().slice(0, 240),
            centerX: Number(item?.centerX) || 0,
            centerY: Number(item?.centerY) || 0,
            width: Number(item?.width) || 0,
            height: Number(item?.height) || 0,
            confidence: Math.max(0, Math.min(1, Number(item?.confidence) || 0))
        }))
        .filter((item) => item.candidateId && (item.label || item.selectorHint));
};

// ── Model resolution ──────────────────────────────────────────

const resolveDsphereCliPlannerModel = async (endpointModuleKey, tenantId) => {
    const viaDefault = async () => {
        const { model } = await getAiModelForModule(
            'dsphere_cli_default',
            () => getActiveAiModel('dsphere_cli', tenantId),
            'dsphere_cli',
            tenantId
        );
        return model;
    };
    const { model } = await getAiModelForModule(endpointModuleKey, viaDefault, 'dsphere_cli', tenantId);
    return model;
};

const SIMPLE_STEP_COMPLEXITY_THRESHOLD = 30;

const classifyStepComplexity = (pageContext, history) => {
    let score = 0;
    const domHtml = String(pageContext?.domHtml || '');
    const domLen = domHtml.length;
    if (domLen > 200_000) score += 20;
    else if (domLen > 50_000) score += 10;
    else score += 5;

    const formCount = (domHtml.match(/<form[\s>]/gi) || []).length;
    const inputCount = (domHtml.match(/<input[\s>]/gi) || []).length;
    if (formCount >= 2 || inputCount >= 5) score += 15;
    else if (formCount >= 1 || inputCount >= 2) score += 8;

    const histLen = Array.isArray(history) ? history.length : 0;
    if (histLen > 10) score += 10;
    else if (histLen > 5) score += 5;

    return score;
};

const resolveNavigatorModel = async (_shouldUseVision = false, tenantId) => {
    const activeModels = await getAllActiveAiModels(tenantId);
    if (!Array.isArray(activeModels) || activeModels.length <= 0) {
        throw new Error('No active AI model is configured.');
    }

    let model = await resolveDsphereCliPlannerModel('dsphere_cli_extension_plan_step', tenantId);
    if (!model) {
        model = activeModels[0];
    }
    if (!model) throw new Error('No active AI model is configured.');

    return model;
};

const isImageUrlContentUnsupportedError = (error) => {
    const message = String(error?.message || '').toLowerCase();
    if (!message) return false;
    return (
        message.includes('unknown variant `image_url`')
        || message.includes("unknown variant 'image_url'")
        || (message.includes('image_url') && message.includes('expected `text`'))
        || (message.includes('image_url') && message.includes('expected text'))
    );
};

// ── Plan step system prompt (split for provider-level prompt caching) ──

const PLAN_SYSTEM_PROMPT_STABLE = [
    'You are DSphere Browser Navigator — an AI agent that navigates web pages to reach a target page.',
    'You receive the current page\'s DOM (HTML or compiled markdown), a screenshot, the user\'s target description, and navigation history.',
    '',
    'Your ONLY job is to determine whether the current page IS the target, or to decide the next navigation action to reach it.',
    '',
    'Return strict JSON only with this schema:',
    '{',
    '  "arrived": boolean,        // true if the current page matches the target description',
    '  "confidence": number,      // 0.0-1.0 how sure you are about arrival or action choice',
    '  "nextAction": {            // required when arrived=false',
    '    "type": "click"|"goto"|"scroll"|"wait"|"type"|"press"|"upload_file"|"computer_action"|"click_xy",',
    '    "candidateId": "preferred grounded target id from pageContext.actionCandidates for click/type/press",',
    '    "selector": "CSS selector (for click/type/press/upload_file — for press, targets the element to focus before dispatch)",',
    '    "url": "full URL (for goto)",',
    '    "text": "text to type (for type)",',
    '    "key": "key name (for press, e.g. Enter/Escape/Tab)",',
    '    "direction": "up"|"down" (for scroll),',
    '    "amount": number (pixels for scroll),',
    '    "x": number (CSS pixel X for click_xy, usually from actionCandidates.centerX),',
    '    "y": number (CSS pixel Y for click_xy, usually from actionCandidates.centerY),',
    '    "filePath": "absolute OS file path (for upload_file)",',
    '    "goal": "natural-language goal (for computer_action)"',
    '  },',
    '  "actionSequence": [{ "type": "...", "candidateId": "...", "selector": "...", "text": "..." }, ...],  // Optional: when confidence > 0.85 and next 2-3 actions are predictable (e.g. form fill), return an action sequence instead of a single nextAction',
    '  "category": "navigation"|"filter",  // classify the action for replay caching',
    '  "expectedOutcome": string,  // describe what should happen after the action (used by Verifier)',
    '  "reason": string            // your reasoning for this decision',
    '}',
    '',
    'DOM content:',
    '- The domHtml you receive is an interaction-optimized view of the page.',
    '- It preserves all interactive elements: <header>, <nav>, <footer>, <button>, <input>, <select>, <option>, <textarea>, <a>, <form>, and elements with role="button|link|tab|menuitem|search".',
    '- Large content blocks and data tables have been stripped to reduce noise — focus on interactive elements.',
    '- For "type" actions: look for <input>, <textarea> elements. Check placeholder, aria-label, name, title attributes to identify the right field.',
    '- For "click" actions: look for <button>, <a>, clickable <div>, [role="button"] elements with relevant text or aria-labels.',
    '- For dropdown selections: look for <select> elements with <option> children — the full option list is preserved.',
    '- Pagination controls are often in <nav> or <footer> — look there for page links and "next"/"previous" buttons.',
    '- pageContext.actionCandidates lists grounded interactive targets extracted directly from the live DOM. Prefer candidateId from that list for click/type/press actions.',
    '- Use selectorHint from actionCandidates only as fallback context. Do not invent a brand-new selector when a matching candidateId is already present.',
    '- Each action candidate includes centerX/centerY CSS coordinates. Use "click_xy" only as a last resort when a high-confidence candidate is visible but target resolution may still be brittle.',
    '',
    'Search submission strategy:',
    '- After typing text into a search input, prefer "press" with key "Enter" to submit — most search bars respond to Enter.',
    '- When using "press" with key "Enter", include the "candidateId" when available, otherwise include the "selector" field pointing to the search input you just typed into (e.g. "input[name=q]", "#search-input"). This ensures focus is on the correct element before the key is dispatched.',
    '- Only use "click" on a submit/search button if you can see an explicit <button> or [role="button"] element with a search-related label in the DOM.',
    '- NEVER guess a CSS selector for a search/submit button that is not visible in the DOM — use "press" Enter instead.'
].join('\n');

const PLAN_SYSTEM_PROMPT_DYNAMIC = [
    'Rules:',
    '- Analyze the page structure: navigation menus, breadcrumbs, sidebar links, tabs, footer links.',
    '- Prefer navigation menus and top-level links over deep body links.',
    '- When a targetPattern (URL pattern) is provided, use it as a strong signal for arrival detection.',
    '- NEVER revisit a URL already in the history — choose a different path.',
    '- If you see the target content, set arrived=true with high confidence.',
    '- Prefer "goto" with a full URL when you can see the target link href in the DOM.',
    '- Prefer "click" with candidateId for interactive elements (tabs, buttons, menu items). Include selector only when candidateId is unavailable.',
    '- Use "scroll" only when the page content is cut off and you need to see more.',
    '- Always provide a descriptive "expectedOutcome" so the Verifier knows what to check.',
    '- If the page appears to be a dead end with no path to the target, set arrived=false with low confidence and explain in reason.',
    '- Keep navigation paths as short as possible.',
    '- Use "upload_file" when you see an <input type="file"> element or a button that triggers a native file picker dialog. Provide the CSS selector and the absolute OS file path from the user\'s goal.',
    '- Use "computer_action" ONLY when the required interaction is outside the browser DOM (native OS dialogs, permission prompts, system authentication). Describe the goal clearly in "goal". Do NOT use this for normal in-page interactions.',
    '- If actionCandidates contains a clear label match, return that candidateId instead of a guessed selector.',
    '- Only use "click_xy" when actionCandidates shows a high-confidence visible target but selector/candidate targeting is still likely brittle. Reuse the provided centerX/centerY instead of guessing coordinates.',
    '',
    'Category classification (required when arrived=false):',
    '- "navigation": structural page traversal — goto, click on nav menus/sidebar links/breadcrumbs/tabs, scroll, wait, press (Escape/Tab).',
    '- "filter": content-dependent interaction that selects or matches specific content:',
    '  - type (search/filter text input)',
    '  - click on a specific named item in a list/table/card (e.g. clicking a row or card matching a particular name like "2026 春节")',
    '  - click on dropdown options, filter chips, search results, or menu-select items',
    '  - press Enter to submit a search',
    '  Rule of thumb: if the click target is identified by its TEXT CONTENT rather than its STRUCTURAL ROLE (nav link, sidebar item, tab), it is "filter".'
].join('\n');

const _PLAN_SYSTEM_PROMPT = `${PLAN_SYSTEM_PROMPT_STABLE}\n\n${PLAN_SYSTEM_PROMPT_DYNAMIC}`;

// ── Verify step system prompt ─────────────────────────────────

const VERIFY_SYSTEM_PROMPT_STABLE = [
    'You are DSphere Navigator Verifier — a vision agent that confirms whether a browser action succeeded.',
    'You receive before and after screenshots of a web page, the action that was taken, and the expected outcome.',
    '',
    'Your job is to compare the screenshots and determine if the page changed as expected.',
    '',
    'Return strict JSON only with this schema:',
    '{',
    '  "verified": boolean,       // true if the page changed as described in expectedOutcome',
    '  "observation": string,     // describe what you see in the after-screenshot',
    '  "failureReason": string    // only when verified=false: why the action failed',
    '}'
].join('\n');

const VERIFY_SYSTEM_PROMPT_DYNAMIC = [
    'Rules:',
    '- Compare the two screenshots visually — did the page content change?',
    '- Check if the after-state matches the expectedOutcome description.',
    '- If networkSummary is provided, use it as additional evidence for API-triggered changes (especially when visual change is subtle).',
    '- If the page looks the same (no visual change), set verified=false with failureReason "page_unchanged".',
    '- If a modal/popup/overlay appeared instead of navigation, set verified=false and describe it.',
    '- If the page changed but not as expected, set verified=false and describe what happened.',
    '- If the page loaded a new view matching the expected outcome, set verified=true.',
    '- Be tolerant of minor visual differences (loading spinners, slight layout shifts).',
    '- Focus on meaningful content changes, not cosmetic differences.'
].join('\n');

// ── Plan step handler ─────────────────────────────────────────

export const planNavigatorStep = async (payload = {}, tenantId) => {
    const tid = requireTenantId(tenantId, 'planNavigatorStep');
    const target = String(payload?.target || '').trim();
    if (!target) throw new Error('target is required');

    const targetPattern = String(payload?.targetPattern || '').trim();
    const pageContext = payload?.pageContext && typeof payload.pageContext === 'object' ? payload.pageContext : {};
    const history = Array.isArray(payload?.history) ? payload.history.slice(-20) : [];
    const imageInput = payload?.imageInput && typeof payload.imageInput === 'object' ? payload.imageInput : null;
    const useVision = Boolean(payload?.useVision);
    const imageBase64 = String(imageInput?.dataBase64 || '').trim();
    const imageMimeType = String(imageInput?.mimeType || 'image/png').trim();
    const shouldAttachImage = useVision && Boolean(imageBase64);

    const actionCandidates = normalizeNavigatorActionCandidates(pageContext.actionCandidates);
    const cacheKey = buildNavPlanCacheKey(pageContext.url, target, pageContext.domHtml, actionCandidates);
    const cached = getNavPlanCacheHit(cacheKey);
    if (cached) {
        logger.info('navigator_plan_step: cache hit', { cacheKey });
        return { ...cached, cacheHit: true };
    }

    const modelRoutingEnabled = Boolean(payload?.modelRouting);
    const clientHint = payload?.complexityHint?.score;
    const complexity = modelRoutingEnabled
        ? (Number.isFinite(clientHint) ? Math.min(clientHint, classifyStepComplexity(pageContext, history)) : classifyStepComplexity(pageContext, history))
        : 999;
    let selectedModel;
    if (modelRoutingEnabled && complexity < SIMPLE_STEP_COMPLEXITY_THRESHOLD && !shouldAttachImage) {
        try {
            const fastFallback = async () => {
                const allModels = await getAllActiveAiModels(tid);
                return Array.isArray(allModels) ? (allModels[0] || null) : null;
            };
            const { model } = await getAiModelForModule('dsphere_cli_fast', fastFallback, 'dsphere_cli', tid);
            selectedModel = model;
            logger.info('navigator_plan_step: using fast model (simple step)', { complexity });
        } catch {
            selectedModel = await resolveNavigatorModel(shouldAttachImage, tid);
        }
    } else {
        selectedModel = await resolveNavigatorModel(shouldAttachImage, tid);
    }

    const domHtml = String(pageContext.domHtml || '').trim();
    const domHtmlForModel = pageContext.domPruned ? domHtml : pruneForNavigatorServer(domHtml);
    const userPayload = {
        target,
        ...(targetPattern ? { targetPattern } : {}),
        pageContext: {
            url: String(pageContext.url || '').trim(),
            title: String(pageContext.title || '').trim(),
            domHtml: domHtmlForModel,
            ...(pageContext.compiledMarkdown ? { compiledMarkdown: String(pageContext.compiledMarkdown).slice(0, 100_000) } : {}),
            ...(actionCandidates.length > 0 ? { actionCandidates } : {})
        },
        history
    };

    const userContent = shouldAttachImage
        ? [
            { type: 'text', text: JSON.stringify(userPayload) },
            { type: 'image_url', image_url: { url: `data:${imageMimeType};base64,${imageBase64}`, detail: 'low' } }
        ]
        : JSON.stringify(userPayload);

    const systemMessages = buildSystemMessages(PLAN_SYSTEM_PROMPT_STABLE, PLAN_SYSTEM_PROMPT_DYNAMIC, selectedModel);
    const messages = [
        ...systemMessages,
        { role: 'user', content: userContent }
    ];

    const llmStartedAt = Date.now();
    let aiText;
    try {
        aiText = await callAiModel(selectedModel, messages, {
            temperature: 0.1,
            max_tokens: 2048,
            requestTimeoutMs: 120_000,
            _meta: { operation: 'navigator_plan_step' }
        });
    } catch (error) {
        if (!shouldAttachImage || !isImageUrlContentUnsupportedError(error)) throw error;
        logger.warn('navigator_plan_step: provider rejected image_url content, retrying with text-only payload', {
            provider: selectedModel?.provider || null,
            modelName: selectedModel?.modelName || null
        });
        aiText = await callAiModel(selectedModel, [
            ...systemMessages,
            { role: 'user', content: JSON.stringify(userPayload) }
        ], {
            temperature: 0.1,
            max_tokens: 2048,
            requestTimeoutMs: 120_000,
            _meta: { operation: 'navigator_plan_step_text_retry' }
        });
    }
    const llmLatencyMs = Math.max(0, Date.now() - llmStartedAt);

    const parsed = parseJsonObjectFromText(aiText);
    if (!parsed) {
        logger.warn('navigator_plan_step: failed to parse AI response', { aiText: String(aiText || '').slice(0, 500) });
        return {
            arrived: false,
            confidence: 0,
            reason: 'Failed to parse AI response',
            aiWorker: { provider: selectedModel?.provider || null, modelName: selectedModel?.modelName || null },
            llmLatencyMs,
            aiResponse: String(aiText || '').slice(0, 2000)
        };
    }

    const rawCategory = String(parsed.category || '').trim().toLowerCase();
    const category = (rawCategory === 'navigation' || rawCategory === 'filter') ? rawCategory : undefined;

    const result = {
        arrived: Boolean(parsed.arrived),
        confidence: Number(parsed.confidence) || 0,
        nextAction: parsed.nextAction && typeof parsed.nextAction === 'object' ? parsed.nextAction : undefined,
        actionSequence: Array.isArray(parsed.actionSequence) ? parsed.actionSequence : undefined,
        category,
        expectedOutcome: String(parsed.expectedOutcome || '').trim(),
        reason: String(parsed.reason || '').trim(),
        aiWorker: { provider: selectedModel?.provider || null, modelName: selectedModel?.modelName || null },
        llmLatencyMs,
        aiResponse: String(aiText || '').slice(0, 2000)
    };
    setNavPlanCache(cacheKey, result);
    return result;
};

// ── Verify step handler ───────────────────────────────────────

export const verifyNavigatorStep = async (payload = {}, tenantId) => {
    const tid = requireTenantId(tenantId, 'verifyNavigatorStep');
    const action = payload?.action && typeof payload.action === 'object' ? payload.action : {};
    const expectedOutcome = String(payload?.expectedOutcome || '').trim();
    const beforeScreenshot = payload?.beforeScreenshot && typeof payload.beforeScreenshot === 'object' ? payload.beforeScreenshot : null;
    const afterScreenshot = payload?.afterScreenshot && typeof payload.afterScreenshot === 'object' ? payload.afterScreenshot : null;
    const afterPageContext = payload?.afterPageContext && typeof payload.afterPageContext === 'object' ? payload.afterPageContext : {};
    const networkSummaryRaw = payload?.networkSummary && typeof payload.networkSummary === 'object'
        ? payload.networkSummary
        : null;

    const beforeBase64 = String(beforeScreenshot?.dataBase64 || '').trim();
    const afterBase64 = String(afterScreenshot?.dataBase64 || '').trim();
    const hasImages = Boolean(beforeBase64) || Boolean(afterBase64);

    const selectedModel = await resolveNavigatorModel(hasImages, tid);

    const networkSummary = (() => {
        if (!networkSummaryRaw) return undefined;
        const metricsRaw = networkSummaryRaw.metrics && typeof networkSummaryRaw.metrics === 'object'
            ? networkSummaryRaw.metrics
            : {};
        const metrics = {
            total: Number(metricsRaw.total) || 0,
            successCount: Number(metricsRaw.successCount) || 0,
            errorCount: Number(metricsRaw.errorCount) || 0,
            mutatingCount: Number(metricsRaw.mutatingCount) || 0,
            highSignalCount: Number(metricsRaw.highSignalCount) || 0
        };
        const eventsRaw = Array.isArray(networkSummaryRaw.events) ? networkSummaryRaw.events : [];
        const events = eventsRaw.slice(-6).map((evt) => ({
            method: String(evt?.method || '').slice(0, 12),
            urlPattern: String(evt?.urlPattern || '').slice(0, 240),
            statusClass: String(evt?.statusClass || '').slice(0, 12),
            contentType: String(evt?.contentType || '').slice(0, 60),
            durationBucket: String(evt?.durationBucket || '').slice(0, 20),
            ...(evt?.error ? { error: String(evt.error).slice(0, 120) } : {})
        }));
        const fingerprintMatchesRaw = networkSummaryRaw.fingerprintMatches && typeof networkSummaryRaw.fingerprintMatches === 'object'
            ? networkSummaryRaw.fingerprintMatches
            : null;
        const fingerprintMatches = fingerprintMatchesRaw
            ? {
                required: Number(fingerprintMatchesRaw.required) || 0,
                matched: Number(fingerprintMatchesRaw.matched) || 0,
                allMatched: Boolean(fingerprintMatchesRaw.allMatched)
            }
            : undefined;
        const windowRaw = networkSummaryRaw.window && typeof networkSummaryRaw.window === 'object'
            ? networkSummaryRaw.window
            : {};
        return {
            actionType: String(networkSummaryRaw.actionType || '').trim() || undefined,
            metrics,
            events,
            ...(fingerprintMatches ? { fingerprintMatches } : {}),
            window: {
                durationMs: Number(windowRaw.durationMs) || 0,
                filteredCount: Number(windowRaw.filteredCount) || events.length,
                ignoredCount: Number(windowRaw.ignoredCount) || 0,
                truncated: Boolean(windowRaw.truncated)
            }
        };
    })();

    const userPayload = {
        action,
        expectedOutcome,
        afterPageContext: {
            url: String(afterPageContext.url || '').trim(),
            title: String(afterPageContext.title || '').trim()
        },
        ...(networkSummary ? { networkSummary } : {})
    };

    const userContentParts = [
        { type: 'text', text: JSON.stringify(userPayload) }
    ];
    if (beforeBase64) {
        const mime = String(beforeScreenshot?.mimeType || 'image/png').trim();
        userContentParts.push({
            type: 'image_url',
            image_url: { url: `data:${mime};base64,${beforeBase64}`, detail: 'low' }
        });
    }
    if (afterBase64) {
        const mime = String(afterScreenshot?.mimeType || 'image/png').trim();
        userContentParts.push({
            type: 'image_url',
            image_url: { url: `data:${mime};base64,${afterBase64}`, detail: 'low' }
        });
    }

    const systemMessages = buildSystemMessages(VERIFY_SYSTEM_PROMPT_STABLE, VERIFY_SYSTEM_PROMPT_DYNAMIC, selectedModel);
    const messages = [
        ...systemMessages,
        { role: 'user', content: hasImages ? userContentParts : JSON.stringify(userPayload) }
    ];

    const llmStartedAt = Date.now();
    let aiText;
    try {
        aiText = await callAiModel(selectedModel, messages, {
            temperature: 0.1,
            max_tokens: 1024,
            requestTimeoutMs: 60_000,
            _meta: { operation: 'navigator_verify_step' }
        });
    } catch (error) {
        if (!hasImages || !isImageUrlContentUnsupportedError(error)) throw error;
        logger.warn('navigator_verify_step: provider rejected image_url content, retrying with text-only payload', {
            provider: selectedModel?.provider || null,
            modelName: selectedModel?.modelName || null
        });
        aiText = await callAiModel(selectedModel, [
            ...systemMessages,
            { role: 'user', content: JSON.stringify(userPayload) }
        ], {
            temperature: 0.1,
            max_tokens: 1024,
            requestTimeoutMs: 60_000,
            _meta: { operation: 'navigator_verify_step_text_retry' }
        });
    }
    const llmLatencyMs = Math.max(0, Date.now() - llmStartedAt);

    const parsed = parseJsonObjectFromText(aiText);
    if (!parsed) {
        logger.warn('navigator_verify_step: failed to parse AI response', { aiText: String(aiText || '').slice(0, 500) });
        return {
            verified: false,
            observation: 'Failed to parse verifier AI response',
            failureReason: 'parse_error',
            aiWorker: { provider: selectedModel?.provider || null, modelName: selectedModel?.modelName || null },
            llmLatencyMs
        };
    }

    const result = {
        verified: Boolean(parsed.verified),
        observation: String(parsed.observation || '').trim(),
        failureReason: parsed.verified ? undefined : String(parsed.failureReason || '').trim() || undefined,
        aiWorker: { provider: selectedModel?.provider || null, modelName: selectedModel?.modelName || null },
        llmLatencyMs
    };

    if (!result.verified && payload?.cacheInvalidation) {
        try {
            const ci = payload.cacheInvalidation;
            const cacheKey = buildNavPlanCacheKey(ci.url, ci.target, ci.domHtml, ci.actionCandidates);
            invalidateNavigatorPlanCache(cacheKey);
        } catch { /* best-effort */ }
    }

    return result;
};

// ── Combined plan + verify handler ───────────────────────────

const PLAN_AND_VERIFY_SYSTEM_PROMPT_STABLE = [
    'You are DSphere Browser Navigator — an AI agent that navigates web pages to reach a target page.',
    'You have TWO responsibilities in this single response:',
    '',
    '1. VERIFY the previous action (if provided): Compare the before and after screenshots to determine if the previous action succeeded.',
    '2. PLAN the next action: Based on the current page state, decide the next navigation action to reach the target.',
    '',
    'Return strict JSON only with this schema:',
    '{',
    '  "previousActionVerified": boolean | null,  // null if no previous action to verify',
    '  "verifyObservation": string,     // what you see regarding the previous action result',
    '  "verifyFailureReason": string,   // only when previousActionVerified=false',
    '  "arrived": boolean,',
    '  "confidence": number,',
    '  "nextAction": { "type": "click"|"goto"|"scroll"|"wait"|"type"|"press"|"upload_file"|"computer_action"|"click_xy", "candidateId": "...", ... },',
    '  "actionSequence": [{ "type": "...", "candidateId": "...", "selector": "...", "text": "..." }, ...],  // Optional: when confidence > 0.85 and next 2-3 actions are predictable, return an action sequence',
    '  "category": "navigation"|"filter",',
    '  "expectedOutcome": string,',
    '  "reason": string',
    '}'
].join('\n');

const PLAN_AND_VERIFY_SYSTEM_PROMPT_DYNAMIC = [
    'For the VERIFY part:',
    '- Compare the before-screenshot (if provided) with the current page screenshot.',
    '- If the page changed as expected by the previous action, set previousActionVerified=true.',
    '- If the page looks the same (no visual change), set previousActionVerified=false with verifyFailureReason "page_unchanged".',
    '- If no previous action is provided, set previousActionVerified=null.',
    '',
    'For the PLAN part:',
    '- Follow the same rules as the standard navigator planner.',
    '- Analyze the page DOM, screenshot, and navigation history.',
    '- Determine if you have arrived at the target, or decide the next action.',
    '- Prefer navigation menus and direct links. Never revisit URLs in history.',
    '- Always provide expectedOutcome so you can verify in the next step.',
    '',
    'DOM content notes:',
    '- The domHtml preserves interactive elements: nav, buttons, inputs, selects, links, form elements.',
    '- Large content blocks have been stripped. Focus on interactive elements.',
    '- For "type" actions: look for input, textarea elements.',
    '- For "click" actions: look for buttons, links, clickable divs.',
    '',
    'Search submission: After typing, prefer "press" with key "Enter" and include the candidateId when available, otherwise include the selector.',
    'Prefer grounded candidateId from pageContext.actionCandidates over guessed selectors. Use click_xy only as a last resort with provided candidate coordinates.',
    '',
    'Category: "navigation" for structural traversal, "filter" for content-dependent interactions.'
].join('\n');

export const planAndVerifyNavigatorStep = async (payload = {}, tenantId) => {
    const tid = requireTenantId(tenantId, 'planAndVerifyNavigatorStep');
    const target = String(payload?.target || '').trim();
    if (!target) throw new Error('target is required');

    const targetPattern = String(payload?.targetPattern || '').trim();
    const pageContext = payload?.pageContext && typeof payload.pageContext === 'object' ? payload.pageContext : {};
    const history = Array.isArray(payload?.history) ? payload.history.slice(-20) : [];
    const imageInput = payload?.imageInput && typeof payload.imageInput === 'object' ? payload.imageInput : null;
    const useVision = Boolean(payload?.useVision);
    const imageBase64 = String(imageInput?.dataBase64 || '').trim();
    const imageMimeType = String(imageInput?.mimeType || 'image/png').trim();
    const shouldAttachImage = useVision && Boolean(imageBase64);

    const previousAction = payload?.previousAction && typeof payload.previousAction === 'object' ? payload.previousAction : null;
    if (!previousAction) {
        const actionCandidates = normalizeNavigatorActionCandidates(pageContext.actionCandidates);
        const cacheKey = buildNavPlanCacheKey(pageContext.url, target, pageContext.domHtml, actionCandidates);
        const cached = getNavPlanCacheHit(cacheKey);
        if (cached) {
            logger.info('navigator_plan_and_verify_step: cache hit', { cacheKey });
            return { ...cached, previousActionVerified: null, verifyObservation: '', cacheHit: true };
        }
    }

    const previousExpectedOutcome = String(payload?.previousExpectedOutcome || '').trim();
    const beforeScreenshot = payload?.beforeScreenshot && typeof payload.beforeScreenshot === 'object' ? payload.beforeScreenshot : null;

    const selectedModel = await resolveNavigatorModel(shouldAttachImage || Boolean(String(beforeScreenshot?.dataBase64 || '').trim()), tid);

    const actionCandidates = normalizeNavigatorActionCandidates(pageContext.actionCandidates);
    const pvDomHtml = String(pageContext.domHtml || '').trim();
    const pvDomHtmlForModel = pageContext.domPruned ? pvDomHtml : pruneForNavigatorServer(pvDomHtml);
    const userPayload = {
        target,
        ...(targetPattern ? { targetPattern } : {}),
        pageContext: {
            url: String(pageContext.url || '').trim(),
            title: String(pageContext.title || '').trim(),
            domHtml: pvDomHtmlForModel,
            ...(pageContext.compiledMarkdown ? { compiledMarkdown: String(pageContext.compiledMarkdown).slice(0, 100_000) } : {}),
            ...(actionCandidates.length > 0 ? { actionCandidates } : {})
        },
        history,
        ...(previousAction ? {
            previousAction,
            previousExpectedOutcome
        } : {})
    };

    const userContentParts = [
        { type: 'text', text: JSON.stringify(userPayload) }
    ];
    if (shouldAttachImage) {
        userContentParts.push({
            type: 'image_url',
            image_url: { url: `data:${imageMimeType};base64,${imageBase64}`, detail: 'low' }
        });
    }
    const beforeBase64 = String(beforeScreenshot?.dataBase64 || '').trim();
    if (beforeBase64) {
        const mime = String(beforeScreenshot?.mimeType || 'image/png').trim();
        userContentParts.push({
            type: 'image_url',
            image_url: { url: `data:${mime};base64,${beforeBase64}`, detail: 'low' }
        });
    }

    const hasImages = shouldAttachImage || Boolean(beforeBase64);
    const systemMessages = buildSystemMessages(PLAN_AND_VERIFY_SYSTEM_PROMPT_STABLE, PLAN_AND_VERIFY_SYSTEM_PROMPT_DYNAMIC, selectedModel);
    const messages = [
        ...systemMessages,
        { role: 'user', content: hasImages ? userContentParts : JSON.stringify(userPayload) }
    ];

    const llmStartedAt = Date.now();
    let aiText;
    try {
        aiText = await callAiModel(selectedModel, messages, {
            temperature: 0.1,
            max_tokens: 2048,
            requestTimeoutMs: 120_000,
            _meta: { operation: 'navigator_plan_and_verify_step' }
        });
    } catch (error) {
        if (!hasImages || !isImageUrlContentUnsupportedError(error)) throw error;
        logger.warn('navigator_plan_and_verify_step: provider rejected image_url content, retrying with text-only payload', {
            provider: selectedModel?.provider || null,
            modelName: selectedModel?.modelName || null
        });
        aiText = await callAiModel(selectedModel, [
            ...systemMessages,
            { role: 'user', content: JSON.stringify(userPayload) }
        ], {
            temperature: 0.1,
            max_tokens: 2048,
            requestTimeoutMs: 120_000,
            _meta: { operation: 'navigator_plan_and_verify_step_text_retry' }
        });
    }
    const llmLatencyMs = Math.max(0, Date.now() - llmStartedAt);

    const parsed = parseJsonObjectFromText(aiText);
    if (!parsed) {
        logger.warn('navigator_plan_and_verify_step: failed to parse AI response', { aiText: String(aiText || '').slice(0, 500) });
        return {
            previousActionVerified: null,
            verifyObservation: '',
            verifyFailureReason: 'parse_error',
            arrived: false,
            confidence: 0,
            reason: 'Failed to parse AI response',
            aiWorker: { provider: selectedModel?.provider || null, modelName: selectedModel?.modelName || null },
            llmLatencyMs,
            aiResponse: String(aiText || '').slice(0, 2000)
        };
    }

    const rawCategory = String(parsed.category || '').trim().toLowerCase();
    const category = (rawCategory === 'navigation' || rawCategory === 'filter') ? rawCategory : undefined;

    const actionSequence = Array.isArray(parsed.actionSequence) && parsed.actionSequence.length > 1
        ? parsed.actionSequence.filter(a => a && typeof a === 'object')
        : undefined;

    const result = {
        previousActionVerified: previousAction ? Boolean(parsed.previousActionVerified) : null,
        verifyObservation: String(parsed.verifyObservation || '').trim(),
        verifyFailureReason: parsed.previousActionVerified === false ? String(parsed.verifyFailureReason || '').trim() || undefined : undefined,
        arrived: Boolean(parsed.arrived),
        confidence: Number(parsed.confidence) || 0,
        nextAction: parsed.nextAction && typeof parsed.nextAction === 'object' ? parsed.nextAction : undefined,
        actionSequence,
        category,
        expectedOutcome: String(parsed.expectedOutcome || '').trim(),
        reason: String(parsed.reason || '').trim(),
        aiWorker: { provider: selectedModel?.provider || null, modelName: selectedModel?.modelName || null },
        llmLatencyMs,
        aiResponse: String(aiText || '').slice(0, 2000)
    };

    if (!previousAction && result.nextAction) {
        try {
            const cacheKey = buildNavPlanCacheKey(pageContext.url, target, pageContext.domHtml, actionCandidates);
            setNavPlanCache(cacheKey, result);
        } catch { /* best-effort */ }
    }

    return result;
};

// ── Streaming plan step ──────────────────────────────────────

export const planNavigatorStepStreaming = async function* (payload = {}, tenantId) {
    const tid = requireTenantId(tenantId, 'planNavigatorStepStreaming');
    const target = String(payload?.target || '').trim();
    if (!target) throw new Error('target is required');

    const targetPattern = String(payload?.targetPattern || '').trim();
    const pageContext = payload?.pageContext && typeof payload.pageContext === 'object' ? payload.pageContext : {};
    const history = Array.isArray(payload?.history) ? payload.history.slice(-20) : [];
    const imageInput = payload?.imageInput && typeof payload.imageInput === 'object' ? payload.imageInput : null;
    const useVision = Boolean(payload?.useVision);
    const imageBase64 = String(imageInput?.dataBase64 || '').trim();
    const imageMimeType = String(imageInput?.mimeType || 'image/png').trim();
    const shouldAttachImage = useVision && Boolean(imageBase64);

    const actionCandidates = normalizeNavigatorActionCandidates(pageContext.actionCandidates);
    const cacheKey = buildNavPlanCacheKey(pageContext.url, target, pageContext.domHtml, actionCandidates);
    const cached = getNavPlanCacheHit(cacheKey);
    if (cached) {
        yield { type: 'complete', data: { ...cached, cacheHit: true } };
        return;
    }

    const selectedModel = await resolveNavigatorModel(shouldAttachImage, tid);
    const domHtml = String(pageContext.domHtml || '').trim();
    const domHtmlForModel = pageContext.domPruned ? domHtml : pruneForNavigatorServer(domHtml);
    const userPayload = {
        target,
        ...(targetPattern ? { targetPattern } : {}),
        pageContext: {
            url: String(pageContext.url || '').trim(),
            title: String(pageContext.title || '').trim(),
            domHtml: domHtmlForModel,
            ...(pageContext.compiledMarkdown ? { compiledMarkdown: String(pageContext.compiledMarkdown).slice(0, 100_000) } : {}),
            ...(actionCandidates.length > 0 ? { actionCandidates } : {})
        },
        history
    };

    const userContent = shouldAttachImage
        ? [
            { type: 'text', text: JSON.stringify(userPayload) },
            { type: 'image_url', image_url: { url: `data:${imageMimeType};base64,${imageBase64}`, detail: 'low' } }
        ]
        : JSON.stringify(userPayload);

    const messages = [
        ...buildSystemMessages(PLAN_SYSTEM_PROMPT_STABLE, PLAN_SYSTEM_PROMPT_DYNAMIC, selectedModel),
        { role: 'user', content: userContent }
    ];

    let accumulated = '';
    let nextActionEmitted = false;

    for await (const chunk of callAiModelStream(selectedModel, messages, {
        temperature: 0.1,
        max_tokens: 2048,
        requestTimeoutMs: 120_000,
        _meta: { operation: 'navigator_plan_step_streaming' }
    })) {
        accumulated += chunk;

        if (!nextActionEmitted) {
            const actionMatch = accumulated.match(/"nextAction"\s*:\s*(\{[^}]+\})/);
            if (actionMatch) {
                try {
                    const partial = JSON.parse(actionMatch[1]);
                    if (partial.type) {
                        nextActionEmitted = true;
                        yield { type: 'nextAction', data: partial };
                    }
                } catch { /* partial JSON, wait for more */ }
            }
        }

        yield { type: 'chunk', data: chunk };
    }

    const parsed = parseJsonObjectFromText(accumulated);
    if (parsed) {
        const rawCategory = String(parsed.category || '').trim().toLowerCase();
        const category = (rawCategory === 'navigation' || rawCategory === 'filter') ? rawCategory : undefined;
        const actionSequence = Array.isArray(parsed.actionSequence) && parsed.actionSequence.length > 1
            ? parsed.actionSequence.filter(a => a && typeof a === 'object') : undefined;
        const result = {
            arrived: Boolean(parsed.arrived),
            confidence: Number(parsed.confidence) || 0,
            nextAction: parsed.nextAction && typeof parsed.nextAction === 'object' ? parsed.nextAction : undefined,
            actionSequence,
            category,
            expectedOutcome: String(parsed.expectedOutcome || '').trim(),
            reason: String(parsed.reason || '').trim(),
            aiWorker: { provider: selectedModel?.provider || null, modelName: selectedModel?.modelName || null }
        };
        setNavPlanCache(cacheKey, result);
        yield { type: 'complete', data: result };
    } else {
        yield { type: 'complete', data: { arrived: false, confidence: 0, reason: 'Failed to parse streamed response' } };
    }
};
