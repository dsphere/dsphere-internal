import { jest } from '@jest/globals';
import crypto from 'crypto';
import { encryptApiKey, decryptApiKey } from '../../../utils/apiKeyEncryption.js';

describe('API Key Encryption', () => {
    const TEST_KEY = 'sk-1234567890abcdef';

    afterEach(() => {
        jest.restoreAllMocks();
    });

    describe('encryptApiKey', () => {
        test('should encrypt a string', () => {
            const encrypted = encryptApiKey(TEST_KEY);
            expect(encrypted).toBeDefined();
            expect(encrypted).not.toBe(TEST_KEY);
            expect(typeof encrypted).toBe('string');
        });

        test('should return null for empty input', () => {
            expect(encryptApiKey(null)).toBeNull();
            expect(encryptApiKey(undefined)).toBeNull();
            expect(encryptApiKey('')).toBeNull();
        });

        test('should return null and log error on encryption failure', () => {
            const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
            const cryptoSpy = jest.spyOn(crypto, 'createCipheriv').mockImplementation(() => {
                throw new Error('Encryption error');
            });

            const result = encryptApiKey(TEST_KEY);
            
            expect(result).toBeNull();
            expect(consoleSpy).toHaveBeenCalledWith('API key encryption failed:', 'Encryption error');
            
            consoleSpy.mockRestore();
            cryptoSpy.mockRestore();
        });
    });

    describe('decryptApiKey', () => {
        test('should decrypt an encrypted string back to original', () => {
            const encrypted = encryptApiKey(TEST_KEY);
            const decrypted = decryptApiKey(encrypted);
            expect(decrypted).toBe(TEST_KEY);
        });

        test('should return null for empty input', () => {
            expect(decryptApiKey(null)).toBeNull();
            expect(decryptApiKey(undefined)).toBeNull();
            expect(decryptApiKey('')).toBeNull();
        });

        test('should return null and log error for invalid encrypted string', () => {
            const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
            
            const result = decryptApiKey('invalid-hex-string');
            
            expect(result).toBeNull();
            expect(consoleSpy).toHaveBeenCalledWith('API key decryption failed:', expect.any(String));
            
            consoleSpy.mockRestore();
        });
    });
});
