/**
 * 集成测试：feishu.group.command-handlers.js 的 tenant_id 隔离
 *
 * 测试点：
 * 1. tickets.findUnique + tenant_id（handleDisbandGroup 权限检查）
 * 2. feishu_group_members.findFirst + tenant_id（handleResolvedMessage 群成员查询）
 * 3. tickets.findUnique + tenant_id（handleAddFollowUp fallback actorId x2）
 *
 * 运行方法：
 *   npm run test:infra:up
 *   npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/feishu-group-handlers-tenant-isolation.test.js --runInBand
 */

import { randomUUID } from 'crypto';
import prisma from '../../utils/prisma.js';
import pool from '../../db.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Feishu Group Handlers — tenant_id 隔离集成测试', () => {
  let tenantAId;
  let tenantBId;
  let ticketIdA;
  let ticketIdB;
  let groupIdA;
  let groupIdB;
  let userIdA; // 系统用户 ID（tenant A）
  let userIdB; // 系统用户 ID（tenant B）
  let feishuUserIdA = 'ou_test_open_id_a';
  let feishuUserIdB = 'ou_test_open_id_b';
  let customerIdA;
  let customerIdB;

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

    // 创建系统用户（users 表: name, email 必填，无 status 字段）
    const [userA] = await pool.query(
      `INSERT INTO users (name, email, feishu_open_id, tenant_id) VALUES (?, ?, ?, ?)`,
      [`User A ${Date.now()}`, `usera${Date.now()}@test.com`, feishuUserIdA, tenantAId]
    );
    userIdA = userA.insertId;
    const [userB] = await pool.query(
      `INSERT INTO users (name, email, feishu_open_id, tenant_id) VALUES (?, ?, ?, ?)`,
      [`User B ${Date.now()}`, `userb${Date.now()}@test.com`, feishuUserIdB, tenantBId]
    );
    userIdB = userB.insertId;

    // tickets: Int autoincrement id
    const [tA] = await pool.query(
      `INSERT INTO tickets (title, customer_id, tenant_id, assigned_to, status) VALUES (?, ?, ?, ?, 'Open')`,
      [`Ticket A ${Date.now()}`, customerIdA, tenantAId, userIdA]
    );
    ticketIdA = tA.insertId;
    const [tB] = await pool.query(
      `INSERT INTO tickets (title, customer_id, tenant_id, assigned_to, status) VALUES (?, ?, ?, ?, 'Open')`,
      [`Ticket B ${Date.now()}`, customerIdB, tenantBId, userIdB]
    );
    ticketIdB = tB.insertId;

    // ticket_feishu_groups: 群与工单绑定（列: ticket_id, tenant_id, feishu_group_id, group_name）
    const [gA] = await pool.query(
      `INSERT INTO ticket_feishu_groups (ticket_id, tenant_id, feishu_group_id, group_name) VALUES (?, ?, ?, ?)`,
      [ticketIdA, tenantAId, `feishu_group_a_${Date.now()}`, 'Group A']
    );
    groupIdA = gA.insertId;
    const [gB] = await pool.query(
      `INSERT INTO ticket_feishu_groups (ticket_id, tenant_id, feishu_group_id, group_name) VALUES (?, ?, ?, ?)`,
      [ticketIdB, tenantBId, `feishu_group_b_${Date.now()}`, 'Group B']
    );
    groupIdB = gB.insertId;

    // feishu_group_members: 群成员
    await pool.query(
      `INSERT INTO feishu_group_members (group_id, feishu_user_id, tenant_id, user_id) VALUES (?, ?, ?, ?)`,
      [groupIdA, feishuUserIdA, tenantAId, userIdA]
    );
    await pool.query(
      `INSERT INTO feishu_group_members (group_id, feishu_user_id, tenant_id, user_id) VALUES (?, ?, ?, ?)`,
      [groupIdB, feishuUserIdB, tenantBId, userIdB]
    );
  });

  afterAll(async () => {
    // 清理顺序：先子表后主表
    if (groupIdA) await pool.query(`DELETE FROM feishu_group_members WHERE group_id = ?`, [groupIdA]);
    if (groupIdB) await pool.query(`DELETE FROM feishu_group_members WHERE group_id = ?`, [groupIdB]);
    if (groupIdA) await pool.query(`DELETE FROM ticket_feishu_groups WHERE id = ?`, [groupIdA]);
    if (groupIdB) await pool.query(`DELETE FROM ticket_feishu_groups WHERE id = ?`, [groupIdB]);
    if (ticketIdA) await pool.query(`DELETE FROM tickets WHERE id = ?`, [ticketIdA]);
    if (ticketIdB) await pool.query(`DELETE FROM tickets WHERE id = ?`, [ticketIdB]);
    if (userIdA) await pool.query(`DELETE FROM users WHERE id = ?`, [userIdA]);
    if (userIdB) await pool.query(`DELETE FROM users WHERE id = ?`, [userIdB]);
    if (customerIdA) await pool.query(`DELETE FROM customers WHERE id = ?`, [customerIdA]);
    if (customerIdB) await pool.query(`DELETE FROM customers WHERE id = ?`, [customerIdB]);
    if (tenantAId) await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantAId]);
    if (tenantBId) await pool.query(`DELETE FROM tenants WHERE id = ?`, [tenantBId]);
    await pool.end();
  });

  // ============================================================
  // 测试 1: tickets.findUnique + tenant_id（handleDisbandGroup 权限检查）
  // ============================================================
  describe('prisma.tickets.findUnique({ where: { id, tenant_id } })', () => {
    it('正确 tenant_id 应返回工单', async () => {
      const ticket = await prisma.tickets.findUnique({
        where: { id: ticketIdA, tenant_id: tenantAId },
        select: { assigned_to: true },
      });
      expect(ticket).not.toBeNull();
      expect(ticket.assigned_to).toBe(userIdA);
    });

    it('错误 tenant_id 应返回 null（跨租户隔离）', async () => {
      const ticket = await prisma.tickets.findUnique({
        where: { id: ticketIdA, tenant_id: tenantBId },
        select: { assigned_to: true },
      });
      expect(ticket).toBeNull();
    });

    it('ticket B 用 tenant B 查询应返回对应记录', async () => {
      const ticket = await prisma.tickets.findUnique({
        where: { id: ticketIdB, tenant_id: tenantBId },
        select: { assigned_to: true },
      });
      expect(ticket).not.toBeNull();
      expect(ticket.assigned_to).toBe(userIdB);
    });

    it('ticket B 用 tenant A 查询应返回 null', async () => {
      const ticket = await prisma.tickets.findUnique({
        where: { id: ticketIdB, tenant_id: tenantAId },
        select: { assigned_to: true },
      });
      expect(ticket).toBeNull();
    });
  });

  // ============================================================
  // 测试 2: feishu_group_members.findFirst + tenant_id（handleResolvedMessage 群成员查询）
  // ============================================================
  describe('prisma.feishu_group_members.findFirst({ where: { group_id, feishu_user_id, tenant_id } })', () => {
    it('正确 tenant_id 应返回群成员', async () => {
      const member = await prisma.feishu_group_members.findFirst({
        where: {
          group_id: groupIdA,
          feishu_user_id: feishuUserIdA,
          tenant_id: tenantAId,
        },
        include: { users: { select: { id: true, name: true } } },
      });
      expect(member).not.toBeNull();
      expect(member.users.id).toBe(userIdA);
    });

    it('错误 tenant_id 应返回 null（跨租户隔离）', async () => {
      const member = await prisma.feishu_group_members.findFirst({
        where: {
          group_id: groupIdA,
          feishu_user_id: feishuUserIdA,
          tenant_id: tenantBId, // 错误租户
        },
        include: { users: { select: { id: true, name: true } } },
      });
      expect(member).toBeNull();
    });

    it('tenant B 成员用 tenant B 查询应返回对应记录', async () => {
      const member = await prisma.feishu_group_members.findFirst({
        where: {
          group_id: groupIdB,
          feishu_user_id: feishuUserIdB,
          tenant_id: tenantBId,
        },
        include: { users: { select: { id: true, name: true } } },
      });
      expect(member).not.toBeNull();
      expect(member.users.id).toBe(userIdB);
    });

    it('tenant B 成员用 tenant A 查询应返回 null', async () => {
      const member = await prisma.feishu_group_members.findFirst({
        where: {
          group_id: groupIdB,
          feishu_user_id: feishuUserIdB,
          tenant_id: tenantAId,
        },
        include: { users: { select: { id: true, name: true } } },
      });
      expect(member).toBeNull();
    });
  });

  // ============================================================
  // 测试 3: tickets.findUnique + select assigned_to + created_by（handleAddFollowUp fallback）
  // ============================================================
  describe('prisma.tickets.findUnique({ where: { id, tenant_id }, select: { assigned_to, created_by } })', () => {
    it('正确 tenant_id 应返回 assigned_to 和 created_by', async () => {
      const ticket = await prisma.tickets.findUnique({
        where: { id: ticketIdA, tenant_id: tenantAId },
        select: { assigned_to: true, created_by: true },
      });
      expect(ticket).not.toBeNull();
      expect(ticket.assigned_to).toBe(userIdA);
      expect(ticket.created_by).toBeNull(); // 本测试未设置 created_by
    });

    it('错误 tenant_id 应返回 null', async () => {
      const ticket = await prisma.tickets.findUnique({
        where: { id: ticketIdA, tenant_id: tenantBId },
        select: { assigned_to: true, created_by: true },
      });
      expect(ticket).toBeNull();
    });
  });
});
