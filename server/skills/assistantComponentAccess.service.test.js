import pool from '../db.js';
import { jest } from '@jest/globals';
import {
  ASSISTANT_COMPONENT_CATALOG,
  requireAssistantSkillAccess,
} from './assistantComponentAccess.service.js';

describe('assistantComponentAccess guard', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('rejects when tenant context is missing', async () => {
    await expect(
      requireAssistantSkillAccess('tickets.list_my_tickets', { userId: '1' })
    ).rejects.toMatchObject({ code: 'TENANT_REQUIRED' });
  });

  test('rejects when actor is outside tenant', async () => {
    const q = jest.spyOn(pool, 'query');
    q.mockResolvedValueOnce([[]]);

    await expect(
      requireAssistantSkillAccess('tickets.list_my_tickets', { userId: '1', tenantId: 'tenant-a' })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('rejects when access flag is absent (default deny)', async () => {
    const q = jest.spyOn(pool, 'query');
    q.mockResolvedValueOnce([[{ id: 1 }]]);
    q.mockResolvedValueOnce([[]]);

    await expect(
      requireAssistantSkillAccess('tickets.list_my_tickets', { userId: '1', tenantId: 'tenant-a' })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('allows read when component read flag is enabled', async () => {
    const q = jest.spyOn(pool, 'query');
    q.mockResolvedValueOnce([[{ id: 1 }]]);
    q.mockResolvedValueOnce([[{ component_key: 'tickets', can_read: 1, can_update: 0 }]]);

    await expect(
      requireAssistantSkillAccess('tickets.list_my_tickets', { userId: '1', tenantId: 'tenant-a' })
    ).resolves.toMatchObject({ componentKey: 'tickets', action: 'read' });
  });

  test('maps expanded primary domains in component catalog', () => {
    const keys = ASSISTANT_COMPONENT_CATALOG.map((item) => item.componentKey);
    expect(keys).toEqual(
      expect.arrayContaining([
        'sales_projects',
        'product_roadmap',
        'qa',
        'knowledge',
        'recruitment',
        'members',
        'tasks',
        'tenant_settings',
        'cloud_billing',
        'expense_reports',
        'expenses',
        'invoices',
        'loans_writeoffs',
        'counterparties',
      ])
    );
  });

  test('allows update when expanded component update flag is enabled', async () => {
    const q = jest.spyOn(pool, 'query');
    q.mockResolvedValueOnce([[{ id: 1 }]]);
    q.mockResolvedValueOnce([[{ component_key: 'customers', can_read: 1, can_update: 1 }]]);

    await expect(
      requireAssistantSkillAccess('customers.create_customer', { userId: '1', tenantId: 'tenant-a' })
    ).resolves.toMatchObject({ componentKey: 'customers', action: 'update' });
  });

  test('maps expense_reports skills to expense_reports component access', async () => {
    const q = jest.spyOn(pool, 'query');
    q.mockResolvedValueOnce([[{ id: 1 }]]);
    q.mockResolvedValueOnce([[{ component_key: 'expense_reports', can_read: 1, can_update: 0 }]]);

    await expect(
      requireAssistantSkillAccess('expense_reports.list_reports', { userId: '1', tenantId: 'tenant-a' })
    ).resolves.toMatchObject({ componentKey: 'expense_reports', action: 'read' });
  });

  test('maps loans_writeoffs skills to loans_writeoffs component access', async () => {
    const q = jest.spyOn(pool, 'query');
    q.mockResolvedValueOnce([[{ id: 1 }]]);
    q.mockResolvedValueOnce([[{ component_key: 'loans_writeoffs', can_read: 1, can_update: 0 }]]);

    await expect(
      requireAssistantSkillAccess('loans_writeoffs.list_advances', { userId: '1', tenantId: 'tenant-a' })
    ).resolves.toMatchObject({ componentKey: 'loans_writeoffs', action: 'read' });
  });
});

