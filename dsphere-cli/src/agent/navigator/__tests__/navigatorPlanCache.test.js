import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
    lookupCachedPlan,
    storePlanResponse,
    invalidateCachedPlan,
    clearPlanCache,
    planCacheSize
} from '../navigatorPlanCache.js';

jest.mock('../navigatorPlanCache.js');

describe('navigatorPlanCache', () => {
    beforeEach(() => {
        clearPlanCache();
    });

    it('returns null on cache miss', () => {
        assert.equal(lookupCachedPlan('https://example.com', 'Dashboard', '<div>test</div>'), null);
    });

    it('stores and retrieves a plan response', () => {
        const response = { arrived: false, nextAction: { type: 'click', selector: '#btn' }, confidence: 0.9 };
        storePlanResponse('https://example.com', 'Dashboard', '<div>test</div>', response);
        const cached = lookupCachedPlan('https://example.com', 'Dashboard', '<div>test</div>');
        assert.ok(cached);
        assert.equal(cached.planCacheHit, true);
        assert.equal(cached.confidence, 0.9);
        assert.deepEqual(cached.nextAction, { type: 'click', selector: '#btn' });
    });

    it('returns null for different URL', () => {
        storePlanResponse('https://example.com', 'Dashboard', '<div>test</div>', { arrived: false });
        assert.equal(lookupCachedPlan('https://other.com', 'Dashboard', '<div>test</div>'), null);
    });

    it('returns null for different target', () => {
        storePlanResponse('https://example.com', 'Dashboard', '<div>test</div>', { arrived: false });
        assert.equal(lookupCachedPlan('https://example.com', 'Settings', '<div>test</div>'), null);
    });

    it('invalidates a cached entry', () => {
        storePlanResponse('https://example.com', 'Dashboard', '<div>test</div>', { arrived: false });
        assert.ok(lookupCachedPlan('https://example.com', 'Dashboard', '<div>test</div>'));
        invalidateCachedPlan('https://example.com', 'Dashboard', '<div>test</div>');
        assert.equal(lookupCachedPlan('https://example.com', 'Dashboard', '<div>test</div>'), null);
    });

    it('reports cache size correctly', () => {
        assert.equal(planCacheSize(), 0);
        storePlanResponse('https://a.com', 'A', '<div>a</div>', { arrived: false });
        storePlanResponse('https://b.com', 'B', '<div>b</div>', { arrived: false });
        assert.equal(planCacheSize(), 2);
    });

    it('clears all entries', () => {
        storePlanResponse('https://a.com', 'A', '<div>a</div>', { arrived: false });
        storePlanResponse('https://b.com', 'B', '<div>b</div>', { arrived: false });
        clearPlanCache();
        assert.equal(planCacheSize(), 0);
    });

    it('treats different action-candidate snapshots as distinct cache keys', () => {
        const candidatesA = [{ candidateId: 'cand_1', label: 'Add Customer', selectorHint: '#add-customer', kind: 'click' }];
        const candidatesB = [{ candidateId: 'cand_1', label: 'Save Customer', selectorHint: '#save-customer', kind: 'click' }];
        storePlanResponse(
            'https://example.com',
            'Customers',
            '<div>same dom</div>',
            { arrived: false, nextAction: { type: 'click', candidateId: 'cand_1' } },
            candidatesA
        );
        assert.ok(lookupCachedPlan('https://example.com', 'Customers', '<div>same dom</div>', candidatesA));
        assert.equal(lookupCachedPlan('https://example.com', 'Customers', '<div>same dom</div>', candidatesB), null);
    });
});
