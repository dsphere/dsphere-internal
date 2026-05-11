import { describe, it, expect } from '@jest/globals';
import { isIterationTerminalForTaskDropdown, normalizeIterationStatus } from '../iterationStatus';

describe('iterationStatus', () => {
    describe('isIterationTerminalForTaskDropdown', () => {
        it('treats Published, Released, Closed as terminal (not in incomplete bucket)', () => {
            expect(isIterationTerminalForTaskDropdown('Published')).toBe(true);
            expect(isIterationTerminalForTaskDropdown('Released')).toBe(true);
            expect(isIterationTerminalForTaskDropdown('Closed')).toBe(true);
        });

        it('treats active pipeline statuses as non-terminal', () => {
            expect(isIterationTerminalForTaskDropdown('NotStarted')).toBe(false);
            expect(isIterationTerminalForTaskDropdown('InProgress')).toBe(false);
            expect(isIterationTerminalForTaskDropdown('Paused')).toBe(false);
            expect(isIterationTerminalForTaskDropdown('PendingRelease')).toBe(false);
            expect(isIterationTerminalForTaskDropdown('Deploying')).toBe(false);
        });

        it('maps legacy Completed to Published via normalize', () => {
            expect(normalizeIterationStatus('Completed')).toBe('Published');
            expect(isIterationTerminalForTaskDropdown('Completed')).toBe(true);
        });
    });
});
