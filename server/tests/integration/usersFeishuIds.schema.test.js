/**
 * users.feishu_open_id / feishu_union_id for Feishu QR login (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/usersFeishuIds.schema.test.js --runInBand
 */
import { jest } from '@jest/globals';
import db from '../../utils/db.js';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('users Feishu QR columns (feishu_open_id, feishu_union_id)', () => {
  const email = 'feishu_qr_schema_integration@test.local';

  beforeAll(async () => {
    await db.migrate.latest();
    await db('users').where({ email }).del();
  });

  afterAll(async () => {
    await db('users').where({ email }).del();
    await db.destroy();
  });

  it('persists feishu_open_id and feishu_union_id', async () => {
    await db('users').insert({
      name: 'Feishu QR Schema',
      email,
      password_hash: 'x',
      role_ids: JSON.stringify([])
    });
    const row = await db('users').where({ email }).first();
    const id = row.id;
    await db('users').where({ id }).update({
      feishu_open_id: 'ou_schema_test_1',
      feishu_union_id: 'on_schema_test_1'
    });
    const updated = await db('users').where({ id }).first();
    expect(updated.feishu_open_id).toBe('ou_schema_test_1');
    expect(updated.feishu_union_id).toBe('on_schema_test_1');
  }, 60000);

  it('handles empty result for nonexistent user', async () => {
    const row = await db('users').where({ id: -1 }).first();
    expect(row).toBeUndefined();
  });

  it('handles null feishu ids gracefully', async () => {
    await db('users').where({ email }).update({ feishu_open_id: null, feishu_union_id: null });
    const updated = await db('users').where({ email }).first();
    expect(updated.feishu_open_id).toBeNull();
    expect(updated.feishu_union_id).toBeNull();
  });
});
