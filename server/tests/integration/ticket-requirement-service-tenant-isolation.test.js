/**
 * 集成测试：ticketRequirement.service.js 的 tenant_id 隔离
 *
 * 测试点：
 * 1. createTicketRequirement — 创建时设置 tenant_id
 * 2. updateTicketRequirement — 按 tenant_id 查找并更新
 * 3. deleteTicketRequirement — 按 tenant_id 查找并删除
 * 4. 跨租户隔离：tenant B 的 tenant_id 无法操作 tenant A 的数据
 *
 * 运行方法：
 *   npm run test:infra:up
 *   npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/ticket-requirement-service-tenant-isolation.test.js --runInBand
 */

import { randomUUID } from 'crypto';
import {
  createTicketRequirement,
  updateTicketRequirement,
  deleteTicketRequirement,
  getTicketRequirements,
} from '../../modules/tickets/ticketRequirement.service.js';
import prisma from '../../utils/prisma.js';
import pool from '../../db.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('TicketRequirement Service — tenant_id 隔离集成测试', () => {
  let tenantAId;
  let tenantBId;
  let ticketIdA;
  let ticketIdB;
  let customerIdA;
  let customerIdB;
  let userIdA = '1';
  let userNameA = 'User A';

  beforeAll(async () => {
    tenantAId = randomUUID();
    tenantBId = randomUUID();

    // 创建租户
    await pool.query(
      `INSERT INTO tenants (id, name, slug, key_shard_1) VALUES (?, ?, ?, ?), (?, ?, ?, ?)`,
      [tenantAId, 'Tenant A', `tenant-a-${Date.now()}`, '0'.repeat(64), tenantBId, 'Tenant B', `tenant-b-${Date.now()}`, '0'.repeat(64)]
    );

    // 创建客户
    const [custA] = await pool.query(`INSERT INTO customers (company_name, short_name, status) VALUES (?, ?, 'New')`, [`Company A ${Date.now()}`, 'CA']);
    customerIdA = custA.insertId;
    const [custB] = await pool.query(`INSERT INTO customers (company_name, short_name, status) VALUES (?, ?, 'New')`, [`Company B ${Date.now()}`, 'CB']);
    customerIdB = custB.insertId;

    // 创建 tickets
    const [tA] = await pool.query(
      `INSERT INTO tickets (title, customer_id, tenant_id, status) VALUES (?, ?, ?, 'Open')`,
      [`Ticket A ${Date.now()}`, customerIdA, tenantAId]
    );
    ticketIdA = tA.insertId;
    const [tB] = await pool.query(
      `INSERT INTO tickets (title, customer_id, tenant_id, status) VALUES (?, ?, ?, 'Open')`,
      [`Ticket B ${Date.now()}`, customerIdB, tenantBId]
    );
    ticketIdB = tB.insertId;
  });

  afterAll(async () => {
    if (ticketIdA) await pool.query(`DELETE FROM tickets WHERE id = ?`, [ticketIdA]);
    if (ticketIdB) await pool.query(`DELETE FROM tickets WHERE id = ?`, [ticketIdB]);
    if (customerIdA) await pool.query(`DELETE FROM customers WHERE id = ?`, [customerIdA]);
    if (customerIdB) await pool.query(`DELETE FROM customers WHERE id = ?`, [customerIdB]);
    if (tenantAId) await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantAId]);
    if (tenantBId) await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantBId]);
    await pool.end();
  });

  // ============================================================
  // 测试 1: createTicketRequirement
  // ============================================================
  describe('createTicketRequirement', () => {
    it('应成功创建 ticket_requirements 记录并包含 tenant_id', async () => {
      const data = {
        ticketId: String(ticketIdA),
        title: 'Requirement A',
        description: 'Description A',
        priority: 'High',
        status: 'Pending',
      };
      const result = await createTicketRequirement(userIdA, userNameA, data, tenantAId);

      expect(result).not.toBeNull();
      expect(result.id).toBeDefined();
      expect(result.title).toBe('Requirement A');
      expect(result.ticketId).toBe(String(ticketIdA));

      // 验证数据库中 tenant_id 正确
      const raw = await prisma.ticket_requirements.findUnique({ where: { id: result.id } });
      expect(raw.tenant_id).toBe(tenantAId);
      expect(raw.ticket_id).toBe(ticketIdA);
    });

    it('tenant_id 不匹配 assertTicketInTenant 应抛出错误', async () => {
      const data = {
        ticketId: String(ticketIdA), // 属于 tenantA
        title: 'Requirement Wrong Tenant',
        description: 'Description',
      };
      // 用 tenantB 的 ID 去创建属于 tenantA 的工单的 requirement，应失败
      await expect(
        createTicketRequirement(userIdA, userNameA, data, tenantBId)
      ).rejects.toThrow('Ticket not found');
    });
  });

  // ============================================================
  // 测试 2: updateTicketRequirement
  // ============================================================
  describe('updateTicketRequirement', () => {
    let requirementIdA;
    let requirementIdB;

    beforeAll(async () => {
      // 创建两个租户各自的 requirement
      const dataA = { ticketId: String(ticketIdA), title: 'Req A', description: 'Desc A' };
      const dataB = { ticketId: String(ticketIdB), title: 'Req B', description: 'Desc B' };
      const reqA = await createTicketRequirement(userIdA, userNameA, dataA, tenantAId);
      const reqB = await createTicketRequirement(userIdA, userNameA, dataB, tenantBId);
      requirementIdA = reqA.id;
      requirementIdB = reqB.id;
    });

    afterAll(async () => {
      if (requirementIdA) {
        await prisma.ticket_requirements.deleteMany({ where: { id: requirementIdA } });
      }
      if (requirementIdB) {
        await prisma.ticket_requirements.deleteMany({ where: { id: requirementIdB } });
      }
    });

    it('正确 tenant_id 应成功更新', async () => {
      const result = await updateTicketRequirement(
        requirementIdA,
        { title: 'Updated Title A', priority: 'Low' },
        tenantAId
      );
      expect(result.title).toBe('Updated Title A');
      expect(result.priority).toBe('Low');
    });

    it('错误 tenant_id 更新应抛出 not found', async () => {
      await expect(
        updateTicketRequirement(requirementIdA, { title: 'Hijack' }, tenantBId)
      ).rejects.toThrow('Ticket requirement not found');
    });

    it('不存在的 ID 应抛出 not found', async () => {
      await expect(
        updateTicketRequirement(randomUUID(), { title: 'Ghost' }, tenantAId)
      ).rejects.toThrow('Ticket requirement not found');
    });

    it('tenant B 的记录用 tenant A 无法更新', async () => {
      await expect(
        updateTicketRequirement(requirementIdB, { title: 'Hijack B' }, tenantAId)
      ).rejects.toThrow('Ticket requirement not found');
    });
  });

  // ============================================================
  // 测试 3: deleteTicketRequirement
  // ============================================================
  describe('deleteTicketRequirement', () => {
    let requirementIdC;
    let requirementIdD;

    beforeAll(async () => {
      const dataC = { ticketId: String(ticketIdA), title: 'Req C', description: 'Desc C' };
      const dataD = { ticketId: String(ticketIdB), title: 'Req D', description: 'Desc D' };
      const reqC = await createTicketRequirement(userIdA, userNameA, dataC, tenantAId);
      const reqD = await createTicketRequirement(userIdA, userNameA, dataD, tenantBId);
      requirementIdC = reqC.id;
      requirementIdD = reqD.id;
    });

    it('正确 tenant_id 应成功删除', async () => {
      const result = await deleteTicketRequirement(requirementIdC, tenantAId);
      expect(result.success).toBe(true);

      // 验证已删除
      const raw = await prisma.ticket_requirements.findUnique({ where: { id: requirementIdC } });
      expect(raw).toBeNull();
    });

    it('错误 tenant_id 删除应抛出 not found', async () => {
      // tenantB 尝试删除 tenantA 的记录，assertTicketInTenant 应先检查 ticket 是否属于 tenantB
      // 由于 requirementIdC 属于 tenantA 的工单，assertTicketInTenant(ticketId=tenantA's ticket, tenantB) 会先抛出
      await expect(
        deleteTicketRequirement(requirementIdC, tenantBId)
      ).rejects.toThrow('Ticket requirement not found');
    });

    it('tenant B 的记录用 tenant A 无法删除', async () => {
      await expect(
        deleteTicketRequirement(requirementIdD, tenantAId)
      ).rejects.toThrow('Ticket requirement not found');

      // 验证数据还在
      const raw = await prisma.ticket_requirements.findUnique({ where: { id: requirementIdD } });
      expect(raw).not.toBeNull();
    });

    afterAll(async () => {
      if (requirementIdC) {
        await prisma.ticket_requirements.deleteMany({ where: { id: requirementIdC } });
      }
      if (requirementIdD) {
        await prisma.ticket_requirements.deleteMany({ where: { id: requirementIdD } });
      }
    });
  });

  // ============================================================
  // 测试 4: getTicketRequirements — 列表查询带 tenant_id
  // ============================================================
  describe('getTicketRequirements', () => {
    let reqId1;
    let reqId2;

    beforeAll(async () => {
      // 在 tenant A 下创建两个 requirements
      const d1 = { ticketId: String(ticketIdA), title: 'Get Req 1', description: 'Desc' };
      const d2 = { ticketId: String(ticketIdA), title: 'Get Req 2', description: 'Desc' };
      const r1 = await createTicketRequirement(userIdA, userNameA, d1, tenantAId);
      const r2 = await createTicketRequirement(userIdA, userNameA, d2, tenantAId);
      reqId1 = r1.id;
      reqId2 = r2.id;
    });

    afterAll(async () => {
      if (reqId1) await prisma.ticket_requirements.deleteMany({ where: { id: reqId1 } });
      if (reqId2) await prisma.ticket_requirements.deleteMany({ where: { id: reqId2 } });
    });

    it('应只返回属于当前 tenant 的 requirements', async () => {
      const results = await getTicketRequirements(ticketIdA, tenantAId);
      const ids = results.map((r) => r.id);
      expect(ids).toContain(reqId1);
      expect(ids).toContain(reqId2);
    });

    it('tenant B 查 tenant A 的工单应抛出错误（跨租户隔离）', async () => {
      // assertTicketInTenant 检查 ticket 是否属于该租户，跨租户查询应抛出
      await expect(
        getTicketRequirements(ticketIdA, tenantBId)
      ).rejects.toThrow('Ticket not found');
    });
  });
});
