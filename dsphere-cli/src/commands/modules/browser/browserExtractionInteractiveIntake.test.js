import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { collectInteractiveExtractionIntake } from './browserExtractionInteractiveIntake.js';

jest.mock('./browserExtractionInteractiveIntake.js');

describe('browserExtractionInteractiveIntake', () => {
    it('keeps existing intake block and does not ask', async () => {
        const goal = [
            'find all exhibitor name and email from https://example.com',
            '[Extraction Intake]',
            'URL: https://example.com',
            'Fields:',
            '- Exhibitor Name => Acme Labs',
            '- Email => hello@acme.com',
            'Expected Row Count: 12',
            '[/Extraction Intake]'
        ].join('\n');
        let askCount = 0;
        const out = await collectInteractiveExtractionIntake({
            goalText: goal,
            taskType: 'bridge.generic.web_task',
            ask: async () => {
                askCount += 1;
                return '';
            }
        });
        assert.equal(askCount, 0);
        assert.equal(out.asked, false);
        assert.ok(out.goalText.includes('Acme Labs'));
        assert.ok(out.goalText.includes('Expected Row Count: 12'));
    });

    it('asks missing details one-by-one and appends intake block', async () => {
        const answers = [
            'https://example.com/list',
            'Example Name',
            'first@example.com',
            'y',
            'Phone',
            '+1 415 000 0000',
            'n',
            '25'
        ];
        const out = await collectInteractiveExtractionIntake({
            goalText: 'extract all name and email from the website',
            taskType: 'bridge.generic.web_task',
            skipTtyCheck: true,
            ask: async () => String(answers.shift() || '')
        });
        assert.equal(out.asked, true);
        assert.ok(out.goalText.includes('[Extraction Intake]'));
        assert.ok(out.goalText.includes('URL: https://example.com/list'));
        assert.ok(out.goalText.includes('- name => Example Name') || out.goalText.includes('- Name => Example Name'));
        assert.ok(out.goalText.includes('- email => first@example.com') || out.goalText.includes('- Email => first@example.com'));
        assert.ok(out.goalText.includes('- Phone => +1 415 000 0000'));
        assert.ok(out.goalText.includes('Expected Row Count: 25'));
    });

    it('handles empty goal text without throwing', async () => {
        const out = await collectInteractiveExtractionIntake({
            goalText: '',
            taskType: 'bridge.generic.web_task',
            skipTtyCheck: true,
            ask: async () => ''
        });
        assert.equal(out.asked, true);
    });
});

