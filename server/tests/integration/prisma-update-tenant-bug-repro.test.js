/**
 * 直接对比测试：tickets vs leave_types 的 update + tenant_id 行为
 *
 * 运行方法：
 *   npm run test:infra:up
 *   RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/prisma-update-tenant-bug-repro.test.js --runInBand
 */

import { randomUUID } from 'crypto';
import prisma from '../../utils/prisma.js';
import pool from '../../db.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Prisma update+tenant_id Bug Repro — 真实集成测试', () => {
  let tenantAId;
  let tenantBId;
  let ticketIdA;
  let leaveTypeIdA;

  beforeAll(async () => {
    tenantAId = randomUUID();
    tenantBId = randomUUID();

    await pool.query(
      `INSERT INTO tenants (id, name, slug, key_shard_1) VALUES (?, ?, ?, ?), (?, ?, ?, ?)`,
      [tenantAId, 'Tenant A', `tenant-a-${Date.now()}`, '0'.repeat(64), tenantBId, 'Tenant B', `tenant-b-${Date.now()}`, '0'.repeat(64)]
    );

    // tickets 需要 customer，先创建 customer
    const [cust] = await pool.query(`INSERT INTO customers (company_name, short_name, status) VALUES (?, ?, 'New')`, [`Company ${Date.now()}`, 'C']);
    const testCustomerId = cust.insertId;

    // tickets: id 是 Int autoincrement
    const [tA] = await pool.query(`INSERT INTO tickets (title, customer_id, tenant_id, status) VALUES (?, ?, ?, 'Open')`, ['Ticket A', testCustomerId, tenantAId]);
    ticketIdA = tA.insertId;

    // leave_types: id 是 VARCHAR(36)
    await pool.query(`INSERT INTO leave_types (id, tenant_id, name, paid_type, paid_ratio) VALUES (?, ?, 'Leave Type A', 'FULL', 1.0)`, [randomUUID(), tenantAId]);
    const [rows] = await pool.query(`SELECT id FROM leave_types WHERE tenant_id = ? ORDER BY id DESC LIMIT 1`, [tenantAId]);
    leaveTypeIdA = rows[0].id;
  });

  afterAll(async () => {
    if (ticketIdA) await pool.query(`DELETE FROM tickets WHERE id = ?`, [ticketIdA]);
    if (leaveTypeIdA) await pool.query(`DELETE FROM leave_types WHERE id = ?`, [leaveTypeIdA]);
    await pool.query(`DELETE FROM customers WHERE company_name LIKE 'Company%'`);
    if (tenantAId) await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantAId]);
    if (tenantBId) await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantBId]);
    await pool.end();
  });

  describe('tickets.update({ where: { id, tenant_id } })', () => {
    it('tickets + tenant_id in where should succeed after @@unique fix', async () => {
      // 有 @@unique([id, tenant_id]) 后，update 带 tenant_id 应该成功
      const updated = await prisma.tickets.update({
        where: { id: ticketIdA, tenant_id: tenantAId },
        data: { status: 'Resolved' }
      });
      expect(updated.status).toBe('Resolved');
      expect(updated.tenant_id).toBe(tenantAId);
    });

    it('跨租户更新应找不到记录（tenant_id 不匹配）', async () => {
      // 租户 B 的 tenant_id 去更新租户 A 的 ticket，应该找不到
      await expect(
        prisma.tickets.update({
          where: { id: ticketIdA, tenant_id: tenantBId },
          data: { status: 'Closed' }
        })
      ).rejects.toThrow('No record was found');
    });
  });

  describe('leave_types.update({ where: { id, tenant_id } })', () => {
    it('leave_types + tenant_id in where should succeed (无 @@unique 也行)', async () => {
      const updated = await prisma.leave_types.update({
        where: { id: leaveTypeIdA, tenant_id: tenantAId },
        data: { name: 'Updated Leave Type' }
      });
      expect(updated.name).toBe('Updated Leave Type');
      expect(updated.tenant_id).toBe(tenantAId);
    });

    it('跨租户更新应找不到记录（tenant_id 不匹配）', async () => {
      await expect(
        prisma.leave_types.update({
          where: { id: leaveTypeIdA, tenant_id: tenantBId },
          data: { name: 'Hijack' }
        })
      ).rejects.toThrow('No record was found');
    });
  });
});
