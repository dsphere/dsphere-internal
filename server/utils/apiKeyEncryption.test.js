import { jest } from '@jest/globals';

const mockUpdate = jest.fn();
const mockFinal = jest.fn();
const mockCipher = {
  update: mockUpdate,
  final: mockFinal
};
const mockDecipher = {
  update: mockUpdate,
  final: mockFinal
};

const mockCrypto = {
  scryptSync: jest.fn().mockReturnValue(Buffer.alloc(32)),
  createCipheriv: jest.fn().mockReturnValue(mockCipher),
  createDecipheriv: jest.fn().mockReturnValue(mockDecipher)
};

jest.unstable_mockModule('crypto', () => ({
  default: mockCrypto
}));

const apiKeyEncryption = await import('./apiKeyEncryption.js');

describe('API Key Encryption', () => {
  const TEST_KEY = 'test-api-key-123';
  const ENCRYPTED_HEX = 'encryptedhexstring';

  beforeEach(() => {
    jest.clearAllMocks();
    mockUpdate.mockReset();
    mockFinal.mockReset();
    mockCrypto.createCipheriv.mockClear();
    mockCrypto.createDecipheriv.mockClear();
    
    // Default success behavior
    mockUpdate.mockReturnValue('partial');
    mockFinal.mockReturnValue('final');
  });

  describe('encryptApiKey', () => {
    it('should encrypt a valid key', () => {
      mockUpdate.mockReturnValue('encrypted');
      mockFinal.mockReturnValue('Hex');
      
      const result = apiKeyEncryption.encryptApiKey(TEST_KEY);
      
      expect(mockCrypto.createCipheriv).toHaveBeenCalled();
      expect(mockUpdate).toHaveBeenCalledWith(TEST_KEY, 'utf8', 'hex');
      expect(result).toBe('encryptedHex');
    });

    it('should return null for empty input', () => {
      expect(apiKeyEncryption.encryptApiKey(null)).toBeNull();
      expect(apiKeyEncryption.encryptApiKey('')).toBeNull();
    });

    it('should return null and log error if encryption fails', () => {
      mockCrypto.createCipheriv.mockImplementation(() => {
        throw new Error('Encryption error');
      });
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      const result = apiKeyEncryption.encryptApiKey(TEST_KEY);

      expect(result).toBeNull();
      expect(consoleSpy).toHaveBeenCalledWith('API key encryption failed:', 'Encryption error');
      consoleSpy.mockRestore();
    });
  });

  describe('decryptApiKey', () => {
    it('should decrypt a valid encrypted key', () => {
      mockUpdate.mockReturnValue('decrypted');
      mockFinal.mockReturnValue('Text');

      const result = apiKeyEncryption.decryptApiKey(ENCRYPTED_HEX);

      expect(mockCrypto.createDecipheriv).toHaveBeenCalled();
      expect(mockUpdate).toHaveBeenCalledWith(ENCRYPTED_HEX, 'hex', 'utf8');
      expect(result).toBe('decryptedText');
    });

    it('should return null for empty input', () => {
      expect(apiKeyEncryption.decryptApiKey(null)).toBeNull();
      expect(apiKeyEncryption.decryptApiKey('')).toBeNull();
    });

    it('should return null and log error if decryption fails', () => {
      mockCrypto.createDecipheriv.mockImplementation(() => {
        throw new Error('Decryption error');
      });
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      const result = apiKeyEncryption.decryptApiKey(ENCRYPTED_HEX);

      expect(result).toBeNull();
      expect(consoleSpy).toHaveBeenCalledWith('API key decryption failed:', 'Decryption error');
      consoleSpy.mockRestore();
    });
  });
});
