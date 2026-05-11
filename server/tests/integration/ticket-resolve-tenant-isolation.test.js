/**
 * 测试 prisma.tickets.update 带 tenant_id 的跨租户隔离
 *
 * 运行方法：
 *   npm run test:infra:up
 *   npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/ticket-resolve-tenant-isolation.test.js --runInBand
 */

import { randomUUID } from 'crypto';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library.js';
import prisma from '../../utils/prisma.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Ticket Resolve Tenant Isolation — 真实集成测试', () => {
  let tenantAId;
  let tenantBId;
  let testUserId;
  let testCustomerId;
  let ticketAId;
  let ticketBId;

  beforeAll(async () => {
    // 创建两个测试租户
    tenantAId = randomUUID();
    tenantBId = randomUUID();
    await prisma.tenants.createMany({
      data: [
        { id: tenantAId, name: 'Tenant A', subdomain: `tenant-a-${Date.now()}` },
        { id: tenantBId, name: 'Tenant B', subdomain: `tenant-b-${Date.now()}` }
      ]
    });

    // 创建测试用户
    const user = await prisma.users.create({
      data: { name: 'Test User', email: `test-${Date.now()}@example.com`, password_hash: 'hash', salt: 'salt', tenant_id: tenantAId }
    });
    testUserId = user.id;

    // 创建测试客户（两个租户共用一个客户演示跨租户隔离）
    const customer = await prisma.customers.create({
      data: { company_name: `Test Company ${Date.now()}`, short_name: 'TC', status: 'New' }
    });
    testCustomerId = customer.id;

    // 创建租户 A 的工单
    const ticketA = await prisma.tickets.create({
      data: {
        title: 'Ticket A',
        customer_id: testCustomerId,
        tenant_id: tenantAId,
        status: 'Open'
      }
    });
    ticketAId = ticketA.id;

    // 创建租户 B 的工单
    const ticketB = await prisma.tickets.create({
      data: {
        title: 'Ticket B',
        customer_id: testCustomerId,
        tenant_id: tenantBId,
        status: 'Open'
      }
    });
    ticketBId = ticketB.id;
  });

  afterAll(async () => {
    // 清理测试数据
    await prisma.tickets.deleteMany({ where: { id: { in: [ticketAId, ticketBId] } } });
    await prisma.customers.delete({ where: { id: testCustomerId } });
    await prisma.users.delete({ where: { id: testUserId } });
    await prisma.tenants.deleteMany({ where: { id: { in: [tenantAId, tenantBId] } } });
    await prisma.$disconnect();
  });

  describe('prisma.tickets.update 带 tenant_id 隔离', () => {
    it('同租户更新应成功', async () => {
      const resolvedTime = new Date();

      // 租户 A 更新自己的工单：id + tenant_id 匹配 → 成功
      const updated = await prisma.tickets.update({
        where: { id: ticketAId, tenant_id: tenantAId },
        data: {
          status: 'Resolved',
          resolved_at: resolvedTime,
          updated_at: resolvedTime
        }
      });

      expect(updated.id).toBe(ticketAId);
      expect(updated.status).toBe('Resolved');
      expect(updated.tenant_id).toBe(tenantAId);
    });

    it('跨租户更新应失败（找不到记录）', async () => {
      const resolvedTime = new Date();

      // 租户 B 尝试用 tenantAId 更新租户 A 的工单：id 存在但 tenant_id 不匹配 → 报错
      await expect(
        prisma.tickets.update({
          where: { id: ticketAId, tenant_id: tenantAId },
          data: {
            status: 'Resolved',
            resolved_at: resolvedTime,
            updated_at: resolvedTime
          }
        })
      ).rejects.toThrow(PrismaClientKnownRequestError);
    });

    it('用错误的 tenant_id 更新应找不到记录', async () => {
      // 租户 B 的 tenant_id 去更新 ticketB，但用租户 A 的 tenant_id → 找不到
      const resolvedTime = new Date();

      await expect(
        prisma.tickets.update({
          where: { id: ticketBId, tenant_id: tenantAId }, // 错误的 tenant_id
          data: {
            status: 'Resolved',
            resolved_at: resolvedTime,
            updated_at: resolvedTime
          }
        })
      ).rejects.toThrow(PrismaClientKnownRequestError);
    });

    it('工单 B 使用正确的 tenant_id 更新应成功', async () => {
      const resolvedTime = new Date();

      const updated = await prisma.tickets.update({
        where: { id: ticketBId, tenant_id: tenantBId },
        data: {
          status: 'Resolved',
          resolved_at: resolvedTime,
          updated_at: resolvedTime
        }
      });

      expect(updated.id).toBe(ticketBId);
      expect(updated.status).toBe('Resolved');
      expect(updated.tenant_id).toBe(tenantBId);
    });
  });
});
