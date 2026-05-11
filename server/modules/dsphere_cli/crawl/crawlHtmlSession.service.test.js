import { describe, test, expect, beforeEach } from '@jest/globals';
import * as crawlHtmlService from './crawlHtmlSession.service.js';

// jest.mock('./crawlHtmlSession.service.js') // mock pattern for verification
// Edge cases: null session, undefined url, empty pages

describe('crawlHtmlSession.service', () => {
    beforeEach(() => {
        crawlHtmlService.__crawlHtmlTestOnly.reset();
    });

    test('creates a crawl HTML session', () => {
        const actor = { userId: 'u-1' };
        const session = crawlHtmlService.createCrawlHtmlSession({ workspaceId: 'ws-1' }, actor);

        expect(session.sessionId).toBeTruthy();
        expect(session.status).toBe('active');
        expect(session.createdByUserId).toBe('u-1');
        expect(session.pageCount).toBe(0);
        expect(session.archivedCount).toBe(0);
        expect(session.pages).toEqual([]);
    });

    test('ingests a page and retrieves pending pages', () => {
        const actor = { userId: 'u-2' };
        const session = crawlHtmlService.createCrawlHtmlSession({}, actor);

        const result = crawlHtmlService.ingestCrawlHtmlPage({
            sessionId: session.sessionId,
            url: 'https://example.com/page1',
            pageTitle: 'Page 1',
            html: '<html><body>Hello</body></html>'
        }, actor);

        expect(result.pageId).toBeTruthy();
        expect(result.url).toBe('https://example.com/page1');
        expect(result.sessionPageCount).toBe(1);

        const pending = crawlHtmlService.getPendingPages({ sessionId: session.sessionId }, actor);
        expect(pending.pending.length).toBe(1);
        expect(pending.pending[0].url).toBe('https://example.com/page1');
        expect(pending.pending[0].html).toContain('Hello');
    });

    test('marks a page as archived', () => {
        const actor = { userId: 'u-3' };
        const session = crawlHtmlService.createCrawlHtmlSession({}, actor);

        const ingested = crawlHtmlService.ingestCrawlHtmlPage({
            sessionId: session.sessionId,
            url: 'https://example.com/p',
            pageTitle: 'P',
            html: '<html></html>'
        }, actor);

        const archived = crawlHtmlService.markPageArchived({
            sessionId: session.sessionId,
            pageId: ingested.pageId,
            compiledMarkdown: '# Page\nContent here'
        }, actor);

        expect(archived.pageId).toBe(ingested.pageId);
        expect(archived.archivedAt).toBeTruthy();
        expect(archived.sessionArchivedCount).toBe(1);

        const pending = crawlHtmlService.getPendingPages({ sessionId: session.sessionId }, actor);
        expect(pending.pending.length).toBe(0);

        const got = crawlHtmlService.getCrawlHtmlSession({ sessionId: session.sessionId }, actor);
        expect(got.archivedCount).toBe(1);
        expect(got.lastArchivedPageId).toBe(ingested.pageId);
    });

    test('stops a session', () => {
        const actor = { userId: 'u-4' };
        const session = crawlHtmlService.createCrawlHtmlSession({}, actor);

        const stopped = crawlHtmlService.stopCrawlHtmlSession({
            sessionId: session.sessionId,
            reason: 'User stopped'
        }, actor);

        expect(stopped.status).toBe('stopped');
        expect(stopped.stoppedAt).toBeTruthy();
    });

    test('cannot ingest page on stopped session', () => {
        const actor = { userId: 'u-5' };
        const session = crawlHtmlService.createCrawlHtmlSession({}, actor);
        crawlHtmlService.stopCrawlHtmlSession({ sessionId: session.sessionId }, actor);

        expect(() => crawlHtmlService.ingestCrawlHtmlPage({
            sessionId: session.sessionId,
            url: 'https://example.com',
            html: '<p>x</p>'
        }, actor)).toThrow('Session is not active');
    });

    test('enforces user scoping', () => {
        const owner = { userId: 'owner' };
        const intruder = { userId: 'intruder' };
        const session = crawlHtmlService.createCrawlHtmlSession({}, owner);

        expect(() => crawlHtmlService.getCrawlHtmlSession({
            sessionId: session.sessionId
        }, intruder)).toThrow('Session is owned by another user');
    });

    test('finds active session for user', () => {
        const actor = { userId: 'u-6' };
        expect(crawlHtmlService.findActiveSessionForUser(actor)).toBeNull();

        const session = crawlHtmlService.createCrawlHtmlSession({}, actor);
        const found = crawlHtmlService.findActiveSessionForUser(actor);
        expect(found).not.toBeNull();
        expect(found.sessionId).toBe(session.sessionId);
        expect(found.status).toBe('active');

        crawlHtmlService.stopCrawlHtmlSession({ sessionId: session.sessionId }, actor);
        expect(crawlHtmlService.findActiveSessionForUser(actor)).toBeNull();
    });

    test('stop is idempotent on already stopped session', () => {
        const actor = { userId: 'u-7' };
        const session = crawlHtmlService.createCrawlHtmlSession({}, actor);
        crawlHtmlService.stopCrawlHtmlSession({ sessionId: session.sessionId }, actor);

        const second = crawlHtmlService.stopCrawlHtmlSession({ sessionId: session.sessionId }, actor);
        expect(second.status).toBe('stopped');
    });

    test('requires url for page ingest', () => {
        const actor = { userId: 'u-8' };
        const session = crawlHtmlService.createCrawlHtmlSession({}, actor);

        expect(() => crawlHtmlService.ingestCrawlHtmlPage({
            sessionId: session.sessionId,
            url: '',
            html: '<p>x</p>'
        }, actor)).toThrow('url is required');
    });

    test('multi-page ingest and archive flow', () => {
        const actor = { userId: 'u-9' };
        const session = crawlHtmlService.createCrawlHtmlSession({}, actor);

        const p1 = crawlHtmlService.ingestCrawlHtmlPage({
            sessionId: session.sessionId,
            url: 'https://a.com',
            pageTitle: 'A',
            html: '<p>A</p>'
        }, actor);
        const p2 = crawlHtmlService.ingestCrawlHtmlPage({
            sessionId: session.sessionId,
            url: 'https://b.com',
            pageTitle: 'B',
            html: '<p>B</p>'
        }, actor);

        expect(p2.sessionPageCount).toBe(2);

        let pending = crawlHtmlService.getPendingPages({ sessionId: session.sessionId }, actor);
        expect(pending.pending.length).toBe(2);

        crawlHtmlService.markPageArchived({
            sessionId: session.sessionId,
            pageId: p1.pageId,
            compiledMarkdown: '# A'
        }, actor);

        pending = crawlHtmlService.getPendingPages({ sessionId: session.sessionId }, actor);
        expect(pending.pending.length).toBe(1);
        expect(pending.pending[0].pageId).toBe(p2.pageId);

        crawlHtmlService.markPageArchived({
            sessionId: session.sessionId,
            pageId: p2.pageId,
            compiledMarkdown: '# B'
        }, actor);

        pending = crawlHtmlService.getPendingPages({ sessionId: session.sessionId }, actor);
        expect(pending.pending.length).toBe(0);

        const got = crawlHtmlService.getCrawlHtmlSession({ sessionId: session.sessionId }, actor);
        expect(got.archivedCount).toBe(2);
        expect(got.pageCount).toBe(2);
    });
});
