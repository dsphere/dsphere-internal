import { jest, describe, test, expect } from '@jest/globals';
import { parseJsonObjectFromText } from '../../../modules/dsphere_cli/shared/dspherecli.shared.js';

jest.mock('../../../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

describe('parseJsonObjectFromText', () => {
    test('balanced braces: ignores earlier { in prose before real planner JSON', () => {
        const json = '{"done":false,"nextAction":{"type":"emit_extracted_data","columns":["A"],"rows":[["b"]]}}';
        const text = 'Wrong: { "foo": 1 } in prose\n`</think>`\n' + json;
        const o = parseJsonObjectFromText(text);
        expect(o?.nextAction?.type).toBe('emit_extracted_data');
        expect(o?.nextAction?.rows).toEqual([['b']]);
    });

    test('balanced braces: extracts planner object when trailing non-JSON exists', () => {
        const text = 'preamble\n{"done":false,"nextAction":{"type":"wait","seconds":1}}\n trailing junk';
        const o = parseJsonObjectFromText(text);
        expect(o?.nextAction?.type).toBe('wait');
    });

    test('handles empty string input', () => {
        const o = parseJsonObjectFromText('');
        expect(o).toBeNull();
    });

    test('handles invalid JSON gracefully', () => {
        const o = parseJsonObjectFromText('not valid json at all');
        expect(o).toBeNull();
    });

    test('handles text with only whitespace', () => {
        const o = parseJsonObjectFromText('   \n\t  ');
        expect(o).toBeNull();
    });
});
