const sanitize = (value) => String(value || '').trim();

const BROWSER_PATTERNS = [
    /\bhttps?:\/\//i,
    /\bwww\./i,
    /\b[a-z0-9-]+\.(com|net|org|io|cn|ai|dev|app)\b/i,
    /\b(browser|website|web page|url|tab|chrome|edge|firefox|safari|navigate|form|search online|google|bing|duckduckgo)\b/i
];

const NATIVE_PATTERNS = [
    /\b(local app|desktop app|desktop|application|native app)\b/i,
    /\b(open|launch|start)\s+[a-z0-9][a-z0-9 ._-]{1,50}\b/i,
    /\b(mouse|keyboard|hotkey|key press|type text|type in|notepad|calculator|excel|word|outlook)\b/i
];

const FILESYSTEM_PATTERNS = [
    /\b(file|files|folder|directory|path|paths|tree)\b/i,
    /\b(read file|write file|append file|modify file|edit file|delete file|remove file)\b/i,
    /\b(list files|list directory|search files|find in files|create directory|create folder|mkdir)\b/i,
    /\b(rename file|move file|copy file)\b/i
];

const NAVIGATOR_PATTERNS = [
    /\b(navigate\s+to|go\s+to\s+the\s+\w+\s+page|find\s+the\s+page|reach\s+the\s+page|browse\s+to)\b/i,
    /\b(navigate)\b.*\b(page|section|tab|view|screen|form|dashboard)\b/i,
    /\b(导航到|找到.*页面|打开.*页面)\b/i
];

const CLICK_PATTERNS = [
    /\b(click|double click|right click|tap|select|choose|press button|scroll)\b/i
];

const TEXT_PATTERNS = [
    /\b(type|write|input|enter text|paste|fill|extract|summarize|copy text|content)\b/i
];

const MULTI_APP_PATTERNS = [
    /\b(then switch to|switch to|go back to|in another app|across apps|between apps)\b/i,
    /\b(and then|after that|next open)\b/i
];

const countMatches = (text, patterns = []) => patterns.reduce(
    (acc, pattern) => (pattern.test(text) ? acc + 1 : acc),
    0
);

const inferRuntimeScope = ({ browserScore, nativeScore, filesystemScore }) => {
    if (filesystemScore > 0 && browserScore <= 0 && nativeScore <= 0) return 'native';
    if (filesystemScore > 0 && (browserScore > 0 || nativeScore > 0)) return 'mixed';
    if (browserScore > 0 && nativeScore > 0) return 'mixed';
    if (browserScore > 0) return 'browser';
    if (nativeScore > 0) return 'native';
    return 'mixed';
};

const inferInteractionMode = ({ clickScore, textScore }) => {
    if (clickScore > 0 && textScore > 0) return 'mixed';
    if (textScore > 0) return 'text_content';
    if (clickScore > 0) return 'click_through';
    return 'mixed';
};

const inferAppScope = ({ text, runtimeScope }) => {
    const explicitMulti = countMatches(text, MULTI_APP_PATTERNS) > 0;
    if (explicitMulti) return 'multi_app';
    if (runtimeScope === 'mixed') return 'multi_app';
    return 'single_app';
};

const inferRoute = ({ browserScore, nativeScore, filesystemScore, navigatorScore, commandName }) => {
    if (navigatorScore > 0 && navigatorScore >= browserScore) return 'navigator';
    if (filesystemScore > browserScore && filesystemScore > nativeScore) return 'file';
    if (browserScore > nativeScore) return 'browser';
    if (nativeScore > browserScore) return 'computer';
    if (commandName === 'computer' || commandName === 'file') return commandName;
    return 'computer';
};

const computeConfidence = ({ browserScore, nativeScore, filesystemScore, clickScore, textScore, runtimeScope }) => {
    const signalCount = browserScore + nativeScore + filesystemScore + clickScore + textScore;
    const spread = Math.max(
        Math.abs(browserScore - nativeScore),
        Math.abs(filesystemScore - browserScore),
        Math.abs(filesystemScore - nativeScore)
    );
    const base = Math.min(0.55 + (signalCount * 0.08) + (spread * 0.06), 0.97);
    if (runtimeScope === 'mixed') return Math.max(0.52, Math.min(base - 0.08, 0.9));
    return Math.max(0.5, base);
};

