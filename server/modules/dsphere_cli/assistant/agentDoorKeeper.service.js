/**
 * AgentDoorKeeper — in-memory orchestration sessions, AI invoke façade, directives for cross-agent handoff.
 * Phase 1: no persistence across server restart.
 */
import crypto from 'crypto';
import * as desktopRunnerService from '../http/dspherecli.service.js';

const SESSION_TTL_MS = Math.max(
    5 * 60 * 1000,
    Number(process.env.DSPHERE_DOORKEEPER_SESSION_TTL_MS) || 45 * 60 * 1000
);
const MAX_EVENTS_PER_SESSION = 500;
const CLICK_FAIL_STREAK_FOR_HANDOFF = Math.max(
    2,
    Math.min(10, Number(process.env.DSPHERE_DOORKEEPER_CLICK_HANDOFF_STREAK) || 3)
);

const sessions = new Map();

const nowMs = () => Date.now();

const normalizeUserId = (value) => {
    const id = String(value ?? '').trim();
    if (!id) throw new Error('userId is required');
    return id;
};

const purgeExpiredSessions = () => {
    const t = nowMs();
    for (const [id, s] of sessions.entries()) {
        if (t > Number(s.expiresAt || 0)) {
            sessions.delete(id);
        }
    }
};

setInterval(purgeExpiredSessions, 60_000).unref?.();

const appendEvent = (session, type, data = {}) => {
    const events = Array.isArray(session.events) ? session.events : [];
    events.push({
        at: new Date().toISOString(),
        type: String(type || 'event'),
        data: data && typeof data === 'object' ? data : {}
    });
    session.events = events.slice(-MAX_EVENTS_PER_SESSION);
};

/**
 * Pure handoff policy (exported for tests).
 * @param {{ agentType: string, failureKind: string, clickFailStreak: number }} input
 * @returns {{ shouldHandoff: boolean, directiveType?: string }}
 */
export const evaluateHandoff = (input = {}) => {
    const agentType = String(input.agentType || '').trim().toLowerCase();
    const failureKind = String(input.failureKind || '').trim().toLowerCase();
    const streak = Math.max(0, Number(input.clickFailStreak) || 0);
    if (agentType === 'browser_extension' && (failureKind === 'dom_click' || failureKind === 'click')) {
        if (streak >= CLICK_FAIL_STREAK_FOR_HANDOFF) {
            return { shouldHandoff: true, directiveType: 'RUN_COMPUTER' };
        }
    }
    if (agentType === 'browser_extension' && failureKind === 'click_xy') {
        return { shouldHandoff: true, directiveType: 'RUN_COMPUTER' };
    }
    return { shouldHandoff: false };
};

const ensureSession = (userId, sessionId) => {
    purgeExpiredSessions();
    const sid = String(sessionId || '').trim();
    if (!sid) throw new Error('sessionId is required');
    const session = sessions.get(sid);
    if (!session) throw new Error('orchestration session not found');
    if (String(session.userId) !== String(userId)) {
        throw new Error('orchestration session is owned by another user');
    }
    session.updatedAt = nowMs();
    session.expiresAt = session.updatedAt + SESSION_TTL_MS;
    return session;
};

export const doorkeeperSessionOpen = async (payload = {}) => {
    const userId = normalizeUserId(payload.userId);
    purgeExpiredSessions();
    const resumeSessionId = String(payload.resumeSessionId || '').trim();
    if (resumeSessionId) {
        const existing = sessions.get(resumeSessionId);
        if (existing && String(existing.userId) === String(userId)) {
            existing.updatedAt = nowMs();
            existing.expiresAt = existing.updatedAt + SESSION_TTL_MS;
            appendEvent(existing, 'session.resumed', {});
            return {
                sessionId: existing.sessionId,
                resumed: true,
                resumeContext: existing.resumeContext || null
            };
        }
    }
    const sessionId = crypto.randomUUID();
    const rootGoal = String(payload.goal || '').trim();
    const t = nowMs();
    const session = {
        sessionId,
        userId,
        rootGoal,
        status: 'active',
        createdAt: t,
        updatedAt: t,
        expiresAt: t + SESSION_TTL_MS,
        bridgeTaskSessionId: String(payload.bridgeTaskSessionId || '').trim() || null,
        work: null,
        events: [],
        clickFailStreak: 0,
        resumeContext: null,
        directive: null
    };
    sessions.set(sessionId, session);
    appendEvent(session, 'session.open', { goal: rootGoal });
    return { sessionId, resumed: false, resumeContext: null };
};

