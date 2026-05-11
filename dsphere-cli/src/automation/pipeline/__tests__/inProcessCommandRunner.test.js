import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../../../config.js';
import { setCommandRegistry, runCommandInProcess } from '../inProcessCommandRunner.js';

jest.mock('../inProcessCommandRunner.js');

describe('inProcessCommandRunner', () => {
    let prevInProcessFlag;

    beforeEach(() => {
        prevInProcessFlag = config.inProcessCommandChainEnabled;
    });

    afterEach(() => {
        config.inProcessCommandChainEnabled = prevInProcessFlag;
        setCommandRegistry(null);
    });

    it('returns null when config.inProcessCommandChainEnabled is false', async () => {
        config.inProcessCommandChainEnabled = false;
        setCommandRegistry({
            resolveCommandHandler: () => {
                assert.fail('resolveCommandHandler should not run when flag is off');
            }
        });
        const result = await runCommandInProcess({ commandName: 'any' });
        assert.equal(result, null);
    });

    it('returns null when no registry is set', async () => {
        config.inProcessCommandChainEnabled = true;
        setCommandRegistry(null);
        const result = await runCommandInProcess({ commandName: 'any' });
        assert.equal(result, null);
    });

    it('returns null when command is not found in registry', async () => {
        config.inProcessCommandChainEnabled = true;
        setCommandRegistry({
            resolveCommandHandler: () => null
        });
        const result = await runCommandInProcess({ commandName: 'missing' });
        assert.equal(result, null);
    });

    it('successfully runs a command handler in-process', async () => {
        config.inProcessCommandChainEnabled = true;
        setCommandRegistry({
            resolveCommandHandler: (name) =>
                name === 'demo'
                    ? async ({ flags, positional, argv }) => {
                        console.log('hello');
                        return { value: 42, flags, positional, argv };
                    }
                    : null
        });
        const result = await runCommandInProcess({
            commandName: 'demo',
            args: ['pos1', 'pos2', '--verbose']
        });
        assert.equal(result.ok, true);
        assert.match(result.output, /hello/);
        assert.equal(result.result.value, 42);
        assert.equal(result.result.flags.verbose, true);
        assert.deepEqual(result.result.positional, ['pos1', 'pos2']);
        assert.ok(Array.isArray(result.effectiveArgs));
        assert.ok(Number.isFinite(result.elapsedMs));
    });

    it('catches handler errors and returns ok: false', async () => {
        config.inProcessCommandChainEnabled = true;
        setCommandRegistry({
            resolveCommandHandler: () => async () => {
                throw new Error('handler failed');
            }
        });
        const result = await runCommandInProcess({ commandName: 'boom' });
        assert.equal(result.ok, false);
        assert.equal(result.error, 'handler failed');
        assert.ok(Array.isArray(result.effectiveArgs));
        assert.ok(Number.isFinite(result.elapsedMs));
    });
});
