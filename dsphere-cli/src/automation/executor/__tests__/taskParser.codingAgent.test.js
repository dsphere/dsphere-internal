import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parsePlannerSuggestedCommands } from '../taskParser.js';

jest.mock('../taskParser.js');

describe('taskParser coding-agent normalization', () => {
    it('normalizes code-agent alias and injects --goal', () => {
        const out = parsePlannerSuggestedCommands({
            suggestions: ['dsphere code-agent'],
            allowlist: new Set(['code-agent', 'coding-agent']),
            messageText: 'write a node script'
        });
        assert.equal(out.length, 1);
        assert.equal(out[0].commandName, 'coding-agent');
        assert.deepEqual(out[0].args, ['--goal', 'write a node script']);
    });

    it('returns empty array when suggestions is null', () => {
        const out = parsePlannerSuggestedCommands({
            suggestions: null,
            allowlist: new Set(['code-agent']),
            messageText: ''
        });
        assert.deepEqual(out, []);
    });

    it('returns empty array when suggestions is empty', () => {
        const out = parsePlannerSuggestedCommands({
            suggestions: [],
            allowlist: new Set(['code-agent']),
            messageText: ''
        });
        assert.deepEqual(out, []);
    });
});
