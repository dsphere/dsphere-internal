/**
 * In-memory session store for browser-extension Crawl HTML mode.
 * Both popup-start and CLI-start converge to the same backend session model.
 */
import crypto from 'crypto';
import { EventEmitter } from 'events';

export const pageIngestEmitter = new EventEmitter();
pageIngestEmitter.setMaxListeners(200);

const SESSION_STATUS = {
    ACTIVE: 'active',
    STOPPED: 'stopped',
    ERROR: 'error'
};

const PAGE_STATUS = {
    CAPTURED: 'captured',
    ARCHIVED: 'archived'
};

const DEFAULT_SESSION_TTL_MS = 60 * 60 * 1000;

const sessions = new Map();

const nowMs = () => Date.now();

const createBridgeError = (code, message) => {
    const error = new Error(message);
    error.code = code;
    return error;
};

const normalizeUserId = (value) => {
    const normalized = String(value || '').trim();
    if (!normalized) throw createBridgeError('crawl_html_auth_required', 'userId is required');
    return normalized;
};

const ensureSessionForUser = ({ sessionId, userId }) => {
    const session = sessions.get(sessionId);
    if (!session) throw createBridgeError('crawl_html_session_not_found', 'Crawl HTML session not found');
    if (String(session.createdByUserId) !== String(userId)) {
        throw createBridgeError('crawl_html_session_forbidden', 'Session is owned by another user');
    }
    return session;
};

const toSessionResponse = (session, { includePageHtml = false } = {}) => {
    const pages = [];
    for (const page of session.pages.values()) {
        const p = {
            pageId: page.pageId,
            url: page.url,
            pageTitle: page.pageTitle,
            status: page.status,
            capturedAt: page.capturedAt,
            archivedAt: page.archivedAt,
            capturePhase: page.capturePhase || 'initial',
            captureComplete: Boolean(page.captureComplete),
            captureCompletedAt: page.captureCompletedAt || null
        };
        if (includePageHtml) {
            p.html = page.html;
            p.navHtml = page.navHtml || '';
        }
        if (page.compiledMarkdown != null) p.compiledMarkdown = page.compiledMarkdown;
        pages.push(p);
    }
    return {
        sessionId: session.sessionId,
        status: session.status,
        createdByUserId: session.createdByUserId,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        stoppedAt: session.stoppedAt,
        pageCount: session.pages.size,
        archivedCount: session.archivedCount,
        lastArchivedPageId: session.lastArchivedPageId,
        logSeq: Number(session.logSeq || 0),
        pages
    };
};

const appendSessionLogEvent = (session, { level = 'info', message = '', at = null } = {}) => {
    const text = String(message || '').trim();
    if (!text) return null;
    const now = nowMs();
    const seq = Number(session.logSeq || 0) + 1;
    const event = {
        seq,
        at: String(at || '').trim() || new Date(now).toISOString(),
        level: String(level || 'info').trim() || 'info',
        message: text
    };
    const nextEvents = Array.isArray(session.logEvents) ? session.logEvents : [];
    nextEvents.push(event);
    session.logEvents = nextEvents.slice(-500);
    session.logSeq = seq;
    session.updatedAt = now;
    return event;
};

export const createCrawlHtmlSession = (input = {}, actor = {}) => {
    const userId = normalizeUserId(actor.userId);
    const now = nowMs();
    const sessionId = crypto.randomUUID();
    const session = {
        sessionId,
        status: SESSION_STATUS.ACTIVE,
        createdByUserId: userId,
        createdAt: now,
        updatedAt: now,
        expiresAt: now + DEFAULT_SESSION_TTL_MS,
        stoppedAt: null,
        pages: new Map(),
        archivedCount: 0,
        lastArchivedPageId: null,
        workspaceId: String(input.workspaceId || '').trim() || null,
        logSeq: 0,
        logEvents: []
    };
    sessions.set(sessionId, session);
    return toSessionResponse(session);
};

export const getCrawlHtmlSession = ({ sessionId }, actor = {}) => {
    const userId = normalizeUserId(actor.userId);
    const session = ensureSessionForUser({ sessionId, userId });
    return toSessionResponse(session);
};

export const ingestCrawlHtmlPage = ({ sessionId, url, pageTitle, html, navHtml, capturePhase }, actor = {}) => {
    const userId = normalizeUserId(actor.userId);
    const session = ensureSessionForUser({ sessionId, userId });
    if (session.status !== SESSION_STATUS.ACTIVE) {
        throw createBridgeError('crawl_html_session_not_active', 'Session is not active');
    }
    const pageUrl = String(url || '').trim();
    if (!pageUrl) throw createBridgeError('crawl_html_url_required', 'url is required');
    const phase = String(capturePhase || 'initial').trim();
    const now = nowMs();

    if (phase === 'incremental') {
        for (const page of session.pages.values()) {
            if (page.url === pageUrl) {
                page.html = String(html || '');
                page.navHtml = String(navHtml || '');
                page.pageTitle = String(pageTitle || '').trim();
                page.status = PAGE_STATUS.CAPTURED;
                page.capturedAt = now;
                page.capturePhase = phase;
                session.updatedAt = now;
                const result = { pageId: page.pageId, url: pageUrl, capturedAt: now, sessionPageCount: session.pages.size };
                pageIngestEmitter.emit(`session:${sessionId}`, { pageId: page.pageId, url: pageUrl, pageTitle: page.pageTitle, html: page.html, navHtml: page.navHtml, capturePhase: phase, capturedAt: now });
                return result;
            }
        }
    }

    const pageId = crypto.randomUUID();
    const page = {
        pageId,
        url: pageUrl,
        pageTitle: String(pageTitle || '').trim(),
        html: String(html || ''),
        navHtml: String(navHtml || ''),
        status: PAGE_STATUS.CAPTURED,
        capturedAt: now,
        capturePhase: phase,
        compiledMarkdown: null,
        archivedAt: null,
        captureComplete: false,
        captureCompletedAt: null
    };
    session.pages.set(pageId, page);
    session.updatedAt = now;
    sessions.set(sessionId, session);
    const result = { pageId, url: pageUrl, capturedAt: now, sessionPageCount: session.pages.size };
    pageIngestEmitter.emit(`session:${sessionId}`, { pageId, url: pageUrl, pageTitle: page.pageTitle, html: page.html, navHtml: page.navHtml, capturePhase: phase, capturedAt: now });
    return result;
};

