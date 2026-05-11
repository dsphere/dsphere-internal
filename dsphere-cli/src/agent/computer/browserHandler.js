export const createBrowserOperationHandler = ({
    sanitize,
    normalizeAction
}) => {
    const normalizeExtractedUrl = (value) => {
        const raw = sanitize(value);
        if (!raw) return '';
        // Remove common trailing punctuation from natural-language sentences.
        return raw.replace(/[),.;!?]+$/g, '').trim();
    };

    const extractUrlFromGoal = (goalText) => {
        const raw = sanitize(goalText);
        if (!raw) return '';
        const direct = raw.match(/\bhttps?:\/\/[^\s"'`]+/i)?.[0];
        if (direct) return normalizeExtractedUrl(direct);
        const domain = raw.match(/\b([a-z0-9-]+\.(?:com|net|org|io|cn|ai|dev|app)(?:\/[^\s"'`]+)?)\b/i)?.[1];
        if (!domain) return '';
        const normalizedDomain = normalizeExtractedUrl(domain);
        if (!normalizedDomain) return '';
        return /^https?:\/\//i.test(normalizedDomain) ? normalizedDomain : `https://${normalizedDomain}`;
    };

    const extractSearchQueryFromGoal = (goalText) => {
        const raw = sanitize(goalText);
        if (!raw) return '';
        const patterns = [
            /\bsearch(?:\s+for)?\s+(.+?)(?:,|\.|;|\bthen\b|\band\b|$)/i,
            /\blook\s+up\s+(.+?)(?:,|\.|;|\bthen\b|\band\b|$)/i,
            /\bfind\s+(.+?)(?:,|\.|;|\bthen\b|\band\b|$)/i
        ];
        for (const pattern of patterns) {
            const hit = raw.match(pattern)?.[1];
            const query = sanitize(hit || '').trim();
            if (query) return query;
        }
        return '';
    };

    const buildSearchUrl = ({ baseUrl, query }) => {
        const safeBaseUrl = sanitize(baseUrl);
        const safeQuery = sanitize(query);
        if (!safeBaseUrl || !safeQuery) return '';
        let host = '';
        try {
            host = String(new URL(safeBaseUrl).hostname || '').toLowerCase();
        } catch {
            host = '';
        }
        const encoded = encodeURIComponent(safeQuery);
        if (host.includes('baidu.com')) return `https://www.baidu.com/s?wd=${encoded}`;
        if (host.includes('google.')) return `https://www.google.com/search?q=${encoded}`;
        if (host.includes('bing.com')) return `https://www.bing.com/search?q=${encoded}`;
        if (host.includes('duckduckgo.com')) return `https://duckduckgo.com/?q=${encoded}`;
        return '';
    };

    const detectBrowserType = ({ appContext, goal }) => {
        const haystack = [
            sanitize(appContext?.appName),
            sanitize(appContext?.label),
            sanitize(appContext?.focusedProcessName),
            sanitize(appContext?.focusedWindowTitle),
            sanitize(goal)
        ].join(' ').toLowerCase();
        if (haystack.includes('chrome')) return 'chrome';
        if (haystack.includes('edge') || haystack.includes('msedge')) return 'edge';
        if (haystack.includes('safari')) return 'safari';
        if (haystack.includes('firefox')) return 'firefox';
        return 'unknown';
    };

    const inferDeterministicBrowserCandidate = ({ goal }) => {
        const safeGoal = sanitize(goal).toLowerCase();
        const hasBrowserIntent = /\b(browser|tab|url|website|web page|search|chrome|edge|safari|firefox|google|bing)\b/i.test(safeGoal)
            || /\bhttps?:\/\//i.test(safeGoal)
            || /\b[a-z0-9-]+\.(com|net|org|io|cn|ai|dev|app)\b/i.test(safeGoal);
        if (!hasBrowserIntent) {
            return { ok: false, reason: 'no_browser_intent', route: 'deterministic.browser_bootstrap' };
        }
        let appName = '';
        if (/\bchrome\b/i.test(safeGoal) || /\bgoogle\b/i.test(safeGoal)) appName = 'chrome';
        else if (/\bedge\b/i.test(safeGoal) || /\bmsedge\b/i.test(safeGoal)) appName = 'edge';
        else if (/\bsafari\b/i.test(safeGoal)) appName = 'safari';
        else if (/\bfirefox\b/i.test(safeGoal)) appName = 'firefox';
        else if (process.platform === 'darwin') appName = 'safari';
        else appName = 'chrome';
        const keywords = [appName];
        if (appName === 'chrome') keywords.push('google chrome', 'chrome');
        if (appName === 'edge') keywords.push('microsoft edge', 'msedge');
        if (appName === 'safari') keywords.push('safari');
        if (appName === 'firefox') keywords.push('mozilla firefox', 'firefox');
        return {
            ok: true,
            appName,
            possiblePaths: [],
            keywords,
            reason: 'deterministic_browser_bootstrap',
            route: 'deterministic.browser_bootstrap',
            promptText: '',
            aiResponseText: ''
        };
    };

    const buildBrowserShortcutPlan = ({ goal, appContext }) => {
        const safeGoal = sanitize(goal);
        if (!safeGoal) return { enabled: false, actions: [], reason: 'empty_goal' };
        const browserType = detectBrowserType({ appContext, goal: safeGoal });
        const browserSignals = /\b(browser|tab|url|website|web page|search|chrome|edge|safari|firefox|google|bing)\b/i.test(safeGoal)
            || /\bhttps?:\/\//i.test(safeGoal)
            || /\b[a-z0-9-]+\.(com|net|org|io|cn|ai|dev|app)\b/i.test(safeGoal);
        if (!browserSignals) return { enabled: false, actions: [], reason: 'no_browser_signals' };
        const modKey = process.platform === 'darwin' ? 'command' : 'ctrl';
        const actions = [];
        const pushKey = (key, summary) => actions.push(normalizeAction({
            type: 'key_press',
            key,
            skipFocusCheck: true,
            expectedForegroundApp: sanitize(appContext?.appName || ''),
            summary
        }));
        const pushScript = (script, summary) => actions.push(normalizeAction({
            type: 'script',
            script,
            summary
        }));
        const pushText = (text, summary) => actions.push(normalizeAction({
            type: 'keyboard_text',
            text,
            skipFocusCheck: true,
            expectedForegroundApp: sanitize(appContext?.appName || ''),
            summary
        }));
        if (/\b(new tab|open tab)\b/i.test(safeGoal)) {
            pushKey(`${modKey}+t`, 'Browser shortcut: open new tab.');
        }
        const tabNumber = Number(safeGoal.match(/\btab\s*(\d{1,2})\b/i)?.[1] || 0);
        if (tabNumber >= 1 && tabNumber <= 8) {
            pushKey(`${modKey}+${tabNumber}`, `Browser shortcut: switch to tab ${tabNumber}.`);
        } else if (/\b(switch tab|next tab)\b/i.test(safeGoal)) {
            pushKey(`${modKey}+tab`, 'Browser shortcut: switch to next tab.');
        } else if (/\b(previous tab|prev tab|last tab)\b/i.test(safeGoal)) {
            pushKey(`${modKey}+shift+tab`, 'Browser shortcut: switch to previous tab.');
        }
        if (/\b(refresh|reload)\b/i.test(safeGoal)) {
            pushKey(`${modKey}+r`, 'Browser shortcut: refresh page.');
        }
        if (/\bgo back|navigate back|back page\b/i.test(safeGoal)) {
            if (process.platform === 'darwin') pushKey('command+[', 'Browser shortcut: navigate back.');
            else pushKey('alt+left', 'Browser shortcut: navigate back.');
        }
        if (/\bgo forward|navigate forward|forward page\b/i.test(safeGoal)) {
            if (process.platform === 'darwin') pushKey('command+]', 'Browser shortcut: navigate forward.');
            else pushKey('alt+right', 'Browser shortcut: navigate forward.');
        }
        const url = extractUrlFromGoal(safeGoal);
        const searchQuery = extractSearchQueryFromGoal(safeGoal);
        const openUrlIntent = /\b(open url|open website|navigate to|go to|open)\b/i.test(safeGoal) || Boolean(url);
        const preferredUrl = searchQuery ? (buildSearchUrl({ baseUrl: url, query: searchQuery }) || url) : url;
        if (openUrlIntent && preferredUrl) {
            if (process.platform === 'win32') {
                const escapedUrl = preferredUrl.replace(/'/g, "''");
                pushScript(`Start-Process '${escapedUrl}'`, searchQuery
                    ? `Browser shortcut: open search results for "${searchQuery}" via OS URL launcher.`
                    : `Browser shortcut: open URL ${preferredUrl} via OS URL launcher.`);
            } else if (process.platform === 'darwin') {
                const escapedUrl = preferredUrl.replace(/'/g, "'\\''");
                pushScript(`open '${escapedUrl}'`, searchQuery
                    ? `Browser shortcut: open search results for "${searchQuery}" via OS URL launcher.`
                    : `Browser shortcut: open URL ${preferredUrl} via OS URL launcher.`);
            } else {
                pushKey(`${modKey}+l`, `Browser shortcut: focus address bar (${browserType}).`);
                pushText(preferredUrl, `Browser shortcut: type URL ${preferredUrl}.`);
                pushKey('enter', searchQuery
                    ? `Browser shortcut: open search results for "${searchQuery}".`
                    : 'Browser shortcut: open URL.');
            }
        }
        return {
            enabled: actions.length > 0,
            reason: actions.length > 0 ? 'shortcut_actions_ready' : 'no_shortcuts_matched',
            browserType,
            actions
        };
    };

    const buildBrowserShortcutState = ({ goal, appContext, automationProfile, onProgress }) => {
        const runtimeScope = sanitize(automationProfile?.workflow?.runtimeScope).toLowerCase();
        const interactionMode = sanitize(automationProfile?.workflow?.interactionMode).toLowerCase();
        const safeGoal = sanitize(goal);
        const shouldEnable = runtimeScope === 'browser'
            || (['mixed', 'click_through', 'text_content'].includes(interactionMode)
                && /\b(browser|tab|url|website|web page|search)\b/i.test(safeGoal));
        if (!shouldEnable) return { enabled: false, disabledByFailure: false, index: 0, plan: { actions: [] } };
        const plan = buildBrowserShortcutPlan({ goal: safeGoal, appContext });
        if (plan.enabled) {
            onProgress?.({
                type: 'phase',
                message: `Loaded browser shortcut plan (${plan.actions.length} action(s), browser=${plan.browserType || 'unknown'}, os=${process.platform}).`
            });
        }
        return {
            enabled: Boolean(plan.enabled),
            disabledByFailure: false,
            index: 0,
            plan
        };
    };

    const nextBrowserShortcutDecision = ({ state, step, screenshotPath, onProgress }) => {
        if (!state?.enabled || state.disabledByFailure) return null;
        const rawShortcutAction = state.plan?.actions?.[state.index];
        if (!rawShortcutAction || typeof rawShortcutAction !== 'object') return null;
        const shortcutAction = normalizeAction(rawShortcutAction);
        if (!shortcutAction?.type) return null;
        state.index += 1;
        const decision = {
            ok: true,
            route: 'deterministic.browser_shortcut',
            decision: {
                done: false,
                summary: sanitize(shortcutAction.summary || 'Browser shortcut action selected.'),
                nextGoal: '',
                action: shortcutAction
            },
            aiModel: { provider: 'local', modelName: 'browser-shortcut' },
            promptText: '',
            aiResponseText: ''
        };
        onProgress?.({
            type: 'ai_interaction',
            stage: 'computer_step_plan_response',
            status: 'ok',
            route: 'deterministic.browser_shortcut',
            step,
            provider: 'local',
            model: 'browser-shortcut',
            screenshotPath,
            clientPrompt: '',
            aiResponse: '',
            message: sanitize(decision.decision?.summary || 'Browser shortcut action selected.')
        });
        return decision;
    };

    const markBrowserShortcutFailure = (state) => {
        if (!state || typeof state !== 'object') return;
        state.disabledByFailure = true;
    };

    return {
        inferDeterministicBrowserCandidate,
        buildBrowserShortcutState,
        nextBrowserShortcutDecision,
        markBrowserShortcutFailure
    };
};