export const doorkeeperSessionGet = async (payload = {}) => {
    const userId = normalizeUserId(payload.userId);
    const session = ensureSession(userId, payload.sessionId);
    return {
        sessionId: session.sessionId,
        userId: session.userId,
        rootGoal: session.rootGoal,
        status: session.status,
        bridgeTaskSessionId: session.bridgeTaskSessionId,
        clickFailStreak: session.clickFailStreak,
        resumeContext: session.resumeContext,
        directive: session.directive,
        events: session.events.slice(-80),
        work: session.work
    };
};

export const doorkeeperWorkEnqueue = async (payload = {}) => {
    const userId = normalizeUserId(payload.userId);
    const session = ensureSession(userId, payload.sessionId);
    session.work = {
        taskType: String(payload.taskType || '').trim(),
        correlationId: String(payload.correlationId || '').trim() || null,
        tabUrl: String(payload.tabUrl || '').trim() || null
    };
    if (payload.bridgeTaskSessionId) {
        session.bridgeTaskSessionId = String(payload.bridgeTaskSessionId).trim();
    }
    appendEvent(session, 'work.enqueue', session.work);
    return { ok: true };
};

const ROUTE_HANDLERS = {
    'extension.planStep': (inner) => desktopRunnerService.planExtensionAutomationStep(inner || {}),
    'browser.plan': (inner) => desktopRunnerService.planBrowserAutomationTask(inner || {}),
    'browser.step': (inner) => desktopRunnerService.decideBrowserAutomationStep(inner || {}),
    'browser.script': (inner) => desktopRunnerService.generateBrowserAutomationScript(inner || {}),
    'terminal.plan': (inner) => desktopRunnerService.planTerminalCliCommand(inner || {}),
    'filesystem.plan': (inner) => desktopRunnerService.planFilesystemCliCommand(inner || {}),
    'unknownCommand.plan': (inner) => desktopRunnerService.planUnknownCliCommand(inner || {}),
    'code.plan': (inner) => desktopRunnerService.planCodeCliCommand(inner || {}),
    'task.classify': (inner) => desktopRunnerService.classifyCliAutomationTask(inner || {}),
    'skills.match': (inner) => desktopRunnerService.matchCliSkillsForGoal(
        inner || {},
        inner?.userId != null ? inner.userId : null
    ),
    'navigator.plan': (inner) => desktopRunnerService.planNavigatorStep(inner || {}),
    'navigator.verify': (inner) => desktopRunnerService.verifyNavigatorStep(inner || {}),
    'navigator.planAndVerify': (inner) => desktopRunnerService.planAndVerifyNavigatorStep(inner || {})
};

export const doorkeeperAiInvoke = async (payload = {}) => {
    const userId = normalizeUserId(payload.userId);
    const route = String(payload.route || '').trim();
    if (!route) throw new Error('route is required');
    const handler = ROUTE_HANDLERS[route];
    if (!handler) throw new Error(`unsupported doorkeeper route: ${route}`);

    const sessionId = String(payload.sessionId || '').trim();
    let session = null;
    if (sessionId) {
        session = ensureSession(userId, sessionId);
        appendEvent(session, 'ai.invoke', { route });
    }

    const inner = payload.innerPayload && typeof payload.innerPayload === 'object'
        ? { ...payload.innerPayload }
        : {};

    const uidNum = parseInt(String(userId), 10);
    if (Number.isFinite(uidNum) && uidNum > 0 && inner.userId == null) {
        inner.userId = uidNum;
    }

    if (session?.resumeContext && typeof session.resumeContext === 'object') {
        inner.doorkeeperContext = {
            ...(inner.doorkeeperContext && typeof inner.doorkeeperContext === 'object' ? inner.doorkeeperContext : {}),
            ...session.resumeContext
        };
    }

    const result = await handler(inner);
    return result;
};

