/**
 * P1 approval kernel tables — migration + Prisma CRUD (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/approvalKernel.schema.test.js --runInBand
 */
// jest.mock('../../utils/prisma.js') // Edge case: mock prisma for isolated schema validation
import { randomUUID } from 'crypto';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('approval kernel schema (approval_instances / tasks / actions)', () => {
    let prisma;

    beforeAll(async () => {
        const mod = await import('../../utils/prisma.js');
        prisma = mod.default;
    });

    it('has approval_instances / approval_tasks / approval_task_actions / approval_domain_bindings columns', async () => {
        const ti = await prisma.$queryRawUnsafe('SHOW COLUMNS FROM approval_instances');
        const tt = await prisma.$queryRawUnsafe('SHOW COLUMNS FROM approval_tasks');
        const ta = await prisma.$queryRawUnsafe('SHOW COLUMNS FROM approval_task_actions');
        const tb = await prisma.$queryRawUnsafe('SHOW COLUMNS FROM approval_domain_bindings');
        expect(ti.map((r) => String(r.Field))).toContain('domain_type');
        expect(tt.map((r) => String(r.Field))).toContain('instance_id');
        expect(ta.map((r) => String(r.Field))).toContain('idempotency_key');
        expect(tb.map((r) => String(r.Field))).toContain('finalize_hook');
    });

    it('does not keep legacy approval_flow_definitions table', async () => {
        const rows = await prisma.$queryRawUnsafe("SHOW TABLES LIKE 'approval_flow_definitions'");
        expect(Array.isArray(rows) ? rows.length : 0).toBe(0);
    });

    it('creates instance, task, action and enforces domain uniqueness', async () => {
        const user = await prisma.users.findFirst({ select: { id: true } });
        if (!user?.id) {
            console.warn('approvalKernel integration test skipped: no users row');
            return;
        }

        const iid = randomUUID();
        const tid = randomUUID();
        const aid = randomUUID();
        const domainKey = `it-${Date.now()}`;

        const inst = await prisma.approval_instances.create({
            data: {
                id: iid,
                domain_type: 'leave',
                domain_id: domainKey,
                title: 'IT approval instance',
                applicant_user_id: user.id,
                status: 'RUNNING',
                current_step_no: 0
            }
        });
        expect(inst.id).toBe(iid);

        await expect(
            prisma.approval_instances.create({
                data: {
                    id: randomUUID(),
                    domain_type: 'leave',
                    domain_id: domainKey,
                    title: 'dup',
                    applicant_user_id: user.id
                }
            })
        ).rejects.toThrow();

        const task = await prisma.approval_tasks.create({
            data: {
                id: tid,
                instance_id: iid,
                step_no: 1,
                step_key: 'manager',
                assignee_user_id: user.id,
                status: 'PENDING'
            }
        });
        expect(task.instance_id).toBe(iid);

        await prisma.approval_task_actions.create({
            data: {
                id: aid,
                task_id: tid,
                action_key: 'APPROVE',
                actor_user_id: user.id,
                comment: 'ok',
                idempotency_key: 'req-1'
            }
        });

        await expect(
            prisma.approval_task_actions.create({
                data: {
                    id: randomUUID(),
                    task_id: tid,
                    action_key: 'APPROVE',
                    actor_user_id: user.id,
                    idempotency_key: 'req-1'
                }
            })
        ).rejects.toThrow();

        await prisma.approval_task_actions.deleteMany({ where: { task_id: tid } });
        await prisma.approval_tasks.delete({ where: { id: tid } });
        await prisma.approval_instances.delete({ where: { id: iid } });
    }, 60000);
});
