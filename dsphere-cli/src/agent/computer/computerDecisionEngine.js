import { requestThroughDoorkeeperIfEnabled } from '../../agentDoorkeeper/wsInvoke.js';
import {
    buildComputerGoalCompletionPromptText,
    buildComputerGoalCompletionRepairPromptText,
    buildComputerStepPlanPromptText
} from '../../automation/prompt/computerDecisionPrompt.js';

const GOAL_CHECK_DEFAULT_FREQUENCY_STEPS = 2;
const GOAL_CHECK_MIN_CONFIDENCE = 0.75;
const DEFAULT_NON_JSON_FALLBACK_WAIT_CAP = 2;
const DEFAULT_PLANNER_RETRY_ATTEMPTS = 4;
const DEFAULT_PLANNER_REPAIR_ATTEMPTS = 3;
const DEFAULT_GOAL_CHECK_RETRY_ATTEMPTS = 3;
const DEFAULT_GOAL_CHECK_REPAIR_ATTEMPTS = 2;
const DEFAULT_PLANNER_REQUEST_TIMEOUT_MS = 120_000;
const DEFAULT_NORMALIZE_REQUEST_TIMEOUT_MS = 90_000;

export const createComputerDecisionEngine = ({
    fsPromises,
    WsClient,
    config,
    sanitize,
    normalizeAction,
    parseJsonFromText,
    extractDecision
}) => {
    const incrementRouteCounter = (perfMetrics, route) => {
        if (!perfMetrics || typeof perfMetrics !== 'object') return;
        if (!perfMetrics.routeCounts || typeof perfMetrics.routeCounts !== 'object') {
            perfMetrics.routeCounts = {};
        }
        const key = sanitize(route || 'unknown_route') || 'unknown_route';
        perfMetrics.routeCounts[key] = Number(perfMetrics.routeCounts[key] || 0) + 1;
    };

    const inferTextInputFromTask = (taskText) => {
        const rawTask = sanitize(taskText);
        if (!rawTask) return '';
        const primaryLine = (
            rawTask.match(/^Task:\s*(.+)$/im)?.[1]
            || rawTask.split('\n').find((line) => sanitize(line))
            || ''
        ).trim();
        if (!primaryLine) return '';
        const explicitQuoted = primaryLine.match(/\b(?:type|write|input|enter)\s+["']([^"']{1,200})["']/i);
        if (explicitQuoted?.[1]) return sanitize(explicitQuoted[1]);
        const explicitPlain = primaryLine.match(/\b(?:type|write|input|enter)\s+(.+)$/i);
        if (explicitPlain?.[1]) {
            return sanitize(explicitPlain[1].replace(/\s+(?:in|into|on|to)\b.*$/i, '').trim());
        }
        return '';
    };

    const inferCalculatorSequenceFromGoal = (taskText) => {
        const raw = sanitize(taskText);
        if (!/\bcalculator\b/i.test(raw)) return [];
        const expr = raw.match(/\bcalculate\s+([0-9]+)\s*([+\-*/x])\s*([0-9]+)\b/i);
        if (!expr?.[1] || !expr?.[2] || !expr?.[3]) return [];
        const left = String(expr[1]).split('');
        const op = expr[2] === 'x' ? '*' : expr[2];
        const right = String(expr[3]).split('');
        return [...left, op, ...right, 'enter'].map((item) => sanitize(item)).filter(Boolean);
    };

    const inferNotepadTextFromGoal = (taskText) => {
        const raw = sanitize(taskText);
        if (!/\bnotepad\b/i.test(raw)) return '';
        const quoted = raw.match(/\b(?:type|write|enter)\b[^"'`]*["'`]{1}([^"'`]{1,300})["'`]{1}/i);
        if (quoted?.[1]) return sanitize(quoted[1]);
        const plain = raw.match(/\b(?:type|write|enter)\b\s+(.+)$/i);
        if (plain?.[1]) return sanitize(plain[1].replace(/\s+(?:in|into|on|to)\b.*$/i, '').trim());
        return '';
    };

    const inferGenericTypingTextFromGoal = (taskText) => {
        const raw = sanitize(taskText);
        if (!raw) return '';
        // Keep this generic: only activate when task explicitly requests typing/input.
        if (!/\b(type|write|input|enter)\b/i.test(raw)) return '';
        return inferTextInputFromTask(raw);
    };

    const extractPlannerText = (payload = {}) => sanitize(
        payload?.answer
        || payload?.planningConversation
        || payload?.aiAnswer
        || payload?.aiPlan
    );

    const buildImagePlannerAttempts = (model = null) => {
        const preferredProvider = sanitize(model?.provider);
        const preferredModelName = sanitize(model?.modelName);
        const attempts = [];
        if (preferredProvider || preferredModelName) {
            attempts.push({
                preferredCategory: 'image',
                preferredProvider,
                preferredModelName
            });
        }
        attempts.push({ preferredCategory: 'image' });
        return attempts;
    };

    const countRecentNonJsonFallbackWaits = (history = []) => {
        const rows = Array.isArray(history) ? history : [];
        let count = 0;
        for (let idx = rows.length - 1; idx >= 0; idx--) {
            const item = rows[idx] || {};
            const actionType = sanitize(item?.actionType).toLowerCase();
            const summary = sanitize(item?.summary || item?.outcome || '');
            if (
                actionType === 'wait'
                && /fallback wait due to non-json planner output/i.test(summary)
            ) {
                count += 1;
                continue;
            }
            break;
        }
        return count;
    };

    const hasTypedExpectedText = (history = [], expectedText = '') => {
        const target = sanitize(expectedText).toLowerCase();
        if (!target) return false;
        const rows = Array.isArray(history) ? history : [];
        return rows.some((item) => {
            if (!item?.ok) return false;
            if (sanitize(item?.actionType).toLowerCase() !== 'keyboard_text') return false;
            return sanitize(item?.text).toLowerCase().includes(target);
        });
    };

    const parsePromptActionCommand = (value) => {
        const raw = sanitize(value);
        if (!raw) return null;
        const lower = raw.toLowerCase();
        if (lower === 'done' || lower === '"done"' || lower === "'done'") {
            return { type: 'finish' };
        }
        const clickHit = lower.match(/^(click|double_click|right_click)\s*\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)$/);
        if (clickHit) {
            const clickType = clickHit[1];
            return {
                type: 'mouse_click',
                x: Number(clickHit[2]),
                y: Number(clickHit[3]),
                button: clickType === 'double_click' ? 'double' : (clickType === 'right_click' ? 'right' : 'left')
            };
        }
        const typeHit = raw.match(/^type\s*\(\s*["']?([\s\S]*?)["']?\s*\)$/i);
        if (typeHit) return { type: 'keyboard_text', text: String(typeHit[1] || '') };
        const pressHit = raw.match(/^press\s*\(\s*["']?([a-z0-9_+\- ]{1,80})["']?\s*\)$/i);
        if (pressHit) return { type: 'key_press', key: sanitize(pressHit[1]) };
        const scrollHit = raw.match(/^scroll\s*\(\s*["']?(up|down)["']?\s*\)$/i);
        if (scrollHit) return { type: 'mouse_scroll', direction: sanitize(scrollHit[1]).toLowerCase() };
        const waitHit = raw.match(/^wait\s*\(\s*([0-9]+(?:\.[0-9]+)?)\s*\)$/i);
        if (waitHit) return { type: 'wait', ms: Math.round(Number(waitHit[1]) * 1000) };
        return null;
    };

    const isExplicitWaitAction = (candidate = {}) => {
        if (!candidate || typeof candidate !== 'object') return false;
        const rawType = sanitize(candidate.type || candidate.actionType || candidate.kind || candidate.action || candidate.name).toLowerCase();
        if (rawType === 'wait') return true;
        const commandLike = sanitize(
            candidate.command
            || candidate.nextStep
            || candidate.next_step
            || candidate.nextAction
            || candidate.next_action
            || candidate.output
            || (typeof candidate.action === 'string' ? candidate.action : '')
        ).toLowerCase();
        return /^wait\s*\(/.test(commandLike);
    };

    const formatValidationErrors = (errors = []) => (
        (Array.isArray(errors) ? errors : [])
            .map((item) => sanitize(item))
            .filter(Boolean)
            .join('; ')
    );

    const validatePlannerDecision = (parsed, rawAiResponse = '') => {
        const errors = [];
        if (!parsed || typeof parsed !== 'object') {
            return { ok: false, error: 'decision_json_missing', errors: ['decision_json_missing'] };
        }
        const done = Boolean(parsed.done);
        const normalized = normalizeAction(parsed.action || parsed);
        if (done || normalized.type === 'finish') return { ok: true, action: normalized, errors };
        if (!parsed.action && typeof parsed.action !== 'string') errors.push('action_missing');
        if (normalized.type === 'wait' && !isExplicitWaitAction(parsed.action || parsed)) errors.push('action_type_unrecognized');
        if (normalized.type === 'keyboard_text' && !sanitize(normalized.text)) errors.push('keyboard_text_missing_text');
        if (normalized.type === 'key_press' && !sanitize(normalized.key)) errors.push('key_press_missing_key');
        if ((normalized.type === 'mouse_click' || normalized.type === 'mouse_move')
            && (!Number.isFinite(Number(normalized.x)) || !Number.isFinite(Number(normalized.y)))) {
            errors.push('mouse_action_missing_coordinates');
        }
        if (normalized.type === 'mouse_scroll' && !['up', 'down'].includes(sanitize(normalized.direction).toLowerCase())) {
            errors.push('mouse_scroll_invalid_direction');
        }
        const aiText = sanitize(rawAiResponse).toLowerCase();
        if (aiText && /\b(not a valid dsphere cli command|command not recognized|unknown command)\b/.test(aiText)) {
            errors.push('command_validation_response');
        }
        if (errors.length > 0) {
            return {
                ok: false,
                error: errors[0] || 'planner_schema_validation_failed',
                errors
            };
        }
        return { ok: true, action: normalized, errors };
    };

    const inferMouseClickFromTask = (taskText) => {
        const rawTask = sanitize(taskText);
        if (!rawTask) return null;
        const primaryLine = (
            rawTask.match(/^Task:\s*(.+)$/im)?.[1]
            || rawTask.split('\n').find((line) => sanitize(line))
            || ''
        ).trim();
        if (!primaryLine) return null;
        const hasClickIntent = /\b(click|tap|press)\b/i.test(primaryLine);
        if (!hasClickIntent) return null;
        const pairPatterns = [
            /\b(?:at|to)\s*\(?\s*(-?\d{1,5})\s*[, ]\s*(-?\d{1,5})\s*\)?/i,
            /\b(?:x|left)\s*[:=]?\s*(-?\d{1,5})\D+(?:y|top)\s*[:=]?\s*(-?\d{1,5})\b/i,
            /\b(-?\d{1,5})\s*,\s*(-?\d{1,5})\b/
        ];
        let x = null;
        let y = null;
        for (const pattern of pairPatterns) {
            const hit = primaryLine.match(pattern);
            if (hit?.[1] && hit?.[2]) {
                x = Number(hit[1]);
                y = Number(hit[2]);
                break;
            }
        }
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        const lower = primaryLine.toLowerCase();
        const button = /\bdouble[- ]?click\b/.test(lower)
            ? 'double'
            : /\bright[- ]?click\b/.test(lower)
                ? 'right'
                : 'left';
        return {
            x: Math.round(x),
            y: Math.round(y),
            button
        };
    };

    const inferActionFromPlannerText = ({ aiText, taskText }) => {
        const raw = sanitize(aiText);
        const lower = raw.toLowerCase();
        if (!raw) return null;
        const directCommand = raw.match(/\b(click|double_click|right_click|type|press|scroll|wait)\s*\([^)]*\)/i)?.[0];
        const parsedDirect = directCommand ? parsePromptActionCommand(directCommand) : null;
        if (parsedDirect) return parsedDirect;
        const waitMention = lower.match(/\bwait\b(?:\s+for)?\s+([0-9]+(?:\.[0-9]+)?)\s*(seconds?|secs?|s)?\b/);
        if (waitMention?.[1]) {
            return { type: 'wait', ms: Math.max(300, Math.round(Number(waitMention[1]) * 1000)) };
        }
        const scrollMention = lower.match(/\bscroll\b.*\b(up|down)\b/);
        if (scrollMention?.[1]) {
            return { type: 'mouse_scroll', direction: sanitize(scrollMention[1]).toLowerCase() };
        }
        const typeQuoted = raw.match(/\btype\b[^"'`]*["'`]{1}([^"'`]{1,120})["'`]{1}/i);
        if (typeQuoted?.[1]) {
            return { type: 'keyboard_text', text: sanitize(typeQuoted[1]) };
        }
        const pressKey = raw.match(/\b(?:press|hit|tap)\b[^"'`]*["'`]{1}([a-z0-9+\-/*=]{1,10})["'`]{1}/i);
        if (pressKey?.[1]) {
            return { type: 'key_press', key: sanitize(pressKey[1]) };
        }
        const calculatorButton = raw.match(/\bclick\b[^"'`]*["'`]{1}([0-9+\-/*=])["'`]{1}\s+button/i);
        const calculatorGoal = /\bcalculator\b/i.test(sanitize(taskText));
        if (calculatorGoal && calculatorButton?.[1]) {
            return { type: 'key_press', key: sanitize(calculatorButton[1]) };
        }
        return null;
    };

    const synthesizeDecisionFromText = ({ aiText, taskText }) => {
        const raw = sanitize(aiText);
        const lower = raw.toLowerCase();
        if (!raw) return null;
        if (/\b(done|completed|complete|goal achieved|no further action)\b/.test(lower)) {
            return {
                done: true,
                summary: sanitize(raw.slice(0, 220)),
                nextGoal: '',
                action: { type: 'finish', summary: 'Fallback: planner text indicates completion.' }
            };
        }
        const inferredFromPlannerText = inferActionFromPlannerText({ aiText: raw, taskText });
        if (inferredFromPlannerText) {
            return {
                done: false,
                summary: sanitize(raw.slice(0, 220)),
                nextGoal: '',
                action: {
                    ...inferredFromPlannerText,
                    summary: `Fallback parsed planner text into ${sanitize(inferredFromPlannerText.type)} action.`
                }
            };
        }
        const inferredClick = inferMouseClickFromTask(taskText);
        if (inferredClick) {
            return {
                done: false,
                summary: 'Fallback: inferred mouse click action from task coordinates.',
                nextGoal: '',
                action: {
                    type: 'mouse_click',
                    x: inferredClick.x,
                    y: inferredClick.y,
                    button: inferredClick.button,
                    summary: `Fallback click at (${inferredClick.x}, ${inferredClick.y}) with ${inferredClick.button} button.`
                }
            };
        }
        const inferredText = inferTextInputFromTask(taskText);
        if (inferredText) {
            return {
                done: false,
                summary: 'Fallback: inferred keyboard input action from task text.',
                nextGoal: '',
                action: {
                    type: 'keyboard_text',
                    text: inferredText,
                    summary: `Fallback type text: "${inferredText}".`
                }
            };
        }
        return {
            done: false,
            summary: 'Fallback: planner returned non-JSON response; waiting briefly.',
            nextGoal: '',
            action: { type: 'wait', ms: 800, summary: 'Fallback wait due to non-JSON planner output.' }
        };
    };

    const buildDeterministicProfileDecision = ({ goal, appContext, history, automationProfile = null }) => {
        const appName = sanitize(appContext?.appName).toLowerCase();
        const safeGoal = sanitize(goal);
        const safeHistory = Array.isArray(history) ? history : [];
        const preferTextActions = Boolean(automationProfile?.workflow?.strategy?.preferTextActions);
        const preferClickActions = Boolean(automationProfile?.workflow?.strategy?.preferClickActions);
        const calculatorSeq = inferCalculatorSequenceFromGoal(safeGoal);
        if (calculatorSeq.length > 0 && appName.includes('calculator')) {
            const performed = safeHistory.filter((item) => sanitize(item?.actionType).toLowerCase() === 'key_press').length;
            const performedText = safeHistory.filter((item) => sanitize(item?.actionType).toLowerCase() === 'keyboard_text').length;
            const progressed = performed + performedText;
            if (progressed >= calculatorSeq.length) return null;
            const nextToken = calculatorSeq[progressed];
            const operatorToken = ['+', '-', '*', '/'].includes(nextToken);
            return {
                ok: true,
                decision: {
                    done: false,
                    summary: operatorToken
                        ? `Deterministic profile: type ${nextToken}.`
                        : `Deterministic profile: press ${nextToken}.`,
                    nextGoal: '',
                    action: normalizeAction({
                        type: operatorToken ? 'keyboard_text' : 'key_press',
                        key: operatorToken ? '' : nextToken,
                        text: operatorToken ? nextToken : '',
                        skipFocusCheck: true,
                        summary: `Deterministic calculator step (${progressed + 1}/${calculatorSeq.length}).`
                    })
                },
                aiModel: null,
                route: 'deterministic.profile',
                promptText: '',
                aiResponseText: ''
            };
        }
        const notepadText = inferNotepadTextFromGoal(safeGoal);
        if (notepadText && appName.includes('notepad')) {
            const alreadyTyped = safeHistory.some((item) => sanitize(item?.actionType).toLowerCase() === 'keyboard_text');
            if (alreadyTyped) return null;
            return {
                ok: true,
                decision: {
                    done: false,
                    summary: 'Deterministic profile: type requested notepad text.',
                    nextGoal: '',
                    action: normalizeAction({
                        type: 'keyboard_text',
                        text: notepadText,
                        skipFocusCheck: true,
                        summary: 'Deterministic notepad typing step.'
                    })
                },
                aiModel: null,
                route: 'deterministic.profile',
                promptText: '',
                aiResponseText: ''
            };
        }
        if (preferTextActions && !preferClickActions) {
            const inferredText = inferGenericTypingTextFromGoal(safeGoal);
            if (inferredText) {
                const alreadyTyped = safeHistory.some((item) => sanitize(item?.actionType).toLowerCase() === 'keyboard_text');
                if (!alreadyTyped) {
                    return {
                        ok: true,
                        decision: {
                            done: false,
                            summary: 'Deterministic profile: text-first typing step.',
                            nextGoal: '',
                            action: normalizeAction({
                                type: 'keyboard_text',
                                text: inferredText,
                                skipFocusCheck: true,
                                summary: 'Text-first deterministic typing step.'
                            })
                        },
                        aiModel: null,
                        route: 'deterministic.profile',
                        promptText: '',
                        aiResponseText: ''
                    };
                }
            }
        }
        return null;
    };

    const normalizeNumericResult = (value) => {
        if (!Number.isFinite(value)) return '';
        if (Number.isInteger(value)) return String(value);
        return String(Number(value.toFixed(6)));
    };

    const inferGoalVerificationSpec = ({ goal, appContext }) => {
        const safeGoal = sanitize(goal);
        const appName = sanitize(appContext?.appName).toLowerCase();
        const calculator = safeGoal.match(/\bcalculate\s+([0-9]+)\s*([+\-*/x])\s*([0-9]+)\b/i);
        if (calculator && (/\bcalculator\b/i.test(safeGoal) || appName.includes('calculator'))) {
            const left = Number(calculator[1]);
            const op = calculator[2] === 'x' ? '*' : calculator[2];
            const right = Number(calculator[3]);
            let result = Number.NaN;
            if (op === '+') result = left + right;
            else if (op === '-') result = left - right;
            else if (op === '*') result = left * right;
            else if (op === '/' && right !== 0) result = left / right;
            const expected = normalizeNumericResult(result);
            if (expected) {
                return {
                    kind: 'calculator_result',
                    expression: `${left} ${op} ${right}`,
                    expected,
                    sequence: [...String(left).split(''), op, ...String(right).split(''), 'enter']
                        .map((item) => sanitize(item).toLowerCase())
                        .filter(Boolean)
                };
            }
        }
        const notepadText = inferNotepadTextFromGoal(safeGoal);
        if (notepadText && (/\bnotepad\b/i.test(safeGoal) || appName.includes('notepad'))) {
            return {
                kind: 'notepad_text',
                expected: sanitize(notepadText).slice(0, 120)
            };
        }
        return null;
    };

    const checkGoalCompletionByResultSignals = ({ verificationSpec, history }) => {
        if (!verificationSpec?.kind) return { complete: false, confidence: 0, evidence: '' };
        const safeHistory = Array.isArray(history) ? history : [];
        if (verificationSpec.kind === 'calculator_result') {
            const tokens = safeHistory
                .filter((item) => Boolean(item?.ok))
                .filter((item) => ['key_press', 'keyboard_text'].includes(sanitize(item?.actionType).toLowerCase()))
                .map((item) => sanitize(item?.key || item?.text).toLowerCase())
                .filter(Boolean);
            const expected = Array.isArray(verificationSpec.sequence)
                ? verificationSpec.sequence.map((item) => sanitize(item).toLowerCase()).filter(Boolean)
                : [];
            if (expected.length <= 0 || tokens.length < expected.length) {
                return { complete: false, confidence: 0, evidence: '' };
            }
            const tail = tokens.slice(-expected.length);
            const matched = expected.every((item, idx) => item === tail[idx]);
            if (!matched) return { complete: false, confidence: 0, evidence: '' };
            return {
                complete: true,
                confidence: 0.88,
                evidence: `Result signal check passed: executed calculator input sequence for "${verificationSpec.expression}".`
            };
        }
        if (verificationSpec.kind === 'notepad_text') {
            const typed = safeHistory
                .filter((item) => Boolean(item?.ok))
                .filter((item) => sanitize(item?.actionType).toLowerCase() === 'keyboard_text')
                .map((item) => sanitize(item?.text))
                .find((text) => text.includes(sanitize(verificationSpec.expected)));
            if (!typed) return { complete: false, confidence: 0, evidence: '' };
            return {
                complete: true,
                confidence: 0.86,
                evidence: `Result signal check passed: typed expected notepad text snippet "${sanitize(verificationSpec.expected)}".`
            };
        }
        return { complete: false, confidence: 0, evidence: '' };
    };

    const validateGoalCheckPayload = (parsed) => {
        if (!parsed || typeof parsed !== 'object') {
            return { ok: false, errors: ['goal_check_json_missing'] };
        }
        const errors = [];
        if (typeof parsed.complete !== 'boolean') errors.push('goal_check_complete_missing');
        if (!Number.isFinite(Number(parsed.confidence))) errors.push('goal_check_confidence_missing');
        if (!sanitize(parsed.evidence || parsed.summary)) errors.push('goal_check_evidence_missing');
        return { ok: errors.length <= 0, errors };
    };

    const requestGoalCompletionCheck = async ({
        verificationSpec,
        screenshotPath,
        model,
        step,
        onAiProgress
    }) => {
        if (!verificationSpec?.kind || !sanitize(screenshotPath)) {
            return { ok: false, complete: false, error: 'missing_goal_verification_context' };
        }
        const ws = new WsClient();
        let prompt = '';
        try {
            const imageBase64 = await fsPromises.readFile(screenshotPath).then((buf) => buf.toString('base64'));
            prompt = buildComputerGoalCompletionPromptText({ verificationSpec });
            onAiProgress?.({
                type: 'ai_interaction',
                stage: 'goal_completion_check_request',
                status: 'running',
                route: 'runner.cli.unknownCommand.plan',
                step: Number(step) || 0,
                provider: sanitize(model?.provider),
                model: sanitize(model?.modelName),
                screenshotPath: sanitize(screenshotPath),
                clientPrompt: prompt,
                aiResponse: '',
                message: `Running goal completion check (${verificationSpec.kind}).`
            });
            const attempts = buildImagePlannerAttempts(model);
            let response = null;
            let lastError = null;
            for (const attempt of attempts) {
                try {
                    response = await requestThroughDoorkeeperIfEnabled(ws, 'runner.cli.unknownCommand.plan', {
                        commandText: prompt,
                        imageInput: { mimeType: 'image/png', dataBase64: imageBase64 },
                        preferredCategory: attempt.preferredCategory,
                        preferredProvider: attempt.preferredProvider,
                        preferredModelName: attempt.preferredModelName
                    }, Math.max(config.requestTimeoutMs, DEFAULT_NORMALIZE_REQUEST_TIMEOUT_MS));
                    break;
                } catch (error) {
                    lastError = error;
                }
            }
            if (!response && lastError) throw lastError;
            const rawText = extractPlannerText(response);
            let latestResponse = response;
            let latestRawText = rawText;
            let parsed = parseJsonFromText(rawText) || extractDecision(response) || {};
            let validated = validateGoalCheckPayload(parsed);
            const goalCheckRetryAttempts = Math.max(
                1,
                Math.min(8, Number(process.env.DSPHERE_COMPUTER_GOAL_CHECK_RETRY_ATTEMPTS || DEFAULT_GOAL_CHECK_RETRY_ATTEMPTS) || DEFAULT_GOAL_CHECK_RETRY_ATTEMPTS)
            );
            for (let attempt = 1; !validated.ok && attempt <= goalCheckRetryAttempts; attempt++) {
                const retryPrompt = [
                    prompt,
                    '',
                    'VALIDATION ERROR (must fix and return strict JSON only):',
                    formatValidationErrors(validated.errors),
                    '',
                    `PreviousResponse: ${latestRawText}`
                ].join('\n');
                const retryAttempts = buildImagePlannerAttempts(model);
                let retried = null;
                let retryError = null;
                for (const retryAttempt of retryAttempts) {
                    try {
                        retried = await requestThroughDoorkeeperIfEnabled(ws, 'runner.cli.unknownCommand.plan', {
                            commandText: retryPrompt,
                            imageInput: { mimeType: 'image/png', dataBase64: imageBase64 },
                            preferredCategory: retryAttempt.preferredCategory,
                            preferredProvider: retryAttempt.preferredProvider,
                            preferredModelName: retryAttempt.preferredModelName
                        }, Math.max(config.requestTimeoutMs, DEFAULT_NORMALIZE_REQUEST_TIMEOUT_MS));
                        break;
                    } catch (error) {
                        retryError = error;
                    }
                }
                if (!retried && retryError) throw retryError;
                latestResponse = retried;
                latestRawText = extractPlannerText(retried);
                parsed = parseJsonFromText(latestRawText) || extractDecision(retried) || {};
                validated = validateGoalCheckPayload(parsed);
            }
            if (!validated.ok && latestRawText) {
                const goalCheckRepairAttempts = Math.max(
                    1,
                    Math.min(6, Number(process.env.DSPHERE_COMPUTER_GOAL_CHECK_REPAIR_ATTEMPTS || DEFAULT_GOAL_CHECK_REPAIR_ATTEMPTS) || DEFAULT_GOAL_CHECK_REPAIR_ATTEMPTS)
                );
                for (let repairAttemptIndex = 1; !validated.ok && repairAttemptIndex <= goalCheckRepairAttempts; repairAttemptIndex++) {
                    const repairAttempts = buildImagePlannerAttempts(model);
                    let repaired = null;
                    let repairError = null;
                    for (const repairAttempt of repairAttempts) {
                        try {
                            repaired = await requestThroughDoorkeeperIfEnabled(ws, 'runner.cli.unknownCommand.plan', {
                                commandText: buildComputerGoalCompletionRepairPromptText({
                                    validationErrors: formatValidationErrors(validated.errors),
                                    plannerOutput: latestRawText
                                }),
                                preferredCategory: repairAttempt.preferredCategory,
                                preferredProvider: repairAttempt.preferredProvider,
                                preferredModelName: repairAttempt.preferredModelName
                            }, Math.max(config.requestTimeoutMs, DEFAULT_NORMALIZE_REQUEST_TIMEOUT_MS));
                            break;
                        } catch (error) {
                            repairError = error;
                        }
                    }
                    if (!repaired && repairError) throw repairError;
                    latestResponse = repaired;
                    latestRawText = extractPlannerText(repaired);
                    parsed = parseJsonFromText(latestRawText) || extractDecision(repaired) || {};
                    validated = validateGoalCheckPayload(parsed);
                }
            }
            if (!validated.ok) {
                return {
                    ok: false,
                    complete: false,
                    confidence: 0,
                    evidence: '',
                    error: 'goal_check_non_json_response',
                    route: 'runner.cli.unknownCommand.plan',
                    aiModel: latestResponse?.aiWorker || response?.aiWorker || null,
                    promptText: prompt,
                    aiResponseText: latestRawText || rawText
                };
            }
            const complete = Boolean(parsed.complete);
            const confidence = Number.isFinite(Number(parsed.confidence))
                ? Math.max(0, Math.min(1, Number(parsed.confidence)))
                : 0;
            const evidence = sanitize(parsed.evidence || parsed.summary || latestRawText || rawText).slice(0, 500);
            return {
                ok: true,
                complete,
                confidence,
                evidence,
                route: 'runner.cli.unknownCommand.plan',
                aiModel: latestResponse?.aiWorker || response?.aiWorker || null,
                promptText: prompt,
                aiResponseText: latestRawText || rawText
            };
        } catch (error) {
            return {
                ok: false,
                complete: false,
                confidence: 0,
                evidence: '',
                error: sanitize(error?.message || error),
                route: 'runner.cli.unknownCommand.plan',
                promptText: prompt,
                aiResponseText: ''
            };
        } finally {
            try { ws.socket?.close(1000, 'computer-goal-check-done'); } catch { /* ignore */ }
            if (ws.closeTimer) clearTimeout(ws.closeTimer);
        }
    };

    const evaluateGoalCompletionForStep = async ({
        verificationSpec,
        screenshotPath,
        model,
        step,
        history,
        onProgress,
        runState,
        forceScreenshotCheck = false,
        minConfidence = GOAL_CHECK_MIN_CONFIDENCE,
        frequencySteps = GOAL_CHECK_DEFAULT_FREQUENCY_STEPS,
        perfMetrics = null
    }) => {
        if (!verificationSpec || !screenshotPath) return { complete: false };
        const cadence = Math.max(1, Number(frequencySteps) || GOAL_CHECK_DEFAULT_FREQUENCY_STEPS);
        const threshold = Math.max(0, Math.min(1, Number(minConfidence) || GOAL_CHECK_MIN_CONFIDENCE));
        const lastStep = Number(runState?.lastScreenshotCheckStep || 0);
        const shouldRunScreenshotCheck = forceScreenshotCheck
            || lastStep <= 0
            || step <= 1
            || (step - lastStep) >= cadence;
        let screenshotChecked = null;
        if (shouldRunScreenshotCheck) {
            screenshotChecked = await requestGoalCompletionCheck({
                verificationSpec,
                screenshotPath,
                model,
                step,
                onAiProgress: onProgress
            });
            incrementRouteCounter(perfMetrics, screenshotChecked?.route || 'runner.cli.unknownCommand.plan');
            if (runState) {
                runState.lastScreenshotCheckStep = step;
                runState.lastScreenshotCheck = screenshotChecked;
            }
            onProgress?.({
                type: 'ai_interaction',
                stage: 'goal_completion_check_response',
                status: screenshotChecked.ok ? 'ok' : 'error',
                route: screenshotChecked.route || 'runner.cli.unknownCommand.plan',
                step,
                provider: sanitize(screenshotChecked?.aiModel?.provider || model?.provider),
                model: sanitize(screenshotChecked?.aiModel?.modelName || model?.modelName),
                screenshotPath,
                clientPrompt: '',
                aiResponse: sanitize(screenshotChecked?.aiResponseText || '').slice(0, 2000),
                message: screenshotChecked.ok
                    ? `Goal check complete=${String(Boolean(screenshotChecked.complete))} confidence=${String(Number(screenshotChecked.confidence || 0).toFixed(2))}.`
                    : `Goal completion check failed: ${sanitize(screenshotChecked.error)}`
            });
            if (screenshotChecked.ok && screenshotChecked.complete) {
                if (Number(screenshotChecked.confidence || 0) >= threshold) {
                    return {
                        complete: true,
                        source: 'screenshot',
                        confidence: Number(screenshotChecked.confidence || 0),
                        summary: sanitize(screenshotChecked.evidence || 'Goal completion verified from screenshot.')
                    };
                }
                onProgress?.({
                    type: 'warning',
                    message: `Goal screenshot check reported completion but confidence (${String(Number(screenshotChecked.confidence || 0).toFixed(2))}) is below threshold (${String(threshold.toFixed(2))}).`
                });
            }
        } else if (runState?.lastScreenshotCheck) {
            onProgress?.({
                type: 'phase',
                message: `Skipped screenshot goal check at step ${step}; using cadence every ${cadence} steps.`
            });
        }
        const signalChecked = checkGoalCompletionByResultSignals({ verificationSpec, history });
        if (signalChecked.complete) {
            return {
                complete: true,
                source: 'result_signal',
                confidence: Number(signalChecked.confidence || 0),
                summary: sanitize(signalChecked.evidence || 'Goal completion verified from result signals.')
            };
        }
        return {
            complete: false,
            source: '',
            confidence: 0,
            summary: '',
            screenshotChecked
        };
    };

    const requestStepDecision = async ({
        taskText,
        screenshotPath,
        model,
        history,
        onAiProgress,
        step,
        perfMetrics = null,
        automationProfile = null
    }) => {
        const inferredTypingText = inferGenericTypingTextFromGoal(taskText);
        const recentNonJsonFallbackWaits = countRecentNonJsonFallbackWaits(history);
        const fallbackWaitCap = Math.max(
            1,
            Math.min(12, Number(process.env.DSPHERE_COMPUTER_NON_JSON_FALLBACK_WAIT_CAP || DEFAULT_NON_JSON_FALLBACK_WAIT_CAP) || DEFAULT_NON_JSON_FALLBACK_WAIT_CAP)
        );
        const hardFallbackEnabled = String(process.env.DSPHERE_COMPUTER_ENABLE_HARD_FALLBACK || 'true').trim().toLowerCase() !== 'false';
        if (inferredTypingText && hasTypedExpectedText(history, inferredTypingText)) {
            incrementRouteCounter(perfMetrics, 'hard.local_fallback');
            return {
                ok: true,
                decision: {
                    done: true,
                    summary: 'Hard local fallback: required text already typed.',
                    nextGoal: '',
                    action: normalizeAction({ type: 'finish', summary: 'Typed text detected; finishing task.' })
                },
                aiModel: null,
                route: 'hard.local_fallback',
                promptText: '',
                aiResponseText: ''
            };
        }
        if (hardFallbackEnabled && inferredTypingText && recentNonJsonFallbackWaits >= 2) {
            incrementRouteCounter(perfMetrics, 'hard.local_fallback');
            return {
                ok: true,
                decision: {
                    done: false,
                    summary: 'Hard local fallback: repeated non-JSON planner output for typing goal.',
                    nextGoal: '',
                    action: normalizeAction({
                        type: 'keyboard_text',
                        text: inferredTypingText,
                        skipFocusCheck: true,
                        summary: `Hard local fallback typing text: "${inferredTypingText}".`
                    })
                },
                aiModel: null,
                route: 'hard.local_fallback',
                promptText: '',
                aiResponseText: ''
            };
        }
        if (hardFallbackEnabled && recentNonJsonFallbackWaits >= fallbackWaitCap) {
            incrementRouteCounter(perfMetrics, 'hard.local_fallback');
            return {
                ok: true,
                decision: {
                    done: true,
                    summary: `Hard local fallback: reached non-JSON fallback wait cap (${fallbackWaitCap}), stopping planner loop.`,
                    nextGoal: '',
                    action: normalizeAction({
                        type: 'finish',
                        summary: 'Hard local fallback finish after repeated non-JSON planner responses.'
                    })
                },
                aiModel: null,
                route: 'hard.local_fallback',
                promptText: '',
                aiResponseText: ''
            };
        }
        const ws = new WsClient();
        let prompt = '';
        try {
            const imageBase64 = await fsPromises.readFile(screenshotPath).then((buf) => buf.toString('base64'));
            prompt = buildComputerStepPlanPromptText({
                taskText,
                automationProfile,
                history
            });
            const imageInput = {
                mimeType: 'image/png',
                dataBase64: imageBase64
            };
            onAiProgress?.({
                type: 'ai_interaction',
                stage: 'computer_step_plan_request',
                status: 'running',
                route: 'runner.cli.unknownCommand.plan',
                step: Number(step) || 0,
                provider: sanitize(model?.provider),
                model: sanitize(model?.modelName),
                screenshotPath: sanitize(screenshotPath),
                clientPrompt: prompt,
                aiResponse: '',
                message: 'AI step planning request sent.'
            });
            const requestUnknownPlanWithFallback = async (commandText, timeoutMs = DEFAULT_PLANNER_REQUEST_TIMEOUT_MS) => {
                const attempts = buildImagePlannerAttempts(model);
                let lastError = null;
                for (const attempt of attempts) {
                    try {
                        const payload = {
                            commandText,
                            imageInput,
                            automationProfile,
                            cliPlannerScope: 'computer'
                        };
                        if (attempt.preferredCategory) payload.preferredCategory = attempt.preferredCategory;
                        if (attempt.preferredProvider) payload.preferredProvider = attempt.preferredProvider;
                        if (attempt.preferredModelName) payload.preferredModelName = attempt.preferredModelName;
                        const response = await requestThroughDoorkeeperIfEnabled(
                            ws,
                            'runner.cli.unknownCommand.plan',
                            payload,
                            Math.max(config.requestTimeoutMs, timeoutMs)
                        );
                        return response;
                    } catch (error) {
                        lastError = error;
                        const msg = sanitize(error?.message || error).toLowerCase();
                        const categoryNotFound = msg.includes('no active ai model found for category');
                        const modelNotFound = msg.includes('no active ai model found');
                        if (!categoryNotFound && !modelNotFound) {
                            throw error;
                        }
                    }
                }
                throw lastError || new Error('No active AI model available for screenshot planning.');
            };
            const response = await requestUnknownPlanWithFallback(prompt, DEFAULT_PLANNER_REQUEST_TIMEOUT_MS);
            incrementRouteCounter(perfMetrics, 'runner.cli.unknownCommand.plan');
            let latestResponse = response;
            let rawAiResponse = extractPlannerText(response);
            let parsed = extractDecision(response);
            let validated = validatePlannerDecision(parsed, rawAiResponse);
            const plannerRetryAttempts = Math.max(
                1,
                Math.min(8, Number(process.env.DSPHERE_COMPUTER_PLANNER_RETRY_ATTEMPTS || DEFAULT_PLANNER_RETRY_ATTEMPTS) || DEFAULT_PLANNER_RETRY_ATTEMPTS)
            );
            for (let attempt = 1; !validated.ok && attempt <= plannerRetryAttempts; attempt++) {
                const validationSummary = formatValidationErrors(validated.errors || [validated.error]);
                const retryPrompt = [
                    prompt,
                    '',
                    'VALIDATION ERROR (must fix and return schema-correct JSON only):',
                    validationSummary || sanitize(validated.error || 'planner_schema_validation_failed'),
                    '',
                    `PreviousResponse: ${rawAiResponse}`
                ].join('\n');
                const retried = await requestUnknownPlanWithFallback(retryPrompt, DEFAULT_NORMALIZE_REQUEST_TIMEOUT_MS);
                incrementRouteCounter(perfMetrics, 'runner.cli.unknownCommand.plan');
                latestResponse = retried;
                rawAiResponse = extractPlannerText(retried);
                parsed = extractDecision(retried)
                    || parseJsonFromText(rawAiResponse);
                validated = validatePlannerDecision(parsed, rawAiResponse);
            }
            if (!validated.ok) {
                const fallbackText = rawAiResponse;
                if (fallbackText) {
                    const plannerRepairAttempts = Math.max(
                        1,
                        Math.min(6, Number(process.env.DSPHERE_COMPUTER_PLANNER_REPAIR_ATTEMPTS || DEFAULT_PLANNER_REPAIR_ATTEMPTS) || DEFAULT_PLANNER_REPAIR_ATTEMPTS)
                    );
                    for (let repairIndex = 1; !validated.ok && repairIndex <= plannerRepairAttempts; repairIndex++) {
                        const normalizePrompt = [
                            'This is internal planner-output normalization, NOT CLI command validation.',
                            'Do NOT mention DSphere command validity/unknown command.',
                            'Convert planner output into STRICT JSON only.',
                            'You must satisfy this schema validation feedback exactly.',
                            `ValidationErrors: ${formatValidationErrors(validated.errors || [validated.error])}`,
                            '{"done":boolean,"summary":string,"nextGoal":string,"action":{"type":"click|double_click|right_click|type|press|scroll|wait|done","x?":number,"y?":number,"text?":string,"key?":string,"direction?":"up|down","seconds?":number}}',
                            `PlannerOutput: ${fallbackText}`
                        ].join('\n');
                        const normalized = await requestUnknownPlanWithFallback(
                            normalizePrompt,
                            DEFAULT_NORMALIZE_REQUEST_TIMEOUT_MS
                        );
                        incrementRouteCounter(perfMetrics, 'runner.cli.unknownCommand.plan');
                        latestResponse = normalized;
                        rawAiResponse = extractPlannerText(normalized);
                        parsed = extractDecision(normalized)
                            || parseJsonFromText(rawAiResponse);
                        validated = validatePlannerDecision(parsed, rawAiResponse);
                        if (validated.ok) break;
                    }
                }
            }
            if (!validated.ok) {
                parsed = synthesizeDecisionFromText({ aiText: rawAiResponse, taskText: prompt });
                validated = validatePlannerDecision(parsed, rawAiResponse);
            }
            if (parsed && typeof parsed === 'object') {
                const inferredClick = inferMouseClickFromTask(prompt);
                const normalized = normalizeAction(parsed.action || parsed);
                const rawSignals = [
                    sanitize(rawAiResponse),
                    sanitize(parsed?.summary),
                    sanitize(parsed?.answer),
                    sanitize(parsed?.reasoning),
                    sanitize(parsed?.planningConversation)
                ].join(' ').toLowerCase();
                const genericPlannerMiss = /\bcould not map\b|\bunknown command\b|\bnot a built-in dsphere command\b/.test(rawSignals);
                const missingConcreteMouse = normalized.type !== 'mouse_click' && normalized.type !== 'mouse_move';
                if (inferredClick && missingConcreteMouse && genericPlannerMiss) {
                    parsed = {
                        done: false,
                        summary: 'Fallback override: inferred click action from coordinate goal.',
                        nextGoal: '',
                        action: {
                            type: 'mouse_click',
                            x: inferredClick.x,
                            y: inferredClick.y,
                            button: inferredClick.button,
                            summary: `Fallback click at (${inferredClick.x}, ${inferredClick.y}) with ${inferredClick.button} button.`
                        }
                    };
                }
            }
            validated = validatePlannerDecision(parsed, rawAiResponse);
            if (!parsed || typeof parsed !== 'object' || !validated.ok) {
                incrementRouteCounter(perfMetrics, 'planner_contract_violation');
                return {
                    ok: false,
                    error: `planner_contract_violation: ${sanitize(validated?.error || 'decision_json_missing')}`,
                    route: 'runner.cli.unknownCommand.plan',
                    promptText: prompt,
                    aiResponseText: rawAiResponse
                };
            }
            return {
                ok: true,
                decision: {
                    done: Boolean(parsed.done) || normalizeAction(parsed.action || parsed).type === 'finish',
                    summary: sanitize(parsed.summary),
                    nextGoal: sanitize(parsed.nextGoal || parsed.next_goal),
                    action: normalizeAction(parsed.action || parsed)
                },
                aiModel: latestResponse?.aiWorker || response?.aiWorker || null,
                route: 'runner.cli.unknownCommand.plan',
                promptText: prompt,
                aiResponseText: rawAiResponse
            };
        } catch (error) {
            const message = sanitize(error?.message || error);
            const lower = message.toLowerCase();
            const timeoutLike = /\btimeout\b|\btimed out\b/.test(lower);
            if (timeoutLike) {
                const sequence = inferCalculatorSequenceFromGoal(taskText);
                const performedKeys = (Array.isArray(history) ? history : [])
                    .filter((item) => sanitize(item?.actionType).toLowerCase() === 'key_press')
                    .length;
                if (sequence.length > 0 && performedKeys >= sequence.length) {
                    incrementRouteCounter(perfMetrics, 'timeout.local_fallback');
                    return {
                        ok: true,
                        decision: {
                            done: true,
                            summary: 'Planner timeout fallback: calculator sequence completed.',
                            nextGoal: '',
                            action: normalizeAction({ type: 'finish' })
                        },
                        aiModel: null,
                        route: 'runner.cli.unknownCommand.plan',
                        promptText: prompt,
                        aiResponseText: ''
                    };
                }
                if (sequence.length > 0 && performedKeys < sequence.length) {
                    incrementRouteCounter(perfMetrics, 'timeout.local_fallback');
                    const nextKey = sequence[performedKeys];
                    return {
                        ok: true,
                        decision: {
                            done: false,
                            summary: `Planner timeout fallback: press ${nextKey}.`,
                            nextGoal: '',
                            action: normalizeAction({
                                type: 'key_press',
                                key: nextKey,
                                summary: `Planner timeout fallback for calculator sequence (${performedKeys + 1}/${sequence.length}).`
                            })
                        },
                        aiModel: null,
                        route: 'runner.cli.unknownCommand.plan',
                        promptText: prompt,
                        aiResponseText: ''
                    };
                }
                return {
                    ok: true,
                    decision: {
                        done: false,
                        summary: 'Planner timeout fallback: wait briefly.',
                        nextGoal: '',
                        action: normalizeAction({
                            type: 'wait',
                            ms: 500,
                            summary: 'Planner timeout fallback wait.'
                        })
                    },
                    aiModel: null,
                    route: 'runner.cli.unknownCommand.plan',
                    promptText: prompt,
                    aiResponseText: ''
                };
            }
            incrementRouteCounter(perfMetrics, 'runner.cli.unknownCommand.plan.error');
            return {
                ok: false,
                error: message,
                route: 'runner.cli.unknownCommand.plan',
                promptText: prompt,
                aiResponseText: ''
            };
        } finally {
            try { ws.socket?.close(1000, 'computer-step-done'); } catch { /* ignore */ }
            if (ws.closeTimer) clearTimeout(ws.closeTimer);
        }
    };

    return {
        requestStepDecision,
        buildDeterministicProfileDecision,
        inferGoalVerificationSpec,
        evaluateGoalCompletionForStep,
        defaults: {
            goalCheckEverySteps: GOAL_CHECK_DEFAULT_FREQUENCY_STEPS,
            goalCheckMinConfidence: GOAL_CHECK_MIN_CONFIDENCE
        }
    };
};
