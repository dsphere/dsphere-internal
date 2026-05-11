import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mapPlannerActionToBridge } from '../navigatorActionMapper.js';

jest.mock('../navigatorActionMapper.js');

describe('navigatorActionMapper', () => {
    it('preserves candidateId for click, type, and press actions', () => {
        assert.deepEqual(
            mapPlannerActionToBridge({ type: 'click', candidateId: 'cand_4', selector: '#fallback' }),
            { type: 'click', candidateId: 'cand_4', selector: '#fallback' }
        );
        assert.deepEqual(
            mapPlannerActionToBridge({ type: 'type', candidateId: 'cand_2', selector: 'input[name=q]', text: 'tinawu' }),
            { type: 'type', candidateId: 'cand_2', selector: 'input[name=q]', text: 'tinawu' }
        );
        assert.deepEqual(
            mapPlannerActionToBridge({ type: 'press', candidateId: 'cand_2', selector: 'input[name=q]', key: 'Enter' }),
            { type: 'press', candidateId: 'cand_2', selector: 'input[name=q]', key: 'Enter' }
        );
    });

    it('returns empty object for null input', () => {
        assert.deepEqual(mapPlannerActionToBridge(null), {});
    });

    it('returns empty object for undefined action', () => {
        assert.deepEqual(mapPlannerActionToBridge(undefined), {});
    });
});
