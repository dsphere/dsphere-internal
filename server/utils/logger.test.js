import { jest } from '@jest/globals';
import fs from 'fs';

const originalLog = console.log;
const originalError = console.error;
const originalWarn = console.warn;
const originalInfo = console.info;
const originalDebug = console.debug;

describe('logger', () => {
  let loggerModule;

  beforeAll(async () => {
    jest.spyOn(fs, 'appendFileSync').mockImplementation(() => {});
    jest.spyOn(fs, 'readdirSync').mockImplementation(() => []);
    jest.spyOn(fs, 'statSync').mockImplementation(() => ({ mtime: new Date() }));
    jest.spyOn(fs, 'unlinkSync').mockImplementation(() => {});
    loggerModule = await import('./logger.js');
  });

  afterAll(() => {
    jest.restoreAllMocks();
    console.log = originalLog;
    console.error = originalError;
    console.warn = originalWarn;
    console.info = originalInfo;
    console.debug = originalDebug;
  });

  describe('createLogger and basic logging', () => {
    it('creates a logger and writes to console/file based on env', () => {
      process.env.LOG_TO_CONSOLE = 'false';
      const logger = loggerModule.createLogger('TEST');
      logger.info('hello', { a: 1 });
      expect(fs.appendFileSync).toHaveBeenCalled();
    });
  });

  describe('requestLogger middleware', () => {
    it('wraps res.send and logs request', () => {
      const req = {
        method: 'GET',
        url: '/api',
        headers: {},
        ip: '127.0.0.1',
        get: jest.fn().mockReturnValue('UA'),
        connection: { remoteAddress: '127.0.0.1' }
      };
      const res = {
        statusCode: 200,
        send: function (_data) {},
        setHeader: jest.fn()
      };
      const next = jest.fn();

      const beforeCalls = fs.appendFileSync.mock.calls.length;
      loggerModule.requestLogger(req, res, next);
      expect(next).toHaveBeenCalled();

      jest.spyOn(res, 'send');
      res.send('ok');
      const afterCalls = fs.appendFileSync.mock.calls.length;
      expect(afterCalls).toBeGreaterThan(beforeCalls);
    });
  });

  describe('cleanupOldLogs', () => {
    it('deletes files older than threshold', () => {
      const now = Date.now();
      const oldDate = new Date(now - 40 * 24 * 60 * 60 * 1000);
      fs.readdirSync.mockReturnValue(['a.log', 'b.log']);
      fs.statSync.mockImplementation(() => ({ mtime: oldDate }));

      loggerModule.cleanupOldLogs(30);
      expect(fs.unlinkSync).toHaveBeenCalledTimes(2);
    });
  });

  describe('overrideConsole', () => {
    it('skips override when LOG_TO_CONSOLE=true', () => {
      process.env.LOG_TO_CONSOLE = 'true';
      const spy = jest.spyOn(console, 'log').mockImplementation(() => {});
      loggerModule.overrideConsole();
      console.log('native');
      expect(spy).toHaveBeenCalledWith('native');
      process.env.LOG_TO_CONSOLE = 'false';
      spy.mockRestore();
    });

    it('overrides console methods and routes to logger', () => {
      const infoSpy = jest.spyOn(loggerModule.logger, 'info');
      const warnSpy = jest.spyOn(loggerModule.logger, 'warn');
      const errorSpy = jest.spyOn(loggerModule.logger, 'error');
      const debugSpy = jest.spyOn(loggerModule.logger, 'debug');

      loggerModule.overrideConsole();

      console.log('log message %s', 'x');
      console.info('info');
      console.warn('warn');
      console.error('error');
      console.debug('debug');

      expect(infoSpy).toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalled();
      expect(debugSpy).toHaveBeenCalled();
    });
  });
});
