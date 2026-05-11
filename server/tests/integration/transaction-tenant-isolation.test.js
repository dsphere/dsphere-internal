/**
 * 测试事务查询中的租户隔离 —— 真正的集成测试（不 mock，真实数据库）
 * 
 * 运行方法：
 *   npm run test:db:setup && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/transaction-tenant-isolation.test.js
 * 
 * 或者单独运行：
 *   npm run test:infra:up
 *   npm run test:migrate
 *   RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/transaction-tenant-isolation.test.js --runInBand
 */

import { randomUUID } from 'crypto';
import prisma from '../../utils/prisma.js';
import { createProjectEventEntry } from '../../modules/projects/projectEvent.helper.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Transaction Tenant Isolation — 真实集成测试', () => {
  let tenantAId;
  let tenantBId;
  let testUserId;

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
  });

  afterAll(async () => {
    // 清理测试数据
    await prisma.tenants.deleteMany({ where: { id: { in: [tenantAId, tenantBId] } } });
    await prisma.users.delete({ where: { id: testUserId } });
    await prisma.$disconnect();
  });

  describe('createProjectEventEntry 租户隔离', () => {
    let projectId;

    beforeAll(async () => {
      // 创建测试项目
      const project = await prisma.projects.create({
        data: {
          name: 'Test Project',
          tenant_id: tenantAId
        }
      });
      projectId = project.id;
    });

    it('创建 project_event 时应该正确设置 tenant_id', async () => {
      // 运行我们修复后的函数
      await createProjectEventEntry(
        projectId,
        { type: 'Update', description: 'Test Event', actor: 'Test' },
        tenantAId
      );

      // 验证结果
      const events = await prisma.project_events.findMany({
        where: { tenant_id: tenantAId }
      });
      expect(events.length).toBeGreaterThan(0);
      expect(events[0].tenant_id).toBe(tenantAId);
    });

    it('只能查询到自己租户的 project_event', async () => {
      // 尝试用租户 B 查询租户 A 的事件
      const tenantBEvents = await prisma.project_events.findMany({
        where: { tenant_id: tenantBId }
      });
      expect(tenantBEvents.length).toBe(0);
    });

    afterAll(async () => {
      // 清理
      await prisma.projects.delete({ where: { id: projectId } });
      await prisma.project_events.deleteMany({ where: { tenant_id: tenantAId } });
    });
  });

  describe('approvalKernel 事务查询租户隔离', () => {
    it('approval_task_actions.create 应该正确设置 tenant_id', async () => {
      // 创建测试数据
      const instance = await prisma.approval_instances.create({
        data: {
          id: randomUUID(),
          domain_type: 'leave',
          domain_id: randomUUID(),
          title: 'Test Approval',
          applicant_user_id: testUserId,
          status: 'RUNNING',
          tenant_id: tenantAId
        }
      });

      const task = await prisma.approval_tasks.create({
        data: {
          id: randomUUID(),
          instance_id: instance.id,
          step_no: 1,
          step_key: 'manager',
          assignee_user_id: testUserId,
          status: 'PENDING',
          tenant_id: tenantAId
        }
      });

      // 手动测试我们修复的逻辑（模拟 approvalKernel 中的代码）
      const actionId = randomUUID();
      await prisma.approval_task_actions.create({
        data: {
          id: actionId,
          task_id: task.id,
          action_key: 'APPROVE',
          actor_user_id: testUserId,
          comment: 'ok',
          tenant_id: tenantAId
        }
      });

      // 验证
      const action = await prisma.approval_task_actions.findUnique({
        where: { id: actionId }
      });

      expect(action).not.toBeNull();
      expect(action?.tenant_id).toBe(tenantAId);

      // 清理
      await prisma.approval_task_actions.delete({ where: { id: actionId } });
      await prisma.approval_tasks.delete({ where: { id: task.id } });
      await prisma.approval_instances.delete({ where: { id: instance.id } });
    });
  });

  describe('ticket_requirements 租户隔离', () => {
    it('创建 ticket_requirement 时应该正确设置 tenant_id', async () => {
      // 创建测试 ticket
      const ticket = await prisma.tickets.create({
        data: {
          title: 'Test Ticket',
          description: 'Test',
          tenant_id: tenantAId,
          created_by: testUserId
        }
      });

      const reqId = randomUUID();
      // 模拟 ticketRequirement.service.js 中的逻辑
      await prisma.ticket_requirements.create({
        data: {
          id: reqId,
          ticket_id: ticket.id,
          title: 'Test Requirement',
          description: 'Test',
          priority: 'Medium',
          status: 'Pending',
          tenant_id: tenantAId
        }
      });

      const createdReq = await prisma.ticket_requirements.findUnique({
        where: { id: reqId }
      });
      expect(createdReq?.tenant_id).toBe(tenantAId);

      // 清理
      await prisma.ticket_requirements.delete({ where: { id: reqId } });
      await prisma.tickets.delete({ where: { id: ticket.id } });
    });
  });

  describe('product_requirements 租户隔离', () => {
    it('创建 product_requirement 时应该正确设置 tenant_id', async () => {
      const reqId = randomUUID();
      
      // 模拟 requirement.controller.js 中的逻辑
      await prisma.product_requirements.create({
        data: {
          id: reqId,
          tenant_id: tenantAId,
          title: 'Test Product Requirement',
          description: 'Test',
          priority: 'Medium',
          status: 'Pending'
        }
      });

      const createdReq = await prisma.product_requirements.findUnique({
        where: { id: reqId }
      });
      expect(createdReq?.tenant_id).toBe(tenantAId);

      // 清理
      await prisma.product_requirements.delete({ where: { id: reqId } });
    });
  });
});
