import { describe, it, expect, beforeEach } from '@jest/globals';
import { DLPScanner } from '../dlp/dlpScanner.js';
import {
    EmailDetector,
    PhoneDetector,
    CreditCardDetector,
    APIKeyDetector,
    CustomRegexDetector,
} from '../dlp/detectors.js';

describe('DLP Detectors', () => {
    describe('EmailDetector', () => {
        const detector = new EmailDetector({ action: 'mask' });

        it('should detect email addresses', () => {
            const content = 'Contact me at john.doe@example.com for more info.';
            const findings = detector.detect(content);
            
            expect(findings).toHaveLength(1);
            expect(findings[0].type).toBe('email');
            expect(findings[0].match).toBe('john.doe@example.com');
        });

        it('should detect multiple emails', () => {
            const content = 'Email: admin@test.org and support@company.co.uk';
            const findings = detector.detect(content);
            
            expect(findings).toHaveLength(2);
        });

        it('should not detect invalid emails', () => {
            const content = 'This is not an email: test@';
            const findings = detector.detect(content);
            
            expect(findings).toHaveLength(0);
        });
    });

    describe('PhoneDetector', () => {
        const detector = new PhoneDetector({ action: 'mask' });

        it('should detect US phone numbers', () => {
            const content = 'Call me at (555) 123-4567';
            const findings = detector.detect(content);
            
            expect(findings.length).toBeGreaterThanOrEqual(1);
            expect(findings[0].type).toBe('phone');
        });

        it('should detect Chinese mobile numbers', () => {
            const content = 'My number is 13812345678';
            const findings = detector.detect(content);
            
            expect(findings.length).toBeGreaterThanOrEqual(1);
        });
    });

    describe('CreditCardDetector', () => {
        const detector = new CreditCardDetector({ action: 'block' });

        it('should detect valid Visa card number', () => {
            const content = 'Card: 4532015112830366';
            const findings = detector.detect(content);
            
            expect(findings).toHaveLength(1);
            expect(findings[0].type).toBe('credit_card');
        });

        it('should detect card with spaces', () => {
            const content = 'Card: 4532 0151 1283 0366';
            const findings = detector.detect(content);
            
            expect(findings).toHaveLength(1);
        });

        it('should not detect invalid card numbers', () => {
            const content = 'Number: 1234567890123456';
            const findings = detector.detect(content);
            
            expect(findings).toHaveLength(0);
        });
    });

    describe('APIKeyDetector', () => {
        const detector = new APIKeyDetector({ action: 'block' });

        it('should detect OpenAI API keys', () => {
            const content = 'sk-1234567890abcdefghijklmnopqrstuvwxyzABCDEFGH';
            const findings = detector.detect(content);
            
            expect(findings.length).toBeGreaterThanOrEqual(1);
        });

        it('should detect AWS access keys', () => {
            const content = 'AWS_ACCESS_KEY=AKIAIOSFODNN7EXAMPLE';
            const findings = detector.detect(content);
            
            expect(findings).toHaveLength(1);
        });

        it('should detect private key headers', () => {
            const content = '-----BEGIN RSA PRIVATE KEY-----';
            const findings = detector.detect(content);
            
            expect(findings).toHaveLength(1);
        });
    });

    describe('CustomRegexDetector', () => {
        it('should detect custom patterns', () => {
            const detector = new CustomRegexDetector({
                pattern: 'SECRET-[A-Z0-9]{8}',
                flags: 'gi',
                action: 'mask',
            });

            const content = 'The code is SECRET-ABC12345';
            const findings = detector.detect(content);
            
            expect(findings).toHaveLength(1);
            expect(findings[0].match).toBe('SECRET-ABC12345');
        });
    });
});

describe('DLPScanner', () => {
    let scanner;

    beforeEach(() => {
        scanner = new DLPScanner([
            { type: 'email', config: { action: 'log' }, enabled: true },
            { type: 'phone', config: { action: 'mask' }, enabled: true },
            { type: 'api_key', config: { action: 'block' }, enabled: true },
        ]);
    });

    it('should scan content and find sensitive data', async () => {
        const content = 'Contact john@example.com or call 555-123-4567';
        const result = await scanner.scan(content);
        
        expect(result.hasSensitiveData).toBe(true);
        expect(result.findings.length).toBeGreaterThanOrEqual(2);
    });

    it('should return highest priority action', async () => {
        const content = 'API Key: sk-1234567890abcdefghijklmnopqrstuvwxyzABCDEFGH';
        const result = await scanner.scan(content);
        
        expect(result.hasSensitiveData).toBe(true);
        expect(result.action).toBe('block');
    });

    it('should mask content when requested', async () => {
        const content = 'Email: test@example.com';
        const result = await scanner.scan(content, { mask: true });
        
        expect(result.masked).toContain('[EMAIL]');
        expect(result.masked).not.toContain('test@example.com');
    });

    it('should return empty findings for clean content', async () => {
        const content = 'This is a normal message without sensitive data.';
        const result = await scanner.scan(content);
        
        expect(result.hasSensitiveData).toBe(false);
        expect(result.findings).toHaveLength(0);
    });

    it('should handle empty content', async () => {
        const result = await scanner.scan('');
        
        expect(result.hasSensitiveData).toBe(false);
        expect(result.findings).toHaveLength(0);
    });

    it('should handle null content', async () => {
        const result = await scanner.scan(null);
        
        expect(result.hasSensitiveData).toBe(false);
        expect(result.findings).toHaveLength(0);
    });
});
