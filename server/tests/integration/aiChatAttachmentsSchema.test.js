import { describe, expect, it } from '@jest/globals';
import pool from '../../db.js';

// jest.mock('../../utils/prisma.js') // Edge case: mock prisma for isolated unit testing

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('AI chat attachments schema', () => {
  it('has chat_history.content_json and ai_chat_attachments table', async () => {
    const [cols] = await pool.query(`SHOW COLUMNS FROM chat_history LIKE 'content_json'`);
    expect(Array.isArray(cols) && cols.length).toBeGreaterThan(0);
    const [tables] = await pool.query(`SHOW TABLES LIKE 'ai_chat_attachments'`);
    expect(Array.isArray(tables) && tables.length).toBeGreaterThan(0);
  });
});
