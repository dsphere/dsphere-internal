import { jest } from '@jest/globals';
import request from 'supertest';
import { randomUUID } from 'crypto';

const mockAuditService = {
  logAction: jest.fn().mockResolvedValue(true)
};

jest.unstable_mockModule('../../auditService.js', () => mockAuditService);
jest.unstable_mockModule('../../modules/members/member.notifications.js', () => ({
  notifyNewMember: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/orders/order.notifications.js', () => ({
  notifyOrderChange: jest.fn().mockResolvedValue(true),
  notifyExpiration: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/recruitment/recruitment.notifications.js', () => ({
  notifyInterviewAssignment: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/rd_projects/rdProject.notifications.js', () => ({
  notifyTaskAssignment: jest.fn().mockResolvedValue(true),
  notifyTaskUpdateParticipants: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/tickets/ticket.notifications.js', () => ({
  notifyTicketAssignment: jest.fn().mockResolvedValue(true)
}));

const { app } = await import('../../index.js');
const { default: pool } = await import('../../db.js');

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Skill Marketplace Integration Tests', () => {
  const stamp = Date.now();
  const adminEmail = `qa.skill.market.admin.${stamp}@example.com`;
  const userEmail = `qa.skill.market.user.${stamp}@example.com`;
  const skillId = randomUUID();
  let adminUserId;
  let normalUserId;

  beforeAll(async () => {
    await pool.query('DELETE FROM users WHERE email IN (?, ?)', [adminEmail, userEmail]);

    const [adminInsert] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
      ['Skill Marketplace Admin', adminEmail, 'hash', JSON.stringify(['admin'])]
    );
    adminUserId = adminInsert.insertId;

    const [userInsert] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
      ['Skill Marketplace User', userEmail, 'hash', JSON.stringify(['user'])]
    );
    normalUserId = userInsert.insertId;

    await pool.query('DELETE FROM skill_marketplace_user_installs WHERE skill_id = ?', [skillId]);
    await pool.query('DELETE FROM skill_marketplace_skills WHERE id = ?', [skillId]);

    await pool.query(
      `
      INSERT INTO skill_marketplace_skills (
        id,
        name,
        description,
        version,
        tags_json,
        runtime_skill_ids_json,
        manifest_json,
        package_file_name,
        package_path,
        package_url,
        storage_type,
        created_by,
        updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        skillId,
        'Integration Skill',
        'Used by integration test',
        '1.0.0',
        JSON.stringify(['integration', 'test']),
        JSON.stringify(['browser.skill.integration']),
        JSON.stringify({ name: 'Integration Skill', version: '1.0.0' }),
        'integration-skill.zip',
        'skill-marketplace/packages/integration-skill.zip',
        'https://oss.example.com/integration-skill.zip',
        'oss',
        adminUserId,
        adminUserId
      ]
    );
  });

  afterAll(async () => {
    await pool.query('DELETE FROM skill_marketplace_user_installs WHERE skill_id = ?', [skillId]);
    await pool.query('DELETE FROM skill_marketplace_skills WHERE id = ?', [skillId]);
    if (adminUserId) await pool.query('DELETE FROM users WHERE id = ?', [adminUserId]);
    if (normalUserId) await pool.query('DELETE FROM users WHERE id = ?', [normalUserId]);
    await pool.end();
  });

  test('should have migrated skill marketplace tables', async () => {
    const [tables] = await pool.query(
      `
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = DATABASE()
        AND table_name IN ('skill_marketplace_skills', 'skill_marketplace_user_installs')
      `
    );
    const names = new Set((tables || []).map((row) => String(row.table_name || '').toLowerCase()));
    expect(names.has('skill_marketplace_skills')).toBe(true);
    expect(names.has('skill_marketplace_user_installs')).toBe(true);

    const [tenantColumns] = await pool.query(
      `
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'skill_marketplace_skills'
        AND column_name = 'tenant_id'
      `
    );
    expect(Array.isArray(tenantColumns)).toBe(true);
    expect(tenantColumns.length).toBe(1);
  });

  test('should install and uninstall skill via runtime APIs', async () => {
    const listBefore = await request(app)
      .get('/api/skill-marketplace/skills')
      .set('x-user-id', String(normalUserId))
      .expect(200);
    const targetBefore = listBefore.body?.data?.find?.((row) => row.id === skillId);
    expect(targetBefore).toBeTruthy();
    expect(Boolean(targetBefore.installed)).toBe(false);

    await request(app)
      .post(`/api/skill-marketplace/install/${skillId}`)
      .set('x-user-id', String(normalUserId))
      .expect(200);

    const installList = await request(app)
      .get('/api/skill-marketplace/my-installs')
      .set('x-user-id', String(normalUserId))
      .expect(200);
    const installed = installList.body?.data?.find?.((row) => row.skillRecordId === skillId);
    expect(installed).toBeTruthy();
    expect(installed?.skill?.id).toBe(skillId);

    const detail = await request(app)
      .get(`/api/skill-marketplace/skills/${skillId}`)
      .set('x-user-id', String(normalUserId))
      .expect(200);
    expect(Boolean(detail.body?.installed)).toBe(true);
    expect(Array.isArray(detail.body?.skillIds)).toBe(true);
    expect(detail.body.skillIds).toContain('browser.skill.integration');

    await request(app)
      .delete(`/api/skill-marketplace/uninstall/${skillId}`)
      .set('x-user-id', String(normalUserId))
      .expect(200);

    const listAfter = await request(app)
      .get('/api/skill-marketplace/my-installs')
      .set('x-user-id', String(normalUserId))
      .expect(200);
    const targetAfter = listAfter.body?.data?.find?.((row) => row.skillRecordId === skillId);
    expect(targetAfter).toBeFalsy();
  });

  test('should validate create-request and import-url endpoints', async () => {
    await request(app)
      .post('/api/skill-marketplace/skills/create-request')
      .set('x-user-id', String(normalUserId))
      .send({ name: 'My Skill', description: 'Generate me a skill package' })
      .expect(403);

    await request(app)
      .post('/api/skill-marketplace/skills/create-request')
      .set('x-user-id', String(adminUserId))
      .send({ name: 'My Skill' })
      .expect(400);

    await request(app)
      .post('/api/skill-marketplace/skills/import-url')
      .set('x-user-id', String(adminUserId))
      .send({ skillUrl: 'https://example.com/not-allowed' })
      .expect(400);
  });

  test('should return downloadable metadata for skill package', async () => {
    const downloadMeta = await request(app)
      .get(`/api/skill-marketplace/skills/${skillId}/download`)
      .set('x-user-id', String(normalUserId))
      .expect(200);
    expect(String(downloadMeta.body?.skillId || '')).toBe(skillId);
    expect(String(downloadMeta.body?.fileName || '')).toBe('integration-skill.zip');
    expect(String(downloadMeta.body?.downloadUrl || '')).toContain('http');
  });

  test('handles empty skill list gracefully', async () => {
    const res = await request(app)
      .get('/api/skill-marketplace/skills?page=9999')
      .set('x-user-id', String(normalUserId))
      .expect(200);
    expect(res.body).toHaveProperty('data');
  });

  test('handles invalid skill id format', async () => {
    const res = await request(app)
      .get('/api/skill-marketplace/skills/invalid-id')
      .set('x-user-id', String(normalUserId));
    expect([400, 404, 500]).toContain(res.status);
  });
});