export const getPendingPages = ({ sessionId, sinceLogSeq = 0 }, actor = {}) => {
    const userId = normalizeUserId(actor.userId);
    const session = ensureSessionForUser({ sessionId, userId });
    const pending = [];
    for (const page of session.pages.values()) {
        if (page.status === PAGE_STATUS.CAPTURED) {
            pending.push({
                pageId: page.pageId,
                url: page.url,
                pageTitle: page.pageTitle,
                html: page.html,
                navHtml: page.navHtml || '',
                capturedAt: page.capturedAt,
                capturePhase: page.capturePhase || 'initial',
                captureComplete: Boolean(page.captureComplete)
            });
        }
    }
    const seqCursor = Number.isFinite(Number(sinceLogSeq))
        ? Math.max(0, Math.floor(Number(sinceLogSeq)))
        : 0;
    const allLogs = Array.isArray(session.logEvents) ? session.logEvents : [];
    const logs = allLogs.filter((item) => Number(item?.seq || 0) > seqCursor);
    return {
        sessionId,
        pending,
        sessionStatus: session.status,
        logSeq: Number(session.logSeq || 0),
        logs
    };
};

export const markPageArchived = ({ sessionId, pageId, compiledMarkdown }, actor = {}) => {
    const userId = normalizeUserId(actor.userId);
    const session = ensureSessionForUser({ sessionId, userId });
    const page = session.pages.get(pageId);
    if (!page) throw createBridgeError('crawl_html_page_not_found', 'Page not found');
    const firstArchive = page.archivedAt == null;
    const now = nowMs();
    page.status = PAGE_STATUS.ARCHIVED;
    page.compiledMarkdown = String(compiledMarkdown || '');
    page.archivedAt = now;
    if (firstArchive) {
        session.archivedCount += 1;
    }
    session.lastArchivedPageId = pageId;
    session.updatedAt = now;
    sessions.set(sessionId, session);
    return {
        pageId,
        url: page.url,
        archivedAt: now,
        sessionArchivedCount: session.archivedCount
    };
};

export const markPageCaptureComplete = ({ sessionId, pageId }, actor = {}) => {
    const userId = normalizeUserId(actor.userId);
    const session = ensureSessionForUser({ sessionId, userId });
    const page = session.pages.get(pageId);
    if (!page) throw createBridgeError('crawl_html_page_not_found', 'Page not found');
    const now = nowMs();
    page.captureComplete = true;
    page.captureCompletedAt = now;
    session.updatedAt = now;
    return {
        pageId,
        url: page.url,
        captureComplete: true,
        captureCompletedAt: now
    };
};

export const stopCrawlHtmlSession = ({ sessionId }, actor = {}) => {
    const userId = normalizeUserId(actor.userId);
    const session = ensureSessionForUser({ sessionId, userId });
    if (session.status !== SESSION_STATUS.ACTIVE) {
        return toSessionResponse(session);
    }
    const now = nowMs();
    session.status = SESSION_STATUS.STOPPED;
    session.stoppedAt = now;
    session.updatedAt = now;
    sessions.set(sessionId, session);
    return toSessionResponse(session);
};

export const appendCrawlHtmlSessionLog = ({ sessionId, level, message, at }, actor = {}) => {
    const userId = normalizeUserId(actor.userId);
    const session = ensureSessionForUser({ sessionId, userId });
    const event = appendSessionLogEvent(session, { level, message, at });
    if (!event) throw createBridgeError('crawl_html_log_message_required', 'log message is required');
    sessions.set(sessionId, session);
    return {
        sessionId,
        logSeq: Number(session.logSeq || 0),
        event
    };
};

export const findActiveSessionForUser = (actor = {}) => {
    const userId = normalizeUserId(actor.userId);
    let bestStopped = null;
    for (const session of sessions.values()) {
        if (String(session.createdByUserId) !== String(userId)) continue;
        if (session.status === SESSION_STATUS.ACTIVE) {
            return toSessionResponse(session);
        }
        if (session.status === SESSION_STATUS.STOPPED && !bestStopped) {
            const hasUnarchived = [...session.pages.values()].some(
                (p) => p.status === PAGE_STATUS.CAPTURED
            );
            if (hasUnarchived) bestStopped = session;
        }
    }
    return bestStopped ? toSessionResponse(bestStopped) : null;
};

export const __crawlHtmlTestOnly = {
    reset() {
        sessions.clear();
    }
};
