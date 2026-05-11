import crypto from 'crypto';
import { TASK_KIND, TASK_SOURCE } from './contracts.js';
import { extractPrimaryPageUrl } from '../../commands/modules/nlp/naturalLanguageCommand.helpers.js';

const MESSAGE_COMPUTER_BROWSER_MAX_STEPS = '30';

export const splitShellLikeArgs = (value) => {
    const source = String(value || '').trim();
    if (!source) return [];
    const tokens = [];
    let current = '';
    let quote = null;
    for (let i = 0; i < source.length; i++) {
        const ch = source[i];
        if ((ch === '"' || ch === '\'') && !quote) {
            quote = ch;
            continue;
        }
        if (quote && ch === quote) {
            quote = null;
            continue;
        }
        if (!quote && /\s/.test(ch)) {
            if (current) {
                tokens.push(current);
                current = '';
            }
            continue;
        }
        if (ch === '\\' && i + 1 < source.length) {
            const next = source[i + 1];
            if (next === '"' || next === '\'' || next === '\\') {
                current += next;
                i++;
                continue;
            }
        }
        current += ch;
    }
    if (current) tokens.push(current);
    return tokens;
};

const hasArgFlag = (args = [], flagName) => {
    const n = String(flagName || '').trim().toLowerCase();
    if (!n) return false;
    return args.some((arg) => {
        const v = String(arg || '').trim().toLowerCase();
        return v === n || v.startsWith(`${n}=`);
    });
};

/**
 * Parse planner suggested command lines into runnable DSphere command entries.
 * Keeps behavior parity with `messageCommand` mapping rules.
 */
export const parsePlannerSuggestedCommands = ({
    suggestions = [],
    splitShellLikeArgs: splitTokens = splitShellLikeArgs,
    allowlist,
    messageText = '',
    browserIntentDetected = false,
    manualIntentDetected = false
}) => {
    const lines = Array.isArray(suggestions) ? suggestions : [];
    return lines
        .map((line) => {
            const tokens = splitTokens(line);
            if (tokens.length <= 0) return null;
            const normalized = String(tokens[0] || '').toLowerCase() === 'dsphere'
                ? tokens.slice(1)
                : tokens;
            if (normalized.length <= 0) return null;
            const commandNameRaw = String(normalized[0] || '').trim().toLowerCase();
            if (!commandNameRaw || commandNameRaw === 'message') return null;
            if (!(allowlist instanceof Set) || !allowlist.has(commandNameRaw)) return null;
            const commandName = commandNameRaw === 'code-agent' || commandNameRaw === 'agent:coding'
                ? 'coding-agent'
                : commandNameRaw;
            const commandArgs = normalized.slice(1);
            if (
                browserIntentDetected
                && !manualIntentDetected
                && commandName === 'manual:upload'
                && !hasArgFlag(commandArgs, '--job-id')
            ) {
                return null;
            }
            if (commandName === 'computer') {
                const hasGoalArg = commandArgs.some((arg) => {
                    const v = String(arg || '').trim().toLowerCase();
                    return v === '--goal' || v.startsWith('--goal=') || v === '--goal-file' || v === '--goal-utf8' || v === '--goal-b64';
                });
                if (!hasGoalArg) commandArgs.unshift('--goal', messageText);
            }
            if (commandName === 'filesystem' || commandName === 'file') {
                const hasGoalArg = commandArgs.some((arg) => {
                    const v = String(arg || '').trim().toLowerCase();
                    return v === '--goal' || v.startsWith('--goal=') || v === '--tool' || v.startsWith('--tool=');
                });
                if (!hasGoalArg) commandArgs.unshift('--goal', messageText);
            }
            if (commandName === 'coding-agent') {
                const hasGoalArg = commandArgs.some((arg) => {
                    const v = String(arg || '').trim().toLowerCase();
                    return v === '--goal' || v.startsWith('--goal=');
                });
                if (!hasGoalArg) commandArgs.unshift('--goal', messageText);
            }
            return { source: line, commandName, args: commandArgs };
        })
        .filter(Boolean);
};

const findFirstMatchIndex = (text, patterns = []) => {
    let best = -1;
    for (const pattern of patterns) {
        const match = String(text || '').search(pattern);
        if (match >= 0 && (best < 0 || match < best)) best = match;
    }
    return best;
};

const detectWorkflowDomains = (messageText = '') => {
    const text = String(messageText || '').toLowerCase();
    const browserIndex = findFirstMatchIndex(text, [
        /\bbrowser\b/, /\bnavigate\b/, /\bbaidu\b/, /\bgoogle\b/, /\bwebsite\b/, /https?:\/\//
    ]);
    const fileIndex = findFirstMatchIndex(text, [
        /\bfile\b/, /\bcsv\b/, /\bexport\b/, /\brename\b/, /\bmove\b/, /\bdesktop\b/, /\bfolder\b/
    ]);
    const computerIndex = findFirstMatchIndex(text, [
        /\bwechat\b/, /\bdesktop app\b/, /\bcontact\b/, /\bsend\b/, /\bnotepad\b/, /\bcalculator\b/
    ]);
    const terminalIndex = findFirstMatchIndex(text, [
        /\bterminal\b/, /\bshell\b/, /\bgit\b/, /\bcommand line\b/
    ]);
    const domains = [];
    if (browserIndex >= 0) domains.push({ name: 'browser', index: browserIndex });
    if (fileIndex >= 0) domains.push({ name: 'file', index: fileIndex });
    if (computerIndex >= 0) domains.push({ name: 'computer', index: computerIndex });
    if (terminalIndex >= 0) domains.push({ name: 'terminal', index: terminalIndex });
    return domains.sort((a, b) => a.index - b.index);
};

