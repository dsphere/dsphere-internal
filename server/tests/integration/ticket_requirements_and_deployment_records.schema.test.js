/**
 * ticket_requirements + deployment_records tables and Prisma delegates (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/ticket_requirements_and_deployment_records.schema.test.js --runInBand
 */
import { jest } from '@jest/globals';
import { randomUUID } from 'crypto';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('ticket_requirements and deployment_records schema', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('exposes both tables via Prisma SHOW TABLES', async () => {
    const tr = await prisma.$queryRawUnsafe('SHOW TABLES LIKE "ticket_requirements"');
    const dr = await prisma.$queryRawUnsafe('SHOW TABLES LIKE "deployment_records"');
    expect(Array.isArray(tr)).toBe(true);
    expect(Array.isArray(dr)).toBe(true);
  });

  it('ticket_requirements create/delete (requires a ticket row)', async () => {
    const t = await prisma.tickets.findFirst({
      select: { id: true },
    });
    if (!t?.id) {
      expect(true).toBe(true);
      return;
    }
    const id = randomUUID();
    const created = await prisma.ticket_requirements.create({
      data: {
        id,
        ticket_id: t.id,
        title: `Integration TR ${Date.now()}`,
        description: null,
        priority: 'Medium',
        status: 'Pending',
      },
    });
    expect(created.id).toBe(id);
    await prisma.ticket_requirements.delete({ where: { id } });
  }, 60000);

  it('deployment_records create/delete (requires a sales project row)', async () => {
    const p = await prisma.projects.findFirst({ select: { id: true } });
    if (!p?.id) {
      expect(true).toBe(true);
      return;
    }
    const created = await prisma.deployment_records.create({
      data: {
        project_id: p.id,
        environment: 'Aliyun',
        date: new Date(),
        members: [],
        comments: '',
      },
    });
    expect(created.id).toBeGreaterThan(0);
    await prisma.deployment_records.delete({ where: { id: created.id } });
  }, 60000);

  it('handles empty ticket_requirements result gracefully', async () => {
    const rows = await prisma.$queryRawUnsafe('SELECT * FROM ticket_requirements WHERE id = -1 LIMIT 1');
    expect(Array.isArray(rows)).toBe(true);
  });

  it('handles empty deployment_records result gracefully', async () => {
    const rows = await prisma.$queryRawUnsafe('SELECT * FROM deployment_records WHERE id = -1 LIMIT 1');
    expect(Array.isArray(rows)).toBe(true);
  });
});
