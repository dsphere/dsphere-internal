/**
 * 集成测试：leave_types.update 带 tenant_id 的隔离验证
 *
 * 验证：prisma.leave_types.update({ where: { id, tenant_id } }) 在有 @@unique([id, tenant_id])
 * 的情况下能正确工作：同租户更新成功，跨租户更新失败。
 *
 * 运行方法：
 *   npm run test:infra:up
 *   npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/leave-update-tenant-isolation.test.js --runInBand
 */

import { randomUUID } from 'crypto';
import prisma from '../../utils/prisma.js';
import pool from '../../db.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Leave Update Tenant Isolation — 真实集成测试', () => {
  let tenantAId;
  let tenantBId;
  let leaveTypeIdA;
  let leaveTypeIdB;

  beforeAll(async () => {
    tenantAId = randomUUID();
    tenantBId = randomUUID();

    // 用 raw SQL 创建租户（绕过 Prisma schema 字段校验）
    await pool.query(
      `INSERT INTO tenants (id, name, slug, key_shard_1) VALUES (?, ?, ?, ?), (?, ?, ?, ?)`,
      [tenantAId, 'Tenant A', `tenant-a-${Date.now()}`, '0'.repeat(64), tenantBId, 'Tenant B', `tenant-b-${Date.now()}`, '0'.repeat(64)]
    );

    // 用 raw SQL 创建 leave_types
    await pool.query(`INSERT INTO leave_types (id, tenant_id, name, paid_type, paid_ratio) VALUES (?, ?, ?, 'FULL', 1.0)`, [randomUUID(), tenantAId, 'Leave Type A']);
    await pool.query(`INSERT INTO leave_types (id, tenant_id, name, paid_type, paid_ratio) VALUES (?, ?, ?, 'FULL', 1.0)`, [randomUUID(), tenantBId, 'Leave Type B']);

    // 从 DB 查询获取真实 id（leave_types.id 是 VARCHAR）
    const [rowsA] = await pool.query(`SELECT id FROM leave_types WHERE tenant_id = ? ORDER BY id DESC LIMIT 1`, [tenantAId]);
    const [rowsB] = await pool.query(`SELECT id FROM leave_types WHERE tenant_id = ? ORDER BY id DESC LIMIT 1`, [tenantBId]);
    leaveTypeIdA = rowsA[0].id;
    leaveTypeIdB = rowsB[0].id;
  });

  afterAll(async () => {
    if (leaveTypeIdA) await pool.query(`DELETE FROM leave_types WHERE id = ?`, [leaveTypeIdA]);
    if (leaveTypeIdB) await pool.query(`DELETE FROM leave_types WHERE id = ?`, [leaveTypeIdB]);
    if (tenantAId) await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantAId]);
    if (tenantBId) await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantBId]);
    await pool.end();
  });

  describe('prisma.leave_types.update 带 tenant_id（schema 有 @@unique）', () => {
    it('正确 tenant_id 更新应成功', async () => {
      const updated = await prisma.leave_types.update({
        where: { id: leaveTypeIdA, tenant_id: tenantAId },
        data: { name: 'Updated Leave Type A' }
      });
      expect(updated.name).toBe('Updated Leave Type A');
      expect(updated.tenant_id).toBe(tenantAId);
    });

    it('跨租户更新应找不到记录（tenant_id 不匹配）', async () => {
      // 租户 B 的 tenant_id 去更新租户 A 的 leave_type，应该找不到
      await expect(
        prisma.leave_types.update({
          where: { id: leaveTypeIdA, tenant_id: tenantBId },
          data: { name: 'Hijack A' }
        })
      ).rejects.toThrow('No record was found');
    });

    it('tenant B 的记录只能被 tenant B 更新', async () => {
      const updated = await prisma.leave_types.update({
        where: { id: leaveTypeIdB, tenant_id: tenantBId },
        data: { name: 'Updated Leave Type B' }
      });
      expect(updated.name).toBe('Updated Leave Type B');
      expect(updated.tenant_id).toBe(tenantBId);
    });

    it('tenant B 的记录用 tenant A 无法更新', async () => {
      await expect(
        prisma.leave_types.update({
          where: { id: leaveTypeIdB, tenant_id: tenantAId },
          data: { name: 'Hijack B' }
        })
      ).rejects.toThrow('No record was found');
    });
  });
});
