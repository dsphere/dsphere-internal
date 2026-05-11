import { jest } from '@jest/globals';
import { normalizeStatus, denormalizeStatus, normalizeJobType, normalizeInterviewType, normalizeSalesChannel, normalizeUnitCategory } from '../../../utils/enumNormalizer.js';

jest.mock('../../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

describe('Enum Normalizer Utils', () => {
    describe('normalizeStatus', () => {
        test('should replace spaces with underscores', () => {
            expect(normalizeStatus('In Progress')).toBe('In_Progress');
            expect(normalizeStatus('Not Started')).toBe('Not_Started');
        });

        test('should handle single word status', () => {
            expect(normalizeStatus('Pending')).toBe('Pending');
        });

        test('should handle non-string or empty inputs', () => {
            expect(normalizeStatus(null)).toBeNull();
            expect(normalizeStatus(undefined)).toBeUndefined();
            expect(normalizeStatus(123)).toBe(123);
        });
    });

    describe('denormalizeStatus', () => {
        test('should replace underscores with spaces', () => {
            expect(denormalizeStatus('In_Progress')).toBe('In Progress');
            expect(denormalizeStatus('Not_Started')).toBe('Not Started');
        });

        test('should handle single word status', () => {
            expect(denormalizeStatus('Pending')).toBe('Pending');
        });

        test('should handle non-string or empty inputs', () => {
            expect(denormalizeStatus(null)).toBeNull();
            expect(denormalizeStatus(undefined)).toBeUndefined();
            expect(denormalizeStatus(123)).toBe(123);
        });
    });

    describe('normalizeJobType', () => {
        test('should map known types correctly', () => {
            expect(normalizeJobType('Full-time')).toBe('Full_time');
            expect(normalizeJobType('Part-time')).toBe('Part_time');
            expect(normalizeJobType('Contract')).toBe('Contract');
            expect(normalizeJobType('Internship')).toBe('Internship');
        });

        test('should normalize unknown types by replacing hyphens with underscores', () => {
            expect(normalizeJobType('Temp-Job')).toBe('Temp_Job');
        });

        test('should handle non-string or empty inputs', () => {
            expect(normalizeJobType(null)).toBeNull();
        });
    });

    describe('normalizeInterviewType', () => {
        test('should map known types correctly', () => {
            expect(normalizeInterviewType('Phone')).toBe('Phone');
            expect(normalizeInterviewType('Video')).toBe('Video');
            expect(normalizeInterviewType('On-site')).toBe('On_site');
        });

        test('should normalize unknown types by replacing hyphens with underscores', () => {
            expect(normalizeInterviewType('In-Person')).toBe('In_Person');
        });

        test('should handle non-string or empty inputs', () => {
            expect(normalizeInterviewType(null)).toBeNull();
        });
    });

    describe('normalizeSalesChannel', () => {
        test('should replace spaces with underscores', () => {
            expect(normalizeSalesChannel('Direct Sales')).toBe('Direct_Sales');
        });

        test('should handle non-string or empty inputs', () => {
            expect(normalizeSalesChannel(null)).toBeNull();
        });
    });

    describe('normalizeUnitCategory', () => {
        test('should replace spaces with underscores', () => {
            expect(normalizeUnitCategory('Length Unit')).toBe('Length_Unit');
        });

        test('should handle non-string or empty inputs', () => {
            expect(normalizeUnitCategory(null)).toBeNull();
        });
    });
});