const inferFailureKind = (report = {}) => {
    const ok = report.ok === true || String(report.status || '').toLowerCase() === 'ok';
    if (ok) return 'none';
    const actionType = String(report.actionType || '').trim().toLowerCase();
    const obs = String(report.observation || '').toLowerCase();
    if (actionType === 'click_xy' && (obs.includes('click_xy') || obs.includes('no_element'))) {
        return 'click_xy';
    }
    if (actionType === 'click') {
        if (obs.includes('selector_not_found') || obs.includes('action_execution_failed') || obs.includes('failed')) {
            return 'dom_click';
        }
    }
    return 'other';
};

export const doorkeeperAgentReport = async (payload = {}) => {
    const userId = normalizeUserId(payload.userId);
    const sessionId = String(payload.sessionId || '').trim();
    if (!sessionId) throw new Error('sessionId is required');
    const session = ensureSession(userId, sessionId);

    const agentType = String(payload.agentType || 'browser_extension').trim().toLowerCase();
    const report = {
        step: payload.step,
        actionType: payload.actionType,
        observation: payload.observation,
        ok: payload.ok,
        status: payload.status
    };
    appendEvent(session, 'agent.report', { agentType, ...report });

    const failureKind = String(payload.failureKind || '').trim().toLowerCase()
        || inferFailureKind({ ...report, actionType: payload.actionType, observation: payload.observation });

    if (agentType === 'browser_extension') {
        if (failureKind === 'none' || report.ok === true) {
            session.clickFailStreak = 0;
        } else if (failureKind === 'dom_click' || failureKind === 'click') {
            session.clickFailStreak = Math.max(0, Number(session.clickFailStreak) || 0) + 1;
        } else if (failureKind === 'click_xy') {
            session.clickFailStreak = CLICK_FAIL_STREAK_FOR_HANDOFF;
        }

        const decision = evaluateHandoff({
            agentType: 'browser_extension',
            failureKind: failureKind === 'click' ? 'dom_click' : failureKind,
            clickFailStreak: session.clickFailStreak
        });

        if (decision.shouldHandoff && decision.directiveType === 'RUN_COMPUTER' && !session.directive) {
            const hint = String(payload.hint || payload.text || session.rootGoal || '').trim().slice(0, 400);
            session.directive = {
                id: crypto.randomUUID(),
                type: 'RUN_COMPUTER',
                hint,
                status: 'pending',
                createdAt: new Date().toISOString()
            };
            session.clickFailStreak = 0;
            appendEvent(session, 'directive.enqueued', { type: session.directive.type, hint });
        }
    }

    return {
        ok: true,
        clickFailStreak: session.clickFailStreak,
        directivePending: Boolean(session.directive && session.directive.status === 'pending')
    };
};

export const doorkeeperDirectivePoll = async (payload = {}) => {
    const userId = normalizeUserId(payload.userId);
    const session = ensureSession(userId, payload.sessionId);
    const d = session.directive;
    if (!d || d.status !== 'pending') {
        return { type: 'NONE', directiveId: null };
    }
    d.status = 'dispatched';
    d.dispatchedAt = new Date().toISOString();
    appendEvent(session, 'directive.polled', { directiveId: d.id, type: d.type });
    return {
        type: d.type,
        directiveId: d.id,
        hint: d.hint || ''
    };
};

export const doorkeeperDirectiveAck = async (payload = {}) => {
    const userId = normalizeUserId(payload.userId);
    const session = ensureSession(userId, payload.sessionId);
    const directiveId = String(payload.directiveId || '').trim();
    const d = session.directive;
    if (!d || d.id !== directiveId) {
        throw new Error('directive not found or already cleared');
    }
    const ok = Boolean(payload.ok !== false);
    const outcome = payload.outcome != null ? payload.outcome : {};
    session.directive = null;
    session.resumeContext = {
        lastDirective: d.type,
        directiveId: d.id,
        ok,
        outcome: outcome && typeof outcome === 'object' ? outcome : { message: String(outcome || '') },
        at: new Date().toISOString()
    };
    appendEvent(session, 'directive.acked', { directiveId, ok });
    return { ok: true, resumeContext: session.resumeContext };
};

/** Test helper */
export const __doorkeeperResetForTests = () => {
    sessions.clear();
};
