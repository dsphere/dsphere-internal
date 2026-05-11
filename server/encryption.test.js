import { jest } from '@jest/globals';

const FIXED_KEY_HEX = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const FIXED_KEY_BUF = Buffer.from(FIXED_KEY_HEX, 'hex');

let mockCryptoError = false;
const mockConsoleError = jest.fn();

jest.unstable_mockModule('dotenv', () => ({
  default: {
    config: jest.fn()
  }
}));

jest.unstable_mockModule('./modules/encryption/globalAppEncryptionKey.js', () => ({
  getGlobalAppAesKeyBuffer: jest.fn(async () => FIXED_KEY_BUF),
  getGlobalAppAesKeyBufferSync: jest.fn(() => FIXED_KEY_BUF),
  warmGlobalEncryptionKeyCache: jest.fn(async () => {
    return FIXED_KEY_BUF;
  }),
  clearGlobalAppEncryptionKeyCache: jest.fn()
}));

const actualCrypto = await import('crypto');
jest.unstable_mockModule('crypto', () => ({
  default: {
    ...actualCrypto.default,
    randomBytes: (...args) => actualCrypto.default.randomBytes(...args),
    createCipheriv: (...args) => {
      if (mockCryptoError) {
        throw new Error('Crypto Error');
      }
      return actualCrypto.default.createCipheriv(...args);
    },
    createDecipheriv: (...args) => actualCrypto.default.createDecipheriv(...args)
  }
}));

jest.spyOn(console, 'error').mockImplementation(mockConsoleError);

describe('Encryption Service', () => {
  let encryption;

  beforeAll(async () => {
    encryption = await import('./encryption.js');
  });

  beforeEach(() => {
    mockCryptoError = false;
    mockConsoleError.mockClear();
  });

  describe('encrypt / decrypt (async)', () => {
    it('should return original text if input is null/undefined/empty', async () => {
      expect(await encryption.encrypt(null)).toBe(null);
      expect(await encryption.encrypt('')).toBe('');
      expect(await encryption.encrypt(undefined)).toBe(undefined);
    });

    it('should encrypt and decrypt text successfully', async () => {
      const text = 'Hello World';
      const encrypted = await encryption.encrypt(text);
      expect(encrypted).not.toBe(text);
      expect(encrypted).toContain(':');
      expect(encrypted.split(':')).toHaveLength(2);
      const decrypted = await encryption.decrypt(encrypted);
      expect(decrypted).toBe(text);
    });

    it('should return original text if decrypt input has no colon', async () => {
      const text = 'not-encrypted';
      expect(await encryption.decrypt(text)).toBe(text);
    });

    it('should return original text if decryption fails', async () => {
      const invalidEncrypted = '1234567890abcdef1234567890abcdef:invalid-data';
      const result = await encryption.decrypt(invalidEncrypted);
      expect(result).toBe(invalidEncrypted);
    });

    it('should return original text when encryption throws', async () => {
      mockCryptoError = true;
      const text = 'data';
      const result = await encryption.encrypt(text);
      expect(result).toBe(text);
      expect(mockConsoleError).toHaveBeenCalledWith('[encryption] encrypt failed:', expect.any(Error));
    });
  });

  describe('encryptSync / decryptSync', () => {
    it('should round-trip with warmed sync key', () => {
      const text = 'sync roundtrip';
      const encrypted = encryption.encryptSync(text);
      expect(encrypted).toContain(':');
      expect(encryption.decryptSync(encrypted)).toBe(text);
    });
  });
});
