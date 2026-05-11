import fs from 'fs/promises';
import path from 'path';
import { WsClient } from '../../wsClient.js';

export const createIntentTools = ({
    extractDecisionJson,
    normalizeString,
    truncate,
    emitAiInteraction = () => {}
}) => {
    const emitAi = (payload = {}) => {
        try { emitAiInteraction(payload); } catch { /* ignore */ }
    };
    const AUTH_KEYWORDS = [
        'login', 'log in', 'signin', 'sign in', 'sign-in', 'authenticate',
        '账号', '账户', '登录', '登入', '注册', '验证码', '短信验证码', '手机验证码',
        '用户名', '密码', '手机号', '邮箱', '忘记密码'
    ];
    const AUTH_URL_HINTS = ['login', 'signin', 'sign-in', 'auth', 'oauth', 'sso', 'passport', 'account', 'user/login', 'users/sign_in'];
    const AUTH_MODAL_HINTS = ['modal', 'dialog', 'popup', 'mask', 'overlay', 'drawer'];
    const BLOCKED_HINTS = ['please sign in', 'need login', '登录后', '请先登录', '无权限', '访问受限', '仅限登录用户'];

    const hasAnyKeyword = (text, keywords) => {
        const haystack = normalizeString(text).toLowerCase();
        if (!haystack) return false;
        return keywords.some((item) => haystack.includes(normalizeString(item).toLowerCase()));
    };

    const inferAuthWallHeuristically = ({ pageUrl = '', pageTitle = '', refs = [] } = {}) => {
        const url = normalizeString(pageUrl).toLowerCase();
        const title = normalizeString(pageTitle);
        const refList = Array.isArray(refs) ? refs : [];
        let score = 0;
        const formFields = [];
        const modalMarkers = [];
        const blockedContentCues = [];

        if (hasAnyKeyword(url, AUTH_URL_HINTS)) score += 2;
        if (hasAnyKeyword(title, AUTH_KEYWORDS)) {
            score += 2;
            blockedContentCues.push(truncate(title, 80));
        }

        const refTextBlob = refList
            .slice(0, 120)
            .map((item) => [
                normalizeString(item.text),
                normalizeString(item.placeholder),
                normalizeString(item.ariaLabel),
                normalizeString(item.name),
                normalizeString(item.id),
                normalizeString(item.className),
                normalizeString(item.type),
                normalizeString(item.role)
            ].filter(Boolean).join(' '))
            .join(' | ');

        if (hasAnyKeyword(refTextBlob, AUTH_KEYWORDS)) score += 2;
        if (hasAnyKeyword(refTextBlob, BLOCKED_HINTS)) {
            score += 2;
            blockedContentCues.push('blocked_content_hint');
        }

        for (const item of refList.slice(0, 120)) {
            const type = normalizeString(item.type).toLowerCase();
            const text = normalizeString(item.text);
            const placeholder = normalizeString(item.placeholder);
            const ariaLabel = normalizeString(item.ariaLabel);
            const name = normalizeString(item.name);
            const id = normalizeString(item.id);
            const className = normalizeString(item.className);
            const role = normalizeString(item.role).toLowerCase();
            const tag = normalizeString(item.tag).toLowerCase();
            const descriptor = `${text} ${placeholder} ${ariaLabel} ${name} ${id} ${className}`.toLowerCase();

            if (type === 'password' || descriptor.includes('password') || descriptor.includes('密码')) {
                score += 3;
                formFields.push('password');
            }
            if (type === 'email' || descriptor.includes('email') || descriptor.includes('邮箱')) {
                score += 2;
                formFields.push('email');
            }
            if (type === 'tel' || descriptor.includes('phone') || descriptor.includes('mobile') || descriptor.includes('手机号')) {
                score += 2;
                formFields.push('phone');
            }
            if (tag === 'input' && hasAnyKeyword(descriptor, ['username', 'user', '账号', '用户名', '登录'])) {
                score += 2;
                formFields.push('username');
            }
            if (hasAnyKeyword(descriptor, AUTH_MODAL_HINTS) || (role && AUTH_MODAL_HINTS.some((k) => role.includes(k)))) {
                score += 1;
                modalMarkers.push(truncate(`${tag || 'node'}:${className || role || id}`, 80));
            }
            if (hasAnyKeyword(descriptor, BLOCKED_HINTS)) {
                score += 1;
                blockedContentCues.push(truncate(text || placeholder || ariaLabel || name || id, 80));
            }
        }

        const uniq = (arr, n) => Array.from(new Set((Array.isArray(arr) ? arr : []).filter(Boolean))).slice(0, n);
        const detected = score >= 4 || (formFields.includes('password') && score >= 3);
        const confidence = Math.max(0, Math.min(1, score / 8));
        return {
            auth_gate_detected: detected,
            confidence,
            url_pattern: hasAnyKeyword(url, AUTH_URL_HINTS) ? truncate(url, 120) : '',
            form_fields: uniq(formFields, 8),
            modal_markers: uniq(modalMarkers, 8),
            blocked_content_cues: uniq(blockedContentCues, 8),
            reason: detected ? `heuristic_auth_score_${String(score)}` : `heuristic_no_auth_${String(score)}`
        };
    };

    const requestVisualIntentTarget = async ({
        goal,
        intent,
        pageUrl,
        pageTitle,
        query = '',
        screenshotPath = '',
        refs = [],
        timeoutMs = 20000
    }) => {
        const ws = new WsClient();
        try {
            const compactRefs = (Array.isArray(refs) ? refs : []).slice(0, 80).map((item) => ({
                ref: item.ref,
                tag: item.tag,
                role: item.role,
                type: item.type,
                text: truncate(item.text, 90),
                placeholder: truncate(item.placeholder, 60),
                ariaLabel: truncate(item.ariaLabel, 60),
                name: truncate(item.name, 40),
                id: truncate(item.id, 40),
                className: truncate(item.className, 60),
                rect: item.rect
            }));
            const prompt = [
                'You are a browser element grounding assistant.',
                'Task: pick the best target element ref for the requested intent.',
                'Return STRICT JSON only: {"ref":"rN","confidence":0.0-1.0,"reason":"short"}',
                'If no suitable target, return: {"ref":"","confidence":0,"reason":"not_found"}',
                `Intent: ${intent}`,
                `Goal: ${goal}`,
                `Query: ${query}`,
                `Page URL: ${pageUrl}`,
                `Page Title: ${pageTitle}`,
                `Screenshot Path: ${screenshotPath}`,
                'Visible Element Refs:',
                JSON.stringify(compactRefs, null, 2)
            ].join('\n');
            let response = null;
            try {
                const startedAt = Date.now();
                response = await ws.request(
                    'runner.cli.unknownCommand.plan',
                    { commandText: prompt, preferredCategory: 'plan' },
                    timeoutMs
                );
                emitAi({
                    stage: 'visual_intent',
                    route: 'runner.cli.unknownCommand.plan',
                    status: 'ok',
                    elapsedMs: Date.now() - startedAt
                });
            } catch {
                const startedAt = Date.now();
                response = await ws.request(
                    'runner.cli.browser.plan',
                    { goal, commandText: prompt },
                    timeoutMs
                );
                emitAi({
                    stage: 'visual_intent',
                    route: 'runner.cli.browser.plan',
                    status: 'ok',
                    elapsedMs: Date.now() - startedAt
                });
            }
            const parsed = extractDecisionJson(
                response?.decision
                || response?.answer
                || response?.planningConversation
                || response?.aiPlan
                || response?.aiAnswer
            );
            const ref = normalizeString(parsed?.ref);
            const confidence = Number(parsed?.confidence);
            return {
                ref,
                confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0,
                reason: truncate(parsed?.reason, 120)
            };
        } catch {
            emitAi({
                stage: 'visual_intent',
                route: 'runner.cli.browser.plan',
                status: 'error',
                error: 'visual_intent_failed'
            });
            return { ref: '', confidence: 0, reason: 'visual_intent_failed' };
        } finally {
            try { ws.socket?.close(1000, 'visual-intent-done'); } catch { /* ignore */ }
            if (ws.closeTimer) clearTimeout(ws.closeTimer);
        }
    };

    const detectAuthWall = async ({
        goal = '',
        pageUrl = '',
        pageTitle = '',
        screenshotPath = '',
        refs = [],
        multimodalModel = null,
        timeoutMs = 15000
    } = {}) => {
        const heuristic = inferAuthWallHeuristically({ pageUrl, pageTitle, refs });
        const filePath = normalizeString(screenshotPath);
        if (!filePath) {
            return heuristic.auth_gate_detected
                ? heuristic
                : {
                    ...heuristic,
                    reason: heuristic.reason === 'heuristic_no_auth_0' ? 'missing_screenshot' : heuristic.reason
                };
        }
        let imageBase64 = '';
        try {
            imageBase64 = (await fs.readFile(filePath)).toString('base64');
        } catch {
            return heuristic.auth_gate_detected
                ? heuristic
                : {
                    ...heuristic,
                    reason: heuristic.reason === 'heuristic_no_auth_0' ? 'screenshot_read_failed' : heuristic.reason
                };
        }
        const ext = path.extname(filePath).toLowerCase();
        const mimeType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
        const compactRefs = (Array.isArray(refs) ? refs : []).slice(0, 80).map((item) => ({
            ref: item.ref,
            tag: item.tag,
            role: item.role,
            type: item.type,
            text: truncate(item.text, 80),
            placeholder: truncate(item.placeholder, 60),
            ariaLabel: truncate(item.ariaLabel, 60),
            name: truncate(item.name, 40),
            id: truncate(item.id, 40),
            className: truncate(item.className, 60)
        }));
        const ws = new WsClient();
        try {
            const prompt = [
                'You are detecting whether current page is blocked by authentication wall/sign-in requirement.',
                'Return STRICT JSON only with schema:',
                '{"auth_gate_detected":boolean,"confidence":0..1,"url_pattern":string,"form_fields":[string],"modal_markers":[string],"blocked_content_cues":[string],"reason":string}',
                'Rules:',
                '- auth_gate_detected=true if sign-in modal/page blocks target content navigation.',
                '- Keep arrays concise and specific.',
                `Goal: ${goal}`,
                `Page URL: ${pageUrl}`,
                `Page Title: ${pageTitle}`,
                'Visible refs summary:',
                JSON.stringify(compactRefs, null, 2)
            ].join('\n');
            const payload = {
                commandText: prompt,
                preferredCategory: 'image',
                preferredProvider: normalizeString(multimodalModel?.provider),
                preferredModelName: normalizeString(multimodalModel?.modelName),
                imageInput: {
                    mimeType,
                    dataBase64: imageBase64
                }
            };
            let response = null;
            try {
                const startedAt = Date.now();
                response = await ws.request('runner.cli.unknownCommand.plan', payload, timeoutMs);
                emitAi({
                    stage: 'auth_wall_detection',
                    route: 'runner.cli.unknownCommand.plan',
                    status: 'ok',
                    elapsedMs: Date.now() - startedAt,
                    multimodal: true,
                    model: normalizeString(multimodalModel?.modelName),
                    provider: normalizeString(multimodalModel?.provider)
                });
            } catch {
                const startedAt = Date.now();
                response = await ws.request(
                    'runner.cli.browser.plan',
                    {
                        goal,
                        commandText: prompt,
                        preferredCategory: 'image',
                        preferredProvider: normalizeString(multimodalModel?.provider),
                        preferredModelName: normalizeString(multimodalModel?.modelName),
                        imageInput: {
                            mimeType,
                            dataBase64: imageBase64
                        }
                    },
                    timeoutMs
                );
                emitAi({
                    stage: 'auth_wall_detection',
                    route: 'runner.cli.browser.plan',
                    status: 'ok',
                    elapsedMs: Date.now() - startedAt,
                    multimodal: true,
                    model: normalizeString(multimodalModel?.modelName),
                    provider: normalizeString(multimodalModel?.provider)
                });
            }
            const parsed = extractDecisionJson(
                response?.decision
                || response?.answer
                || response?.planningConversation
                || response?.aiPlan
                || response?.aiAnswer
            ) || {};
            const rawText = normalizeString(
                response?.decision
                || response?.answer
                || response?.planningConversation
                || response?.aiPlan
                || response?.aiAnswer
            ).toLowerCase();
            const rawDetected = /"auth_gate_detected"\s*:\s*true/.test(rawText) || /"isauthwall"\s*:\s*true/.test(rawText);
            const detected = parsed?.auth_gate_detected === true || parsed?.isAuthWall === true || parsed?.detected === true || rawDetected;
            const confidenceRaw = Number(parsed?.confidence);
            const aiResult = {
                auth_gate_detected: Boolean(detected),
                confidence: Number.isFinite(confidenceRaw) ? Math.max(0, Math.min(1, confidenceRaw)) : 0,
                url_pattern: normalizeString(parsed?.url_pattern || parsed?.urlPattern || parsed?.url_hint || ''),
                form_fields: (Array.isArray(parsed?.form_fields) ? parsed.form_fields : Array.isArray(parsed?.formFields) ? parsed.formFields : [])
                    .map((item) => truncate(item, 80))
                    .filter(Boolean)
                    .slice(0, 8),
                modal_markers: (Array.isArray(parsed?.modal_markers) ? parsed.modal_markers : Array.isArray(parsed?.modalMarkers) ? parsed.modalMarkers : [])
                    .map((item) => truncate(item, 80))
                    .filter(Boolean)
                    .slice(0, 8),
                blocked_content_cues: (Array.isArray(parsed?.blocked_content_cues) ? parsed.blocked_content_cues : Array.isArray(parsed?.blockedContentCues) ? parsed.blockedContentCues : [])
                    .map((item) => truncate(item, 100))
                    .filter(Boolean)
                    .slice(0, 8),
                reason: truncate(parsed?.reason || '', 180)
            };
            if (aiResult.auth_gate_detected) return aiResult;
            if (heuristic.auth_gate_detected) {
                return {
                    ...heuristic,
                    reason: `heuristic_override_after_ai:${heuristic.reason}`
                };
            }
            return aiResult;
        } catch {
            emitAi({
                stage: 'auth_wall_detection',
                route: 'runner.cli.browser.plan',
                status: 'error',
                error: 'auth_detection_failed'
            });
            return heuristic.auth_gate_detected
                ? {
                    ...heuristic,
                    reason: `heuristic_after_ai_error:${heuristic.reason}`
                }
                : {
                    ...heuristic,
                    reason: 'auth_detection_failed'
                };
        } finally {
            try { ws.socket?.close(1000, 'auth-detection-done'); } catch { /* ignore */ }
            if (ws.closeTimer) clearTimeout(ws.closeTimer);
        }
    };

    return {
        detectAuthWall,
        requestVisualIntentTarget
    };
};