export const classifyAutomationTask = ({ goal, commandName = '' } = {}) => {
    const text = sanitize(goal);
    const normalizedCommand = sanitize(commandName).toLowerCase();
    if (!text) {
        if (normalizedCommand === 'terminal') {
            return {
                isAutomationTask: true,
                primaryRoute: 'terminal',
                appScope: 'single_app',
                runtimeScope: 'native',
                interactionMode: 'text_content',
                confidence: 0.9,
                reasons: ['terminal_default_empty_goal'],
                routingHint: {
                    shouldReroute: false,
                    sourceCommand: 'terminal',
                    targetCommand: 'terminal',
                    reason: 'terminal_default_empty_goal'
                }
            };
        }
        if (normalizedCommand === 'filesystem' || normalizedCommand === 'file') {
            return {
                isAutomationTask: true,
                primaryRoute: 'file',
                appScope: 'single_app',
                runtimeScope: 'native',
                interactionMode: 'text_content',
                confidence: 0.9,
                reasons: ['file_default_empty_goal'],
                routingHint: {
                    shouldReroute: false,
                    sourceCommand: 'file',
                    targetCommand: 'file',
                    reason: 'file_default_empty_goal'
                }
            };
        }
        return {
            isAutomationTask: false,
            primaryRoute: normalizedCommand === 'browser' ? 'browser' : 'computer',
            appScope: 'single_app',
            runtimeScope: normalizedCommand === 'browser' ? 'browser' : 'native',
            interactionMode: 'mixed',
            confidence: 0.5,
            reasons: ['empty_goal_text'],
            routingHint: {
                shouldReroute: false,
                sourceCommand: normalizedCommand || 'unknown',
                targetCommand: normalizedCommand || 'computer',
                reason: 'empty_goal_text'
            }
        };
    }
    if (normalizedCommand === 'terminal') {
        const clickScore = countMatches(text, CLICK_PATTERNS);
        const textScore = Math.max(1, countMatches(text, TEXT_PATTERNS));
        const explicitMulti = countMatches(text, MULTI_APP_PATTERNS) > 0;
        const interactionMode = clickScore > 0 && textScore > 0 ? 'mixed' : 'text_content';
        const appScope = explicitMulti ? 'multi_app' : 'single_app';
        const reasons = [
            'terminal_command_context',
            clickScore > 0 ? `click_signals:${clickScore}` : '',
            textScore > 0 ? `text_signals:${textScore}` : '',
            explicitMulti ? 'multi_app_signals' : ''
        ].filter(Boolean);
        return {
            isAutomationTask: true,
            primaryRoute: 'terminal',
            appScope,
            runtimeScope: 'native',
            interactionMode,
            confidence: Number((explicitMulti ? 0.88 : 0.93).toFixed(2)),
            reasons,
            routingHint: {
                shouldReroute: false,
                sourceCommand: 'terminal',
                targetCommand: 'terminal',
                reason: reasons.join(', ')
            }
        };
    }
    if (normalizedCommand === 'filesystem' || normalizedCommand === 'file') {
        const textScore = Math.max(1, countMatches(text, TEXT_PATTERNS));
        const explicitMulti = countMatches(text, MULTI_APP_PATTERNS) > 0;
        const reasons = [
            'file_command_context',
            textScore > 0 ? `text_signals:${textScore}` : '',
            explicitMulti ? 'multi_app_signals' : ''
        ].filter(Boolean);
        return {
            isAutomationTask: true,
            primaryRoute: 'file',
            appScope: explicitMulti ? 'multi_app' : 'single_app',
            runtimeScope: 'native',
            interactionMode: 'text_content',
            confidence: Number((explicitMulti ? 0.86 : 0.93).toFixed(2)),
            reasons,
            routingHint: {
                shouldReroute: false,
                sourceCommand: 'file',
                targetCommand: 'file',
                reason: reasons.join(', ')
            }
        };
    }

    let browserScore = countMatches(text, BROWSER_PATTERNS);
    let nativeScore = countMatches(text, NATIVE_PATTERNS);
    let filesystemScore = countMatches(text, FILESYSTEM_PATTERNS);
    const navigatorScore = countMatches(text, NAVIGATOR_PATTERNS);
    const openTarget = text.match(/\b(?:open|launch|start)\s+([a-z0-9][a-z0-9 ._-]{1,60})\b/i)?.[1] || '';
    const openTargetLower = sanitize(openTarget).toLowerCase();
    if (openTargetLower) {
        const looksLikeDomain = /\b[a-z0-9-]+\.(com|net|org|io|cn|ai|dev|app)\b/i.test(openTargetLower);
        const browserNameHit = /\b(google|bing|duckduckgo|browser|chrome|edge|firefox|safari)\b/i.test(openTargetLower);
        if (looksLikeDomain || browserNameHit) {
            browserScore += 2;
            nativeScore = Math.max(0, nativeScore - 1);
        }
    }
    const clickScore = countMatches(text, CLICK_PATTERNS);
    const textScore = countMatches(text, TEXT_PATTERNS);

    const runtimeScope = inferRuntimeScope({ browserScore, nativeScore, filesystemScore });
    const interactionMode = inferInteractionMode({ clickScore, textScore });
    const appScope = inferAppScope({ text, runtimeScope });
    const primaryRoute = inferRoute({ browserScore, nativeScore, filesystemScore, navigatorScore, commandName: normalizedCommand });
    const confidence = computeConfidence({ browserScore, nativeScore, filesystemScore, clickScore, textScore, runtimeScope });
    const isAutomationTask = (browserScore + nativeScore + filesystemScore + clickScore + textScore) > 0;

    const reasons = [];
    if (navigatorScore > 0) reasons.push(`navigator_signals:${navigatorScore}`);
    if (browserScore > 0) reasons.push(`browser_signals:${browserScore}`);
    if (nativeScore > 0) reasons.push(`native_signals:${nativeScore}`);
    if (filesystemScore > 0) reasons.push(`filesystem_signals:${filesystemScore}`);
    if (clickScore > 0) reasons.push(`click_signals:${clickScore}`);
    if (textScore > 0) reasons.push(`text_signals:${textScore}`);
    if (appScope === 'multi_app') reasons.push('multi_app_signals');
    if (reasons.length <= 0) reasons.push('fallback_default_signals');

    const sourceCommand = normalizedCommand || 'message';
    const shouldReroute = (
        (sourceCommand === 'browser' || sourceCommand === 'computer' || sourceCommand === 'file' || sourceCommand === 'navigator')
        && sourceCommand !== primaryRoute
        && confidence >= 0.65
    );
    return {
        isAutomationTask,
        primaryRoute,
        appScope,
        runtimeScope,
        interactionMode,
        confidence: Number(confidence.toFixed(2)),
        reasons,
        routingHint: {
            shouldReroute,
            sourceCommand,
            targetCommand: primaryRoute,
            reason: reasons.join(', ')
        }
    };
};

