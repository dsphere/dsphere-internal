import { jest } from '@jest/globals';
import logger, { createLogger } from '../../utils/logger.js';

jest.mock('console', () => ({
  log: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  info: jest.fn()
}));

describe('Logger Utility', () => {
  test('default logger should have default module name', () => {
    expect(logger.module).toBe('APP');
  });

  test('should create instance with custom module name', () => {
    const customLogger = createLogger('TEST_MODULE');
    expect(customLogger.module).toBe('TEST_MODULE');
  });

  test('should format message correctly', () => {
    const customLogger = createLogger('TEST');
    const msg = customLogger.formatMessage('INFO', 'Test message');
    
    // Check for components since timestamp varies
    expect(msg).toContain('[INFO]');
    expect(msg).toContain('[TEST]');
    expect(msg).toContain('Test message');
  });

  test('should format message with metadata', () => {
    const customLogger = createLogger('TEST');
    const meta = { userId: 123 };
    const msg = customLogger.formatMessage('INFO', 'User login', meta);
    
    expect(msg).toContain('User login');
    expect(msg).toContain('{"userId":123}');
  });

  test('handles empty metadata', () => {
    const customLogger = createLogger('TEST');
    const msg = customLogger.formatMessage('INFO', 'Test', {});
    expect(msg).toContain('Test');
  });

  test('handles null metadata', () => {
    const customLogger = createLogger('TEST');
    const msg = customLogger.formatMessage('INFO', 'Test', null);
    expect(msg).toContain('Test');
  });

  test('handles empty module name', () => {
    const emptyLogger = createLogger('');
    expect(emptyLogger.module).toBe('');
  });
});
