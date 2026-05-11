import { jest } from '@jest/globals';
import { execute } from '../skills.executor.js';

jest.mock('../skills.executor.js', () => ({
    execute: jest.fn(),
}));

describe('RD / sales / runner skills — permission gate', () => {
  test('rd_projects.list_projects denied without API_RD_PROJECTS_READ', async () => {
    const env = await execute(
      'rd_projects.list_projects',
      {},
      { userId: '1', userName: 'T', source: 'test', pageAccess: [], skipAssistantAccessGuard: true }
    );
    expect(env.error).toBeTruthy();
    expect(env.error.code).toBe('FORBIDDEN');
  });

  test('customers.create_follow_up denied without API_CUSTOMERS_EDIT', async () => {
    const env = await execute(
      'customers.create_follow_up',
      { customerId: '1', description: 'x' },
      { userId: '1', userName: 'T', source: 'test', pageAccess: ['API_CUSTOMERS_READ'], skipAssistantAccessGuard: true }
    );
    expect(env.error).toBeTruthy();
    expect(env.error.code).toBe('FORBIDDEN');
  });

  test('runner.dispatch_rdtask_job denied without QA or PRODUCT_ROADMAP edit', async () => {
    const env = await execute(
      'runner.dispatch_rdtask_job',
      { title: 'Job' },
      { userId: '1', userName: 'T', source: 'test', pageAccess: ['API_RD_PROJECTS_EDIT'], skipAssistantAccessGuard: true }
    );
    expect(env.error).toBeTruthy();
    expect(env.error.code).toBe('FORBIDDEN');
  });

  test('customers.get_marketing_doc_by_id validates positive integer id', async () => {
    const env = await execute(
      'customers.get_marketing_doc_by_id',
      { documentId: 'abc' },
      { userId: '1', userName: 'T', source: 'test', tenantId: 'tenant-a', pageAccess: ['API_CUSTOMERS_READ'], skipAssistantAccessGuard: true }
    );
    expect(env.error).toBeTruthy();
    expect(env.error.code).toBe('INVALID_ARGUMENT');
  });

  test('customers.create_customer_deploy_log requires title', async () => {
    const env = await execute(
      'customers.create_customer_deploy_log',
      { customerId: '1' },
      { userId: '1', userName: 'T', source: 'test', tenantId: 'tenant-a', pageAccess: ['API_CUSTOMERS_EDIT'], skipAssistantAccessGuard: true }
    );
    expect(env.error).toBeTruthy();
    expect(env.error.code).toBe('INVALID_ARGUMENT');
  });
});