export const resolveWorkflowProfile = (classification = {}) => {
    const rawRoute = sanitize(classification?.primaryRoute).toLowerCase();
    const route = rawRoute === 'navigator'
        ? 'navigator'
        : (rawRoute === 'browser'
            ? 'browser'
            : (rawRoute === 'terminal'
                ? 'terminal'
                : ((rawRoute === 'filesystem' || rawRoute === 'file') ? 'file' : 'computer')));
    const appScope = sanitize(classification?.appScope).toLowerCase() === 'multi_app' ? 'multi_app' : 'single_app';
    const runtimeScope = (() => {
        const value = sanitize(classification?.runtimeScope).toLowerCase();
        if (['browser', 'native', 'mixed'].includes(value)) return value;
        if (route === 'browser') return 'browser';
        return 'native';
    })();
    const interactionMode = (() => {
        const value = sanitize(classification?.interactionMode).toLowerCase();
        if (['text_content', 'click_through', 'mixed'].includes(value)) return value;
        return 'mixed';
    })();

    const profileId = `${route}_${runtimeScope}_${interactionMode}_${appScope}`;
    const strategy = {
        route,
        preferTextActions: interactionMode === 'text_content',
        preferClickActions: interactionMode === 'click_through',
        avoidLoopClicks: interactionMode !== 'text_content',
        enableAppSwitchGuard: appScope === 'multi_app',
        enforceFocusVerification: route === 'computer' || appScope === 'multi_app',
        plannerHints: {
            runtimeScope,
            interactionMode,
            appScope
        }
    };
    return {
        profileId,
        route,
        appScope,
        runtimeScope,
        interactionMode,
        strategy
    };
};

export const buildAutomationProfile = ({ goal, commandName = '' } = {}) => {
    const classification = classifyAutomationTask({ goal, commandName });
    const workflow = resolveWorkflowProfile(classification);
    return {
        classification,
        workflow
    };
};
