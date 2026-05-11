/**
 * Todo follow-ups table + Prisma CRUD (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/todoFollowups.schema.test.js --runInBand
 */
import { jest } from '@jest/globals';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('todo_followups schema and Prisma', () => {
  let prisma;

  beforeAll(async () => {
    const mod = await import('../../utils/prisma.js');
    prisma = mod.default;
  });

  it('uses canonical user_id column (no created_by drift)', async () => {
    const rows = await prisma.$queryRawUnsafe('SHOW COLUMNS FROM todo_followups');
    const names = rows.map((r) => String(r.Field));
    expect(names).toContain('user_id');
    expect(names).not.toContain('created_by');
  });

  it('creates and deletes a follow-up row linked to a todo', async () => {
    const user = await prisma.users.findFirst({ select: { id: true } });
    if (!user?.id) {
      console.warn('todo_followups integration test skipped: no users row');
      return;
    }

    const todo = await prisma.todos.create({
      data: {
        title: 'Integration Todo Follow-up Test',
        status: 'Pending',
        is_important: false
      }
    });

    const row = await prisma.todo_followups.create({
      data: {
        todo_id: todo.id,
        user_id: user.id,
        content: '<p>integration</p>',
        created_at: new Date(),
        updated_at: new Date()
      }
    });

    expect(row.id).toBeGreaterThan(0);
    expect(row.todo_id).toBe(todo.id);

    const list = await prisma.todo_followups.findMany({
      where: { todo_id: todo.id }
    });
    expect(list.length).toBeGreaterThanOrEqual(1);

    await prisma.todo_followups.delete({ where: { id: row.id } });
    await prisma.todos.delete({ where: { id: todo.id } });
  }, 60000);

  it('handles empty todo_followups result', async () => {
    const rows = await prisma.$queryRawUnsafe('SELECT * FROM todo_followups WHERE id = -1 LIMIT 1');
    expect(Array.isArray(rows)).toBe(true);
  });

  it('handles null user_id in followups', async () => {
    const rows = await prisma.$queryRawUnsafe(
      'SELECT * FROM todo_followups WHERE user_id IS NULL LIMIT 1'
    );
    expect(Array.isArray(rows)).toBe(true);
  });
});
