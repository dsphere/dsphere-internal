import { requestThroughDoorkeeperIfEnabled } from '../../agentDoorkeeper/wsInvoke.js';
import { getSessionUserId } from '../../sessionStore.js';

export const createApplicationCandidateRequester = ({
    WsClient,
    config,
    sanitize,
    parseJsonFromText,
    extractDecision,
    inferAppNameFromGoalText
}) => async ({ userGoal, model }) => {
    const ws = new WsClient();
    const platform = process.platform === 'win32' ? 'windows' : process.platform;
    const prompt = [
        'Extract desktop application target from user task.',
        'This is an internal extraction call, NOT DSphere CLI command validation.',
        'Do NOT mention unknown/not-recognized DSphere commands.',
        'Return STRICT JSON only:',
        '{"appName":string,"possiblePaths":[string],"keywords":[string],"reason":string}',
        `OS: ${platform}`,
        `UserTask: ${sanitize(userGoal)}`
    ].join('\n');
    try {
        const response = await requestThroughDoorkeeperIfEnabled(ws, 'runner.cli.unknownCommand.plan', {
            userId: getSessionUserId(),
            commandText: prompt,
            preferredCategory: 'plan',
            preferredProvider: sanitize(model?.provider),
            preferredModelName: sanitize(model?.modelName)
        }, Math.max(config.requestTimeoutMs, 90_000));
        const rawAiResponse = sanitize(
            response?.answer
            || response?.planningConversation
            || response?.aiAnswer
            || response?.aiPlan
        );
        let parsed = extractDecision({
            decision: response?.decision,
            answer: rawAiResponse
        }) || parseJsonFromText(rawAiResponse);
        if ((!parsed || typeof parsed !== 'object') && rawAiResponse) {
            const normalized = await requestThroughDoorkeeperIfEnabled(ws, 'runner.cli.unknownCommand.plan', {
                userId: getSessionUserId(),
                commandText: [
                    'This is internal text normalization, NOT CLI command validation.',
                    'Do NOT mention DSphere command validity/unknown command.',
                    'Convert text into STRICT JSON only.',
                    '{"appName":string,"possiblePaths":[string],"keywords":[string],"reason":string}',
                    `Text: ${rawAiResponse}`
                ].join('\n'),
                preferredCategory: 'coding'
            }, Math.max(config.requestTimeoutMs, 45_000));
            parsed = extractDecision(normalized)
                || parseJsonFromText(
                    sanitize(
                        normalized?.answer
                        || normalized?.planningConversation
                        || normalized?.aiAnswer
                        || normalized?.aiPlan
                    )
                );
        }
        let appName = sanitize(parsed?.appName || parsed?.app || parsed?.application);
        if (!appName) {
            appName = inferAppNameFromGoalText(rawAiResponse) || inferAppNameFromGoalText(userGoal);
        }
        const possiblePaths = Array.isArray(parsed?.possiblePaths)
            ? parsed.possiblePaths.map((item) => sanitize(item)).filter(Boolean).slice(0, 8)
            : [];
        const keywords = Array.isArray(parsed?.keywords)
            ? parsed.keywords.map((item) => sanitize(item)).filter(Boolean).slice(0, 8)
            : [];
        return {
            ok: Boolean(appName),
            appName,
            possiblePaths,
            keywords,
            reason: sanitize(parsed?.reason),
            route: 'runner.cli.unknownCommand.plan',
            promptText: prompt,
            aiResponseText: rawAiResponse
        };
    } catch (error) {
        const fallbackAppName = inferAppNameFromGoalText(userGoal);
        return {
            ok: Boolean(fallbackAppName),
            appName: fallbackAppName,
            possiblePaths: [],
            keywords: [],
            reason: sanitize(error?.message || error),
            route: 'runner.cli.unknownCommand.plan',
            promptText: prompt,
            aiResponseText: ''
        };
    } finally {
        try { ws.socket?.close(1000, 'computer-app-candidate-done'); } catch { /* ignore */ }
        if (ws.closeTimer) clearTimeout(ws.closeTimer);
    }
};
