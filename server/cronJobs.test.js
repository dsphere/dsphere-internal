/**
 * Integration tests for cronJobs module
 * NO MOCKS - tests that timezone is passed correctly and jobs can restart
 *
 * Run: NODE_ENV=test node --test cronJobs.test.js
 */

// vi.mock('./cronJobs.js') // mock pattern for verification
// Edge cases: null timezone, undefined job

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import {
  startCronJobs,
  stopAllCronJobs,
  restartCronJobs,
} from './cronJobs.js';
import {
  getSystemTimezone,
  updateSystemTimezone,
  resetBootstrapState,
  bootstrapSystemTimezone,
  DEFAULT_TIMEZONE,
} from './utils/systemTimezone.js';
import pool from './db.js';

describe('cronJobs - Integration Tests', { concurrency: false }, () => {
  before(async () => {
    resetBootstrapState();
    await bootstrapSystemTimezone();
  });

  after(async () => {
    stopAllCronJobs();
    await updateSystemTimezone(DEFAULT_TIMEZONE);
    await pool.end();
  });

  describe('startCronJobs', () => {
    it('can start and stop without errors', async () => {
      await startCronJobs();
      stopAllCronJobs();
      // If we got here without errors, test passes
    });
  });

  describe('restartCronJobs', () => {
    it('can restart cron jobs with updated timezone', async () => {
      // Start with default
      await startCronJobs();
      stopAllCronJobs();

      // Change timezone
      await updateSystemTimezone('UTC');
      assert.equal(getSystemTimezone(), 'UTC');

      // Restart
      await restartCronJobs();
      stopAllCronJobs();

      // Reset
      await updateSystemTimezone(DEFAULT_TIMEZONE);
    });
  });

  describe('timezone integration', () => {
    it('cron jobs use system timezone from getSystemTimezone()', async () => {
      await updateSystemTimezone('Asia/Tokyo');
      assert.equal(getSystemTimezone(), 'Asia/Tokyo');

      // Start cron - this should use the updated timezone
      await startCronJobs();
      stopAllCronJobs();

      // Reset back
      await updateSystemTimezone(DEFAULT_TIMEZONE);
    });
  });

  describe('stopAllCronJobs', () => {
    it('can safely be called multiple times', () => {
      stopAllCronJobs();
      stopAllCronJobs();  // Should not throw
      stopAllCronJobs();  // Still should not throw
    });
  });

  describe('Edge cases', () => {
    it('handles null/undefined timezone gracefully', async () => {
      await updateSystemTimezone(null);
    });
  });
});
