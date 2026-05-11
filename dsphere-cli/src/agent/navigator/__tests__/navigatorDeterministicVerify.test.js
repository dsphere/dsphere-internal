import { beforeEach, afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../../../config.js';
import { tryDeterministicVerify } from '../navigatorDeterministicVerify.js';

jest.mock('../navigatorDeterministicVerify.js');

describe('navigatorDeterministicVerify network tier', () => {
    const originalTieredFlag = config.navigatorTieredVerifyEnabled;
    const originalNetworkFlag = config.navigatorNetworkVerificationEnabled;

    beforeEach(() => {
        config.navigatorTieredVerifyEnabled = true;
        config.navigatorNetworkVerificationEnabled = true;
    });

    afterEach(() => {
        config.navigatorTieredVerifyEnabled = originalTieredFlag;
        config.navigatorNetworkVerificationEnabled = originalNetworkFlag;
    });

    it('verifies when required network fingerprints match', () => {
        const result = tryDeterministicVerify(
            { type: 'click', selector: '#save' },
            { url: 'https://app.example.com/orders', html: '<div>before</div>' },
            { url: 'https://app.example.com/orders', html: '<div>before</div>' },
            {
                ok: true,
                networkSummary: {
                    metrics: { total: 1, successCount: 1, errorCount: 0, mutatingCount: 1, highSignalCount: 1 },
                    events: [{ method: 'POST', urlPattern: 'https://api.example.com/orders/:id', statusClass: '2xx', contentType: 'application/json' }],
                    fingerprintMatches: { required: 1, matched: 1, allMatched: true, misses: [] }
                }
            }
        );
        assert.equal(result?.verified, true);
        assert.equal(result?.skipReason, 'network_fingerprint_match');
    });

    it('fails when required network fingerprints are missing', () => {
        const result = tryDeterministicVerify(
            { type: 'press', key: 'Enter' },
            { url: 'https://app.example.com/search', html: '<div>before</div>' },
            { url: 'https://app.example.com/search', html: '<div>before</div>' },
            {
                ok: true,
                networkSummary: {
                    metrics: { total: 1, successCount: 0, errorCount: 1, mutatingCount: 0, highSignalCount: 0 },
                    events: [{ method: 'GET', urlPattern: 'https://api.example.com/search', statusClass: '5xx' }],
                    fingerprintMatches: {
                        required: 1,
                        matched: 0,
                        allMatched: false,
                        misses: [{ id: 'fp_1', method: 'POST', urlPattern: '/orders' }]
                    }
                }
            }
        );
        assert.equal(result?.verified, false);
        assert.equal(result?.skipReason, 'network_fingerprint_miss');
        assert.equal(result?.failureReason, 'network_fingerprint_miss');
    });

    it('verifies by high-signal network evidence without visual change', () => {
        const result = tryDeterministicVerify(
            { type: 'click', selector: '#apply' },
            { url: 'https://app.example.com/list', html: '<div>same</div>' },
            { url: 'https://app.example.com/list', html: '<div>same</div>' },
            {
                ok: true,
                networkSummary: {
                    metrics: { total: 2, successCount: 1, errorCount: 0, mutatingCount: 1, highSignalCount: 1 },
                    events: [{ method: 'POST', urlPattern: 'https://api.example.com/filter/apply', statusClass: '2xx', contentType: 'application/json' }]
                }
            }
        );
        assert.equal(result?.verified, true);
        assert.equal(result?.skipReason, 'network_high_signal');
    });

    it('fails when network window has only failed requests', () => {
        const result = tryDeterministicVerify(
            { type: 'type', selector: '#name', text: 'hello' },
            { url: 'https://app.example.com/form', html: '<div>same</div>' },
            { url: 'https://app.example.com/form', html: '<div>same</div>' },
            {
                ok: true,
                networkSummary: {
                    metrics: { total: 2, successCount: 0, errorCount: 2, mutatingCount: 1, highSignalCount: 0 },
                    events: [{ method: 'POST', urlPattern: 'https://api.example.com/profile', statusClass: '5xx' }]
                }
            }
        );
        assert.equal(result?.verified, false);
        assert.equal(result?.skipReason, 'network_only_errors');
        assert.equal(result?.failureReason, 'network_requests_failed');
    });
});

