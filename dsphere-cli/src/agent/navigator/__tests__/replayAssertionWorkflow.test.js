import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    evaluateReplayAssertions,
    hasRequiredAssertionFailures,
    normalizeAssertionBundle
} from '../replayAssertionWorkflow.js';

jest.mock('../replayAssertionWorkflow.js');

describe('replayAssertionWorkflow', () => {
    it('handles null assertion bundle', async () => {
        const report = await evaluateReplayAssertions({
            assertions: null,
            replayContext: { finalUrl: '' }
        });
        assert.equal(report.total, 0);
        assert.equal(report.failed, 0);
    });

    it('normalizes valid assertion rules', () => {
        const bundle = normalizeAssertionBundle({
            assertions: [
                { id: 'url-target', type: 'url', operator: 'includes', expected: '/customers' },
                { id: '', type: 'url', expected: '/invalid' }
            ]
        });
        assert.equal(bundle.assertionsVersion, 1);
        assert.equal(bundle.assertions.length, 1);
        assert.equal(bundle.assertions[0].id, 'url-target');
    });

    it('evaluates url/title assertions with pass/fail summary', async () => {
        const report = await evaluateReplayAssertions({
            assertions: [
                { id: 'url-target', type: 'url', operator: 'includes', expected: '/customers', required: true },
                { id: 'title-target', type: 'title', operator: 'equals', expected: 'Customers' }
            ],
            replayContext: {
                finalUrl: 'https://example.test/customers',
                finalTitle: 'Customers'
            }
        });
        assert.equal(report.total, 2);
        assert.equal(report.passed, 2);
        assert.equal(report.failed, 0);
        assert.equal(hasRequiredAssertionFailures(report), false);
    });

    it('detects required assertion failures', async () => {
        const report = await evaluateReplayAssertions({
            assertions: [
                { id: 'url-target', type: 'url', operator: 'includes', expected: '/orders', required: true }
            ],
            replayContext: {
                finalUrl: 'https://example.test/customers',
                finalTitle: 'Customers'
            }
        });
        assert.equal(report.failed, 1);
        assert.equal(report.requiredFailures, 1);
        assert.equal(hasRequiredAssertionFailures(report), true);
    });

    it('evaluates network fingerprint minCount and optional failure behavior', async () => {
        const report = await evaluateReplayAssertions({
            assertions: [
                {
                    id: 'network-required',
                    type: 'networkFingerprint',
                    method: 'GET',
                    urlPattern: '/api/customers',
                    minCount: 2,
                    required: true
                },
                {
                    id: 'network-optional',
                    type: 'networkFingerprint',
                    method: 'POST',
                    urlPattern: '/api/customers',
                    minCount: 1,
                    required: false
                }
            ],
            replayContext: {},
            networkEvents: [
                { method: 'GET', url: 'https://example.test/api/customers?page=1', status: 200 },
                { method: 'GET', url: 'https://example.test/api/customers?page=2', status: 200 }
            ]
        });
        assert.equal(report.total, 2);
        assert.equal(report.passed, 1);
        assert.equal(report.failed, 1);
        assert.equal(report.requiredFailures, 0);
        assert.equal(hasRequiredAssertionFailures(report), false);
    });

    it('fails domText assertion when expected text is missing', async () => {
        const report = await evaluateReplayAssertions({
            assertions: [
                { id: 'dom-check', type: 'domText', operator: 'includes', expected: 'Order Number', required: true, timeoutMs: 1000 }
            ],
            replayContext: {
                finalCompiledMarkdown: '# Customer List\nNo order details shown'
            }
        });
        assert.equal(report.failed, 1);
        assert.equal(report.rules[0].id, 'dom-check');
        assert.equal(report.rules[0].status, 'failed');
    });

    it('evaluates database exists assertion with injected executor', async () => {
        const report = await evaluateReplayAssertions({
            assertions: [
                {
                    id: 'db-exists-check',
                    type: 'database',
                    dbType: 'mysql',
                    databaseLink: 'mysql://db.internal:3306/product_db',
                    dbCredential: { username: 'qa', password: 'secret' },
                    query: 'SELECT id FROM customers WHERE name = "ACME New" LIMIT 1',
                    resultMode: 'exists',
                    expected: 1,
                    operator: 'equals',
                    required: true
                }
            ],
            replayContext: {},
            databaseExecutor: async () => ({
                rows: [{ id: 11 }],
                rowCount: 1
            })
        });
        assert.equal(report.total, 1);
        assert.equal(report.passed, 1);
        assert.equal(report.failed, 0);
    });

    it('fails database assertion when query is missing', async () => {
        const report = await evaluateReplayAssertions({
            assertions: [
                {
                    id: 'db-missing-query',
                    type: 'database',
                    dbType: 'mysql',
                    databaseLink: 'mysql://db.internal:3306/product_db',
                    dbCredential: { username: 'qa', password: 'secret' },
                    resultMode: 'rowCount',
                    expected: 1,
                    operator: 'gte',
                    required: true
                }
            ],
            replayContext: {}
        });
        assert.equal(report.total, 1);
        assert.equal(report.failed, 1);
        assert.equal(report.requiredFailures, 1);
        assert.match(report.rules[0].message, /query is required/i);
    });
});

