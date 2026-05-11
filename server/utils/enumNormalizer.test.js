
import { jest } from '@jest/globals';
import { 
    normalizeStatus, 
    denormalizeStatus, 
    normalizeJobType, 
    normalizeInterviewType, 
    normalizeSalesChannel, 
    normalizeUnitCategory 
} from './enumNormalizer.js';

jest.mock('./logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

describe('Enum Normalizer Utils', () => {
    describe('normalizeStatus', () => {
        it('should replace spaces with underscores', () => {
            expect(normalizeStatus('In Progress')).toBe('In_Progress');
            expect(normalizeStatus('Not Started')).toBe('Not_Started');
        });

        it('should return input if not string or falsy', () => {
            expect(normalizeStatus(null)).toBeNull();
            expect(normalizeStatus(undefined)).toBeUndefined();
            expect(normalizeStatus(123)).toBe(123);
        });

        it('should handle strings without spaces', () => {
            expect(normalizeStatus('Open')).toBe('Open');
        });
    });

    describe('denormalizeStatus', () => {
        it('should replace underscores with spaces', () => {
            expect(denormalizeStatus('In_Progress')).toBe('In Progress');
            expect(denormalizeStatus('Not_Started')).toBe('Not Started');
        });

        it('should return input if not string or falsy', () => {
            expect(denormalizeStatus(null)).toBeNull();
            expect(denormalizeStatus(undefined)).toBeUndefined();
            expect(denormalizeStatus(123)).toBe(123);
        });

        it('should handle strings without underscores', () => {
            expect(denormalizeStatus('Open')).toBe('Open');
        });
    });

    describe('normalizeJobType', () => {
        it('should normalize known job types', () => {
            expect(normalizeJobType('Full-time')).toBe('Full_time');
            expect(normalizeJobType('Part-time')).toBe('Part_time');
            expect(normalizeJobType('Contract')).toBe('Contract');
            expect(normalizeJobType('Internship')).toBe('Internship');
        });

        it('should fallback to replacing dashes with underscores', () => {
            expect(normalizeJobType('Custom-Type')).toBe('Custom_Type');
        });

        it('should return input if not string or falsy', () => {
            expect(normalizeJobType(null)).toBeNull();
            expect(normalizeJobType(undefined)).toBeUndefined();
            expect(normalizeJobType(123)).toBe(123);
        });
    });

    describe('normalizeInterviewType', () => {
        it('should normalize known interview types', () => {
            expect(normalizeInterviewType('Phone')).toBe('Phone');
            expect(normalizeInterviewType('Video')).toBe('Video');
            expect(normalizeInterviewType('On-site')).toBe('On_site');
        });

        it('should fallback to replacing dashes with underscores', () => {
            expect(normalizeInterviewType('Custom-Type')).toBe('Custom_Type');
        });

        it('should return input if not string or falsy', () => {
            expect(normalizeInterviewType(null)).toBeNull();
            expect(normalizeInterviewType(undefined)).toBeUndefined();
            expect(normalizeInterviewType(123)).toBe(123);
        });
    });

    describe('normalizeSalesChannel', () => {
        it('should replace spaces with underscores', () => {
            expect(normalizeSalesChannel('Online Store')).toBe('Online_Store');
        });

        it('should return input if not string or falsy', () => {
            expect(normalizeSalesChannel(null)).toBeNull();
            expect(normalizeSalesChannel(undefined)).toBeUndefined();
            expect(normalizeSalesChannel(123)).toBe(123);
        });
    });

    describe('normalizeUnitCategory', () => {
        it('should replace spaces with underscores', () => {
            expect(normalizeUnitCategory('Time Based')).toBe('Time_Based');
        });

        it('should return input if not string or falsy', () => {
            expect(normalizeUnitCategory(null)).toBeNull();
            expect(normalizeUnitCategory(undefined)).toBeUndefined();
            expect(normalizeUnitCategory(123)).toBe(123);
        });
    });
});
