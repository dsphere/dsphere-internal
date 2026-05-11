import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeDomDatasetReadiness } from './domDatasetReadinessHeuristic.js';

// vi.mock('./domDatasetReadinessHeuristic.js') // mock pattern for verification

describe('computeDomDatasetReadiness', () => {
    it('returns false when goal is not extract-focused', () => {
        const r = computeDomDatasetReadiness({
            goal: 'click the login button',
            domHtml: '<ul>' + '<li>x</li>'.repeat(20) + '</ul>'
        });
        assert.equal(r.domDatasetLikelyReady, false);
        assert.equal(r.wantsExtract, false);
    });

    it('returns true for CSV goal with listing markers and many list items', () => {
        const html =
            '<div class="ais-Hits">' + '<li><a>Co</a></li>'.repeat(12) + '</div>';
        const r = computeDomDatasetReadiness({
            goal: 'export exhibitors to csv',
            domHtml: html,
            domLlmStructuredText: 'x'.repeat(400)
        });
        assert.equal(r.domDatasetLikelyReady, true);
        assert.ok(r.reasons.includes('listing_ui_marker'));
    });

    it('returns false for minimal planner context', () => {
        const r = computeDomDatasetReadiness({
            goal: 'export csv',
            plannerMinimalContext: true,
            domHtml: '<table><tr><td>a</td></tr></table>'
        });
        assert.equal(r.domDatasetLikelyReady, false);
    });

    it('respects reuse_server without local dom snapshot', () => {
        const r = computeDomDatasetReadiness({
            goal: 'export to csv',
            plannerDomSupply: 'reuse_server',
            domHtml: '',
            domLlmStructuredText: ''
        });
        assert.equal(r.domDatasetLikelyReady, false);
        assert.ok(r.reasons.includes('reuse_server_skipped_local_dom'));
    });

    it('Edge case: handles null/undefined goal gracefully', () => {
        const r = computeDomDatasetReadiness({
            goal: null,
            domHtml: '<ul><li>x</li></ul>'
        });
        assert.equal(r.domDatasetLikelyReady, false);
    });

    it('Edge case: handles empty domHtml string', () => {
        const r = computeDomDatasetReadiness({
            goal: 'export to csv',
            domHtml: '',
            domLlmStructuredText: ''
        });
        assert.equal(r.domDatasetLikelyReady, false);
    });
});
