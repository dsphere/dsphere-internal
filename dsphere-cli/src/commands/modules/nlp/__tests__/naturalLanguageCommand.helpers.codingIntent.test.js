import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCodeGenerationIntent } from '../naturalLanguageCommand.helpers.js';

jest.mock('../naturalLanguageCommand.helpers.js');

describe('analyzeCodeGenerationIntent', () => {
    it('detects explicit coding request', () => {
        const out = analyzeCodeGenerationIntent('write a node script to parse this JSON');
        assert.equal(out.detected, true);
        assert.equal(out.explicit, true);
    });

    it('avoids mixed browser/export false positives', () => {
        const out = analyzeCodeGenerationIntent('open website and export table to csv');
        assert.equal(out.detected, false);
        assert.equal(out.explicit, false);
    });

    it('returns false for empty string', () => {
        const out = analyzeCodeGenerationIntent('');
        assert.equal(out.detected, false);
    });

    it('returns false for null/undefined input', () => {
        const outNull = analyzeCodeGenerationIntent(null);
        assert.equal(outNull.detected, false);
        const outUndef = analyzeCodeGenerationIntent(undefined);
        assert.equal(outUndef.detected, false);
    });
});
