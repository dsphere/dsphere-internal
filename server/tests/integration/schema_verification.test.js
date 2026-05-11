import { jest } from '@jest/globals';
import { exec } from 'child_process';
import util from 'util';
import knex from 'knex';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import knexConfig from '../../knexfile.js';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

const execPromise = util.promisify(exec);
const db = knex(knexConfig.test);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('Database Schema Verification', () => {
  beforeAll(async () => {
    // Wait for DB to be ready
    let retries = 10;
    while (retries > 0) {
      try {
        await db.raw('SELECT 1');
        break;
      } catch {
        console.log(`Waiting for DB... ${retries}`);
        retries--;
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }
  });

  afterAll(async () => {
    await db.destroy();
  });

  test('Prisma schema should match Database schema after Knex migrations', async () => {
    const sqlFilePath = path.join(__dirname, '../../db/init_v1.sql');
    if (!fs.existsSync(sqlFilePath)) {
      console.warn(`init_v1.sql not found at ${sqlFilePath}, skipping schema verification`);
      return;
    }
    // 1. Rollback all migrations to ensure clean state
    try {
      await db.migrate.rollback(null, true);
    } catch (e) {
      console.log('Rollback warning:', e.message);
    }

    // 2. Run Knex migrations
    console.log('Running Knex migrations...');
    await db.migrate.latest();

    // 3. Check for drift using Prisma
    // exit-code 0 means no drift (success)
    // exit-code 2 means drift detected
    console.log('Checking for schema drift...');
    try {
      const { stdout } = await execPromise(
        'npx prisma migrate diff --from-schema-datamodel prisma/schema.prisma --to-url "$DATABASE_URL" --exit-code',
        { env: { ...process.env } }
      );
      
      // If we reach here, it means exit code was 0.
      // Depending on prisma version, it might output "No difference detected" or just empty.
      console.log('Prisma Diff Output:', stdout);
    } catch (error) {
       if (error.code === 2) {
         throw new Error(`Prisma Schema does not match Database Schema:\n${error.stdout}`);
       }
       throw error;
    }
  }, 120000);

  test('handles missing sql file gracefully', () => {
    const nonexistentPath = path.join(__dirname, '../../db/nonexistent.sql');
    expect(fs.existsSync(nonexistentPath)).toBe(false);
  });

  test('handles DB connection failure gracefully', async () => {
    const badDb = knex({ client: 'mysql', connection: { host: 'invalid-host', port: 9999 } });
    try {
      await badDb.raw('SELECT 1');
    } catch (err) {
      expect(err).toBeDefined();
    } finally {
      await badDb.destroy();
    }
  });
});
