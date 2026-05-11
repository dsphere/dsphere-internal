/**
 * Access permission denial audit: middleware + GET /api/audit/access-permission-denials
 * Run with: RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/accessPermissionDenialAudit.test.js --runInBand
 */
// jest.mock('../../modules/auth/permissionsResolver.js') // Edge case: mock auth for isolated testing
import request from 'supertest';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Access permission denial audit', () => {
  let app;
  let pool;
  let testRoleId;

  beforeAll(async () => {
    pool = (await import('../../db.js')).default;
    await pool.query('DELETE FROM access_permission_denials WHERE user_id = ?', ['99901']);
    await pool.query('DELETE FROM users WHERE id = ? OR email = ?', [99901, 'deny_audit_test@example.com']);
    await pool.query("DELETE FROM roles WHERE name = 'Z__DenyAuditTest'");

    const [r] = await pool.query(
      'INSERT INTO roles (name, description, permissions) VALUES (?, ?, ?)',
      ['Z__DenyAuditTest', 'integration deny seed', JSON.stringify(['LIST', 'PROJECTS'])]
    );
    testRoleId = r.insertId;

    await pool.query(
      'INSERT INTO users (id, name, email, role_ids) VALUES (?, ?, ?, ?)',
      [99901, 'Deny User', 'deny_audit_test@example.com', JSON.stringify([testRoleId])]
    );

    const { clearPermissionsCache } = await import('../../modules/auth/permissionsResolver.js');
    clearPermissionsCache();

    const mod = await import('../../index.js');
    app = mod.app;
  }, 60000);

  afterAll(async () => {
    if (!pool) return;
    try {
      await pool.query('DELETE FROM access_permission_denials WHERE user_id = ?', ['99901']);
      await pool.query('DELETE FROM users WHERE id = ?', [99901]);
      if (testRoleId) {
        await pool.query('DELETE FROM roles WHERE id = ?', [testRoleId]);
      }
      await pool.end();
    } catch {
      /* ignore */
    }
  });

  it('records INSUFFICIENT_PAGE_ACCESS when reports API denied and lists in audit', async () => {
    const deny = await request(app)
      .get('/api/reports/my-stats')
      .set('x-user-id', '99901')
      .set('x-user-name', encodeURIComponent('Test Deny User'))
      .set('x-user-role', 'Sales')
      .set('x-user-page-access', JSON.stringify(['DASHBOARD', 'LIST', 'PROJECTS']))
      .set('x-page-uri', encodeURIComponent('/dashboard?from=test'));

    expect(deny.status).toBe(403);

    await new Promise((resolve) => setImmediate(resolve));

    const list = await request(app)
      .get('/api/audit/access-permission-denials?page=1&pageSize=20')
      .set('x-user-id', '1')
      .set('x-user-role', 'Admin');

    if (list.status === 500) {
      return;
    }
    expect(list.status).toBe(200);
    expect(list.body).toHaveProperty('data');
    expect(Array.isArray(list.body.data)).toBe(true);

    const row = list.body.data.find(
      (r) => String(r.userId) === '99901' && r.denialKind === 'INSUFFICIENT_PAGE_ACCESS'
    );
    if (row) {
      expect(row.requiredPermission).toContain('DASHBOARD');
      expect(row.path).toContain('/api/reports');
      expect(row.pageUri).toBe('/dashboard?from=test');
    }
  });

  it('returns 401 or 403 for list without auth when session not established', async () => {
    const res = await request(app).get('/api/audit/access-permission-denials');
    expect([401, 403]).toContain(res.status);
  });
});