export const isMultiAgentWorkflowIntent = ({ messageText = '', automationProfile = null } = {}) => {
    const text = String(messageText || '').trim().toLowerCase();
    if (!text) return false;
    const explicitChain = /\b(and then|then|after that|next|finally|之后|然后)\b/.test(text);
    const domainCount = detectWorkflowDomains(text).length;
    const classifierMultiApp = String(automationProfile?.classification?.appScope || '').toLowerCase() === 'multi_app';
    return domainCount >= 2 && (explicitChain || classifierMultiApp);
};

export const dedupeRunnableBySignature = (items = []) => {
    const seen = new Set();
    const out = [];
    for (const item of Array.isArray(items) ? items : []) {
        const key = `${String(item?.commandName || '').toLowerCase()}::${JSON.stringify(item?.args || [])}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(item);
    }
    return out;
};

export const runMessagePlannerWithLoading = async ({
    withLoading,
    topAiPlanner,
    plannerPayload,
    flags = {},
    isRelayProgress = false
}) => {
    if (!flags?.json) console.log('');
    return withLoading(
        'Task Parser — Translating Message Into DSphere Commands',
        () => topAiPlanner.planUnknownCommand(plannerPayload),
        { enabled: !flags?.json || isRelayProgress, force: isRelayProgress, indent: '  ' }
    );
};

const segmentMessageBySequenceMarkers = (messageText = '') => {
    return String(messageText || '')
        .split(/\b(?:and then|then|after that|next|finally)\b|,/i)
        .map((part) => String(part || '').trim())
        .filter(Boolean);
};

const buildDomainGoalMap = (messageText = '') => {
    const segments = segmentMessageBySequenceMarkers(messageText);
    const bucket = new Map();
    for (const segment of segments) {
        const domain = detectWorkflowDomains(segment)[0]?.name || '';
        if (!domain) continue;
        const list = bucket.get(domain) || [];
        list.push(segment);
        bucket.set(domain, list);
    }
    return bucket;
};

export const buildMultiAgentFallbackRunnableCommands = (messageText = '') => {
    const orderedDomains = detectWorkflowDomains(messageText);
    if (orderedDomains.length <= 0) return [];
    const goalMap = buildDomainGoalMap(messageText);
    const resolveGoal = (domainName) => {
        const list = goalMap.get(domainName) || [];
        if (list.length > 0) return list.join(', ');
        return messageText;
    };
    const map = {
        browser: (() => {
            const goal = resolveGoal('browser');
            const url = extractPrimaryPageUrl(goal);
            if (url) {
                return {
                    source: `navigate "${url}" --target "${goal}"`,
                    commandName: 'navigate',
                    args: [url, '--target', goal]
                };
            }
            return {
                source: `computer browser --goal ${goal}`,
                commandName: 'computer',
                args: ['browser', '--goal', goal, '--computer-max-steps', MESSAGE_COMPUTER_BROWSER_MAX_STEPS]
            };
        })(),
        file: {
            source: `file --goal ${resolveGoal('file')}`,
            commandName: 'file',
            args: ['--goal', resolveGoal('file')]
        },
        computer: {
            source: `computer --goal ${resolveGoal('computer')}`,
            commandName: 'computer',
            args: ['--goal', resolveGoal('computer')]
        },
        terminal: {
            source: `terminal --goal ${resolveGoal('terminal')}`,
            commandName: 'terminal',
            args: ['--goal', resolveGoal('terminal')]
        }
    };
    return dedupeRunnableBySignature(
        orderedDomains
            .map((entry) => map[entry.name] || null)
            .filter(Boolean)
    );
};

export const buildMessageTaskSpec = ({ messageText, flags = {}, positional = [] }) => {
    const relayRaw = String(flags?.['relay-job-id'] || flags?.relayJobId || '').trim();
    const taskId = relayRaw ? `relay-${relayRaw}` : `msg-${crypto.randomUUID()}`;
    return {
        taskId,
        source: TASK_SOURCE.CLI_USER,
        kind: TASK_KIND.MESSAGE,
        payload: {
            messageText: String(messageText || '').trim(),
            flags,
            positional
        }
    };
};

export const buildWebCliRelayTaskSpec = ({ job }) => ({
    taskId: `relay-${String(job?.id || crypto.randomUUID())}`,
    source: TASK_SOURCE.QUEUED_SERVER_JOB,
    kind: TASK_KIND.WEB_CLI_RELAY,
    payload: {
        jobId: String(job?.id || '').trim(),
        messageText: String(job?.messageText || '').trim()
    }
});

