/**
 * dsphereOrchestrator service integration tests
 *
 * Covers:
 *   - createOrchestratorTask inserts pending row with tenant_id propagation (ARCH-22 / TC-TENANT-04)
 *   - leaseNextOrchestratorJob picks oldest pending and creates run (preparing + current_run_id)
 *   - tenant scoping on lease (only sees same tenant or NULL when caller has NULL)
 *   - appendOrchestratorMessage seq monotonicity (FOLLOWUP-03):
 *       * sequential inserts produce no gaps and no duplicates
 *       * per-task scoping (each task starts seq 1)
 *       * concurrent inserts produce unique seq values 1..N
 *   - completeOrchestratorRun writes terminal status / cost on the run row
 *   - apiClient.createOrchestratorTask emits X-Tenant-Slug header when
 *     config.runnerTenantSlug is set (FU-T2-01)
 *
 * Targets DB at $DB_HOST:$DB_PORT (defaults to localhost:3306 dsphere_internal).
 * Gracefully skips entire suite when DB is unavailable.
 *
 * Test-DB state model (FU-T2-02):
 *   The lease tests use drain-loops that may consume any matching pending
 *   tasks they find. To keep runs idempotent and avoid leaking orphan ao_runs
 *   across runs (whose task_id no longer exists in ao_tasks), we:
 *     1. In `beforeAll`, sweep any NULL-tenant pending ao_tasks left over
 *        from earlier interrupted runs together with their dependent runs and
 *        messages. This neutralises the drain loops so they only see this
 *        run's own seed tasks.
 *     2. In `afterAll`, run a tag-scoped delete (this run's own rows) AND a
 *        global orphan sweep that deletes any ao_runs / ao_task_messages whose
 *        parent task no longer exists.
 *   Both steps are gated on `NODE_ENV === 'test'` so a misfire in dev cannot
 *   touch a non-test database.
 *
 *   Database shape: `createOrchestratorTask` and related paths require
 *   `ao_tasks.cli_runtime_id` (Knex `20260424120000_ao_tasks_cli_runtime_…`).
 *   With MySQL up, run in `server/`: `npm run test:migrate` before this suite
 *   so `skipIfNoOrchDb` does not no-op the task tests.
 */

import { randomUUID } from 'crypto';
import os from 'os';
import path from 'path';
import {
    createOrchestratorTask,
    leaseNextOrchestratorJob,
    updateOrchestratorTaskStatus,
    appendOrchestratorMessage,
    completeOrchestratorRun,
    listKnowledgeSourcesForTenant
} from '../../modules/dsphere_cli/orchestrator/dspherecli.orchestrator.service.js';
import { wsHub } from '../../modules/dsphere_cli/orchestrator/dspherecli.orchestrator.ws.js';
import pool from '../../db.js';

// jest.mock('../../modules/dsphere_cli/orchestrator/dspherecli.orchestrator.service.js') // Edge case: mock orchestrator

// Suite-scoped marker so we can clean up only what we inserted.
const SUITE_TAG = `orch-test-${Date.now()}`;

let dbAvailable = false;
/** false when `ao_tasks` row shape is behind migrations (e.g. missing cli_runtime_id) */
let aoTasksOrchColumnOk = true;

// Suite-scoped ai_model_configs row. createOrchestratorTask now validates
// spec_json.model_id against ai_model_configs (exists + is_active +
// dialect-compatible with the agent), so every test must pass a real row id.
let TEST_MODEL_ID = null;
const TEST_MODEL_PROVIDER = `orch-test-${Date.now()}`;
const TEST_MODEL_NAME = `orch-test-model-${Date.now()}`;

let ORCH_TENANT_ID = null;
let ORCH_USER_ID = null;
let ORCH_CFG_ID = null;
let ORCH_RT_ID = null;
let ORCH_VIBE_CLAUDE_ID = null;
let ORCH_VIBE_CURSOR_ID = null;
let ORCH_VIBE_UNSUPPORTED_ID = null;

const sweepStaleNullTenantPending = async () => {
    // Identify NULL-tenant pending leftovers (these are what the drain loops
    // would otherwise progress + leak orphan runs against). Delete them in
    // dependency order: messages → runs → tasks.
    const [staleTasks] = await pool.execute(
        "SELECT id FROM ao_tasks WHERE status = 'pending' AND tenant_id IS NULL"
    );
    const ids = staleTasks.map(r => r.id);
    if (ids.length > 0) {
        const placeholders = ids.map(() => '?').join(',');
        await pool.execute(`DELETE FROM ao_task_messages WHERE task_id IN (${placeholders})`, ids);
        await pool.execute(`DELETE FROM ao_runs WHERE task_id IN (${placeholders})`, ids);
        await pool.execute(`DELETE FROM ao_tasks WHERE id IN (${placeholders})`, ids);
    }
};

const sweepOrphanRunsAndMessages = async () => {
    // Delete ao_runs and ao_task_messages whose parent ao_tasks row is gone.
    // Defensive net for any drained-foreign-task leakage.
    await pool.execute(
        'DELETE FROM ao_task_messages WHERE task_id NOT IN (SELECT id FROM ao_tasks)'
    );
    await pool.execute(
        'DELETE FROM ao_runs WHERE task_id NOT IN (SELECT id FROM ao_tasks)'
    );
};

beforeAll(async () => {
    try {
        await pool.query('SELECT 1');
        dbAvailable = true;
    } catch (err) {
         
        console.warn('[dspherecli.orchestrator.test] DB unavailable, suite will be skipped:', err.message);
        return;
    }
    if (process.env.NODE_ENV === 'test') {
        try {
            await sweepStaleNullTenantPending();
            await sweepOrphanRunsAndMessages();
        } catch (err) {
             
            console.warn('[dspherecli.orchestrator.test] pre-test sweep failed:', err?.message || err);
        }
    }
    if (dbAvailable) {
        try {
            const [cr] = await pool.execute(
                `SELECT 1 AS ok
                   FROM information_schema.COLUMNS
                  WHERE TABLE_SCHEMA = DATABASE()
                    AND TABLE_NAME = 'ao_tasks'
                    AND COLUMN_NAME = 'cli_runtime_id'
                  LIMIT 1`
            );
            aoTasksOrchColumnOk = Boolean(cr && cr.length);
            if (!aoTasksOrchColumnOk) {
                 
                console.warn(
                    '[dspherecli.orchestrator.test] ao_tasks.cli_runtime_id missing — run `npm run test:migrate` in server/ with MySQL up.',
                );
            }
        } catch (err) {
            aoTasksOrchColumnOk = false;
             
            console.warn('[dspherecli.orchestrator.test] could not verify ao_tasks schema:', err?.message || err);
        }
    }
    // REQ-07 tests expect a global `llm-wiki` source when the DB is not pre-seeded.
    // Tenant + user: ai_model_configs.tenant_id FK; vibe + runner configs need users.id FK.
    try {
        ORCH_TENANT_ID = `t-orch-${SUITE_TAG}`.slice(0, 36);
        const tenantSlug = `orch-slug-${SUITE_TAG}`.slice(0, 100);
        await pool.execute(
            `INSERT INTO tenants (id, name, slug, key_shard_1, key_rotation_version)
             VALUES (?, ?, ?, ?, 0)`,
            [ORCH_TENANT_ID, `Orch it ${SUITE_TAG}`, tenantSlug, 'a'.repeat(64)],
        );
        const [uRes] = await pool.execute(
            'INSERT INTO users (name, email) VALUES (?, ?)',
            [`Orch it user ${SUITE_TAG}`, `orch-it-${SUITE_TAG}@example.com`],
        );
        ORCH_USER_ID = uRes.insertId;
    } catch (err) {
         
        console.warn('[dspherecli.orchestrator.test] failed to seed tenant/user fixture:', err?.message || err);
    }
    // Seed a fixture ai_model_configs row with both anthropic AND openai
    // endpoints so tests exercising claude_code OR cursor agent both succeed.
    if (ORCH_TENANT_ID) {
        try {
            const endpoints = JSON.stringify([
                { dialect: 'anthropic', base_url: 'https://test.anthropic.local', is_default: true },
                { dialect: 'openai', base_url: 'https://test.openai.local', is_default: false },
            ]);
            const modelAlias = `orch-alias-${SUITE_TAG}`.slice(0, 128);
            const [res] = await pool.execute(
                `INSERT INTO ai_model_configs
                    (tenant_id, provider, api_key, base_url, model_name, model_alias, is_active, endpoints)
                 VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
                [
                    ORCH_TENANT_ID,
                    TEST_MODEL_PROVIDER,
                    'v1:iv:cipher',
                    'https://test.anthropic.local',
                    TEST_MODEL_NAME,
                    modelAlias,
                    endpoints,
                ],
            );
            TEST_MODEL_ID = String(res.insertId);
        } catch (err) {
             
            console.warn('[dspherecli.orchestrator.test] failed to seed ai_model_configs fixture:', err?.message || err);
        }
        try {
            await pool.execute(
                `INSERT IGNORE INTO ao_knowledge_sources (tenant_id, name, source_type, config_json, scope, is_active)
                 VALUES (?, 'llm-wiki', 'git', ?, 'workspace', 1)`,
                [ORCH_TENANT_ID, JSON.stringify({ git_url: 'https://example.com/llm-wiki.git', branch: 'main' })]
            );
        } catch (err) {
             
            console.warn('[dspherecli.orchestrator.test] optional llm-wiki seed skipped:', err?.message || err);
        }
    }
    // CLI runtime + vibe agents + user runner-workspace: required by createOrchestratorTask
    if (dbAvailable && ORCH_USER_ID) {
        try {
            // vibe_code_agents.platform is varchar(16)
            const platN = String(SUITE_TAG).replace(/\D/g, '').slice(-7) || '0';
            const plClaude = `c${platN}`.slice(0, 16);
            const plCursor = `u${platN}`.slice(0, 16);
            const plBad = `q${platN}`.slice(0, 16);
            const jobPath = path.join(os.tmpdir(), `dsphere-orch-int-${SUITE_TAG.replace(/[^a-zA-Z0-9_-]/g, '')}`);
            ORCH_RT_ID = randomUUID();
            ORCH_VIBE_CLAUDE_ID = randomUUID();
            ORCH_VIBE_CURSOR_ID = randomUUID();
            ORCH_VIBE_UNSUPPORTED_ID = randomUUID();
            ORCH_CFG_ID = randomUUID();
            await pool.execute(
                `INSERT INTO dsphere_cli_runtime
                    (id, tenant_id, machine_name, os_type, status, created_at, updated_at)
                 VALUES (?, ?, 'orch-test-fix', 'windows', 'online', NOW(), NOW())`,
                [ORCH_RT_ID, ORCH_TENANT_ID],
            );
            await pool.execute(
                `INSERT INTO dsphere_cli_user_configs
                    (id, tenant_id, user_id, host_os, job_folder_path, user_role, created_at, updated_at)
                 VALUES (?, ?, ?, 'windows', ?, 'developer', NOW(), NOW())`,
                [ORCH_CFG_ID, ORCH_TENANT_ID, ORCH_USER_ID, jobPath],
            );
            await pool.execute(
                `INSERT INTO vibe_code_agents
                    (id, tenant_id, user_id, agent_type, agent_name, platform, status, created_at, updated_at)
                 VALUES (?, ?, ?, 'claude_code', 'orch claude', ?, 'offline', NOW(), NOW())`,
                [ORCH_VIBE_CLAUDE_ID, ORCH_TENANT_ID, ORCH_USER_ID, plClaude],
            );
            await pool.execute(
                `INSERT INTO vibe_code_agents
                    (id, tenant_id, user_id, agent_type, agent_name, platform, status, created_at, updated_at)
                 VALUES (?, ?, ?, 'cursor', 'orch cursor', ?, 'offline', NOW(), NOW())`,
                [ORCH_VIBE_CURSOR_ID, ORCH_TENANT_ID, ORCH_USER_ID, plCursor],
            );
            await pool.execute(
                `INSERT INTO vibe_code_agents
                    (id, tenant_id, user_id, agent_type, agent_name, platform, status, created_at, updated_at)
                 VALUES (?, ?, ?, 'qoder', 'orch bad', ?, 'offline', NOW(), NOW())`,
                [ORCH_VIBE_UNSUPPORTED_ID, ORCH_TENANT_ID, ORCH_USER_ID, plBad],
            );
        } catch (err) {
             
            console.warn('[dspherecli.orchestrator.test] failed to seed runtime/vibe fixtures:', err?.message || err);
        }
    }
});

afterAll(async () => {
    if (dbAvailable) {
        // Clean up only rows tagged by this run.
        try {
            const [tasks] = await pool.execute(
                "SELECT id FROM ao_tasks WHERE title LIKE ?",
                [`%${SUITE_TAG}%`]
            );
            const ids = tasks.map(r => r.id);
            if (ids.length > 0) {
                const placeholders = ids.map(() => '?').join(',');
                await pool.execute(`DELETE FROM ao_task_messages WHERE task_id IN (${placeholders})`, ids);
                await pool.execute(`DELETE FROM ao_runs WHERE task_id IN (${placeholders})`, ids);
                await pool.execute(`DELETE FROM ao_tasks WHERE id IN (${placeholders})`, ids);
            }
        } catch {
            /* best-effort cleanup */
        }
        if (process.env.NODE_ENV === 'test') {
            try { await sweepOrphanRunsAndMessages(); } catch { /* best-effort */ }
        }
        try {
            if (TEST_MODEL_ID) {
                await pool.execute('DELETE FROM ai_model_configs WHERE id = ?', [TEST_MODEL_ID]);
            }
        } catch { /* best-effort */ }
        try {
            if (ORCH_VIBE_CLAUDE_ID) {
                await pool.execute('DELETE FROM vibe_code_agents WHERE id = ?', [ORCH_VIBE_CLAUDE_ID]);
            }
            if (ORCH_VIBE_CURSOR_ID) {
                await pool.execute('DELETE FROM vibe_code_agents WHERE id = ?', [ORCH_VIBE_CURSOR_ID]);
            }
            if (ORCH_VIBE_UNSUPPORTED_ID) {
                await pool.execute('DELETE FROM vibe_code_agents WHERE id = ?', [ORCH_VIBE_UNSUPPORTED_ID]);
            }
            if (ORCH_RT_ID) {
                await pool.execute('DELETE FROM dsphere_cli_runtime WHERE id = ?', [ORCH_RT_ID]);
            }
            if (ORCH_CFG_ID) {
                await pool.execute('DELETE FROM dsphere_cli_user_configs WHERE id = ?', [ORCH_CFG_ID]);
            }
            if (ORCH_USER_ID) {
                await pool.execute('DELETE FROM users WHERE id = ?', [ORCH_USER_ID]);
            }
            if (ORCH_TENANT_ID) {
                await pool.execute('DELETE FROM tenants WHERE id = ?', [ORCH_TENANT_ID]);
            }
        } catch { /* best-effort */ }
        await pool.end();
    }
});

const skipIfNoDb = () => {
    if (!dbAvailable) {
         
        console.warn('Skipping: no DB');
        return true;
    }
    return false;
};

const skipIfNoOrchDb = () => {
    if (skipIfNoDb()) return true;
    if (!aoTasksOrchColumnOk) {
         
        console.warn('Skipping: ao_tasks orchestrator schema not migrated (cli_runtime_id)');
        return true;
    }
    return false;
};

const withOrch = (args = {}) => ({
    cliRuntimeId: ORCH_RT_ID,
    vibeCodeAgentId: ORCH_VIBE_CLAUDE_ID,
    tenantId: ORCH_TENANT_ID,
    ...args,
});

describe('dspherecli.orchestrator.service', () => {
    test('createOrchestratorTask rejects missing tenantId', async () => {
        if (skipIfNoOrchDb()) return;
        await expect(createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID,
            taskType: 'prd.refine',
            title: `${SUITE_TAG} create-no-tenant`,
            specJson: { goal: 'test', model_id: TEST_MODEL_ID },
            interactionMode: 'web',
            tenantId: null,
        }))).rejects.toMatchObject({ code: 'TENANT_REQUIRED' });
    });

    test('createOrchestratorTask propagates tenant_id when caller provides it (ARCH-22)', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = `t-${SUITE_TAG}`;
        const task = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID,
            taskType: 'prd.refine',
            title: `${SUITE_TAG} create-with-tenant`,
            specJson: { model_id: TEST_MODEL_ID },
            tenantId
        }));
        const [rows] = await pool.execute('SELECT tenant_id FROM ao_tasks WHERE id = ?', [task.id]);
        expect(rows[0].tenant_id).toBe(tenantId);
    });

    test('leaseNextOrchestratorJob picks oldest pending and creates run (preparing + current_run_id)', async () => {
        if (skipIfNoOrchDb()) return;
        const created = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID,
            taskType: 'prd.refine',
            title: `${SUITE_TAG} lease-target`,
            specJson: { model_id: TEST_MODEL_ID },
        }));
        // Drain leases until we get OUR task (other suites or earlier failed
        // runs may have left pending tasks in dev DB).
        let lease = null;
        for (let i = 0; i < 30; i += 1) {
            const next = await leaseNextOrchestratorJob({
                daemonId: 'test-daemon-1',
                agentId: 'agent-test-1',
                capabilities: { agentTypes: ['claude_code'] },
                tenantId: ORCH_TENANT_ID,
            });
            if (!next) break;
            if (next.taskId === created.id) { lease = next; break; }
        }
        expect(lease).not.toBeNull();
        expect(lease.taskId).toBe(created.id);
        expect(lease.runId).toMatch(/^[0-9a-f-]{36}$/);
        const [taskRows] = await pool.execute('SELECT * FROM ao_tasks WHERE id = ?', [created.id]);
        expect(taskRows[0].status).toBe('preparing');
        expect(taskRows[0].current_run_id).toBe(lease.runId);
        const [runRows] = await pool.execute('SELECT tenant_id FROM ao_runs WHERE id = ?', [lease.runId]);
        expect(runRows[0].tenant_id).toBe(ORCH_TENANT_ID);
    });

    test('leaseNextOrchestratorJob filters by tenant_id (caller A cannot see tenant B tasks)', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantA = `tA-${SUITE_TAG}`;
        const tenantB = `tB-${SUITE_TAG}`;
        // Insert one task only for tenant B.
        const tB = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} only-tenantB`, specJson: { model_id: TEST_MODEL_ID }, tenantId: tenantB
        }));
        // Caller from tenant A leases — must NOT pick up tB even though tB is the oldest pending of tenant B.
        // (And there must be no other pending task for tenantA created earlier in this run, so we expect null.)
        const leaseA = await leaseNextOrchestratorJob({
            daemonId: 'd', agentId: 'a', capabilities: {}, tenantId: tenantA
        });
        // leaseA could be null (no pending in tenantA) — verified by checking tB still pending.
        if (leaseA) expect(leaseA.taskId).not.toBe(tB.id);
        const [tBRows] = await pool.execute('SELECT status FROM ao_tasks WHERE id = ?', [tB.id]);
        expect(tBRows[0].status).toBe('pending');
        // Now caller from tenant B leases — must pick up tB.
        const leaseB = await leaseNextOrchestratorJob({
            daemonId: 'd', agentId: 'a', capabilities: {}, tenantId: tenantB
        });
        expect(leaseB?.taskId).toBe(tB.id);
        const [tBRows2] = await pool.execute('SELECT tenant_id FROM ao_runs WHERE id = ?', [leaseB.runId]);
        expect(tBRows2[0].tenant_id).toBe(tenantB);
    });

    test('appendOrchestratorMessage produces sequential seq with no gaps and no duplicates (FOLLOWUP-03)', async () => {
        if (skipIfNoOrchDb()) return;
        const task = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} seq-mono`, specJson: { model_id: TEST_MODEL_ID }
        }));
        const lease = await leaseNextOrchestratorJob({
            daemonId: 'd', agentId: 'a', capabilities: {}, tenantId: ORCH_TENANT_ID
        });
        // Lease may pick up an OLDER pending task created above; loop until we get this one.
        let runId = lease?.taskId === task.id ? lease.runId : null;
        while (!runId) {
            const next = await leaseNextOrchestratorJob({
                daemonId: 'd', agentId: 'a', capabilities: {}, tenantId: ORCH_TENANT_ID
            });
            if (!next) break;
            if (next.taskId === task.id) { runId = next.runId; break; }
        }
        expect(runId).not.toBeNull();

        for (let i = 0; i < 5; i += 1) {
            const r = await appendOrchestratorMessage({
                taskId: task.id, runId, msgType: 'system',
                contentJson: { i }
            });
            expect(r.seq).toBe(i + 1);
        }
        const [rows] = await pool.execute(
            'SELECT seq FROM ao_task_messages WHERE task_id = ? ORDER BY seq ASC',
            [task.id]
        );
        const seqs = rows.map(r => Number(r.seq));
        expect(seqs).toEqual([1, 2, 3, 4, 5]);
    });

    test('appendOrchestratorMessage seq is per-task scoped (each task starts seq 1)', async () => {
        if (skipIfNoOrchDb()) return;
        const tA = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} per-task-A`, specJson: { model_id: TEST_MODEL_ID }
        }));
        const tB = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} per-task-B`, specJson: { model_id: TEST_MODEL_ID }
        }));
        // Drain leases until we have a run for both tA and tB (some other tests may have left pending tasks).
        const runIds = { [tA.id]: null, [tB.id]: null };
        for (let i = 0; i < 20 && (!runIds[tA.id] || !runIds[tB.id]); i += 1) {
            const lease = await leaseNextOrchestratorJob({
                daemonId: 'd', agentId: 'a', capabilities: {}, tenantId: ORCH_TENANT_ID
            });
            if (!lease) break;
            if (lease.taskId in runIds && !runIds[lease.taskId]) runIds[lease.taskId] = lease.runId;
        }
        expect(runIds[tA.id]).not.toBeNull();
        expect(runIds[tB.id]).not.toBeNull();
        // Interleave inserts.
        await appendOrchestratorMessage({ taskId: tA.id, runId: runIds[tA.id], msgType: 'system', contentJson: {} });
        await appendOrchestratorMessage({ taskId: tB.id, runId: runIds[tB.id], msgType: 'system', contentJson: {} });
        await appendOrchestratorMessage({ taskId: tA.id, runId: runIds[tA.id], msgType: 'system', contentJson: {} });
        await appendOrchestratorMessage({ taskId: tB.id, runId: runIds[tB.id], msgType: 'system', contentJson: {} });
        const [rowsA] = await pool.execute(
            'SELECT seq FROM ao_task_messages WHERE task_id = ? ORDER BY seq ASC',
            [tA.id]
        );
        const [rowsB] = await pool.execute(
            'SELECT seq FROM ao_task_messages WHERE task_id = ? ORDER BY seq ASC',
            [tB.id]
        );
        expect(rowsA.map(r => Number(r.seq))).toEqual([1, 2]);
        expect(rowsB.map(r => Number(r.seq))).toEqual([1, 2]);
    });

    test('appendOrchestratorMessage concurrent inserts produce unique seq 1..10 (race-condition guard, FOLLOWUP-03)', async () => {
        if (skipIfNoOrchDb()) return;
        const task = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} concurrent-seq`, specJson: { model_id: TEST_MODEL_ID }
        }));
        let runId = null;
        for (let i = 0; i < 20 && !runId; i += 1) {
            const lease = await leaseNextOrchestratorJob({
                daemonId: 'd', agentId: 'a', capabilities: {}, tenantId: ORCH_TENANT_ID
            });
            if (!lease) break;
            if (lease.taskId === task.id) runId = lease.runId;
        }
        expect(runId).not.toBeNull();
        const promises = Array.from({ length: 10 }, (_unused, i) => appendOrchestratorMessage({
            taskId: task.id,
            runId,
            msgType: 'system',
            contentJson: { i },
        }));
        const results = await Promise.all(promises);
        const seqs = results.map(r => Number(r.seq)).sort((a, b) => a - b);
        // Must be unique and form 1..10 with no gaps and no duplicates.
        expect(seqs).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
        const [rows] = await pool.execute(
            'SELECT seq FROM ao_task_messages WHERE task_id = ? ORDER BY seq ASC',
            [task.id]
        );
        expect(rows.map(r => Number(r.seq))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    });

    test('updateOrchestratorTaskStatus moves task to terminal status', async () => {
        if (skipIfNoOrchDb()) return;
        const task = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} update-status`, specJson: { model_id: TEST_MODEL_ID }
        }));
        await updateOrchestratorTaskStatus({ taskId: task.id, status: 'failed' });
        const [rows] = await pool.execute('SELECT status FROM ao_tasks WHERE id = ?', [task.id]);
        expect(rows[0].status).toBe('failed');
    });

    test('completeOrchestratorRun writes status + cost on the run row', async () => {
        if (skipIfNoOrchDb()) return;
        const task = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} complete-run`, specJson: { model_id: TEST_MODEL_ID }
        }));
        let runId = null;
        for (let i = 0; i < 20 && !runId; i += 1) {
            const lease = await leaseNextOrchestratorJob({
                daemonId: 'd', agentId: 'a', capabilities: {}, tenantId: ORCH_TENANT_ID
            });
            if (!lease) break;
            if (lease.taskId === task.id) runId = lease.runId;
        }
        expect(runId).not.toBeNull();
        await completeOrchestratorRun({
            runId, status: 'succeeded',
            costTokensIn: 100, costTokensOut: 200, costUsd: 0.0123
        });
        const [rows] = await pool.execute(
            'SELECT status, cost_tokens_in, cost_tokens_out, cost_usd FROM ao_runs WHERE id = ?',
            [runId]
        );
        expect(rows[0].status).toBe('succeeded');
        expect(Number(rows[0].cost_tokens_in)).toBe(100);
        expect(Number(rows[0].cost_tokens_out)).toBe(200);
        expect(Number(rows[0].cost_usd)).toBeCloseTo(0.0123, 4);
    });

    test('apiClient.createOrchestratorTask sends X-Tenant-Slug header when config.runnerTenantSlug is set (FU-T2-01)', async () => {
        // Dynamically import the CLI module so the suite still runs even when
        // the dsphere-cli workspace is not symlinked into server's node_modules.
        let ApiClientCtor;
        let cliConfig;
        try {
            const apiClientMod = await import('../../../dsphere-cli/src/apiClient.js');
            const cfgMod = await import('../../../dsphere-cli/src/config.js');
            ApiClientCtor = apiClientMod.ApiClient;
            cliConfig = cfgMod.config;
        } catch (err) {
             
            console.warn('[FU-T2-01] dsphere-cli not importable, skipping:', err?.message || err);
            return;
        }

        const captured = [];
        const fakeResponse = {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({ id: 'fake-task-id', status: 'pending' })
        };
        const originalFetch = global.fetch;
        const originalSlug = cliConfig.runnerTenantSlug;
        global.fetch = async (url, init) => {
            captured.push({ url: String(url), init });
            return fakeResponse;
        };

        try {
            // Case A: runnerTenantSlug set → header MUST be sent.
            cliConfig.runnerTenantSlug = 'acme';
            const client = new ApiClientCtor();
            await client.createOrchestratorTask({
                userId: ORCH_USER_ID, taskType: 'prd.refine', title: 'fu-t2-01-with-slug',
                specJson: {}, interactionMode: 'web', parentTaskId: null,
                cliRuntimeId: 'fu-cli', vibeCodeAgentId: 'fu-vibe',
            });
            expect(captured).toHaveLength(1);
            const callA = captured[0];
            expect(callA.url).toMatch(/\/api\/dsphere\/orchestrator\/tasks$/);
            expect(callA.init.method).toBe('POST');
            expect(callA.init.headers['X-Tenant-Slug']).toBe('acme');
            expect(callA.init.headers['Content-Type']).toBe('application/json');

            // Case B: runnerTenantSlug empty → header MUST NOT be sent.
            cliConfig.runnerTenantSlug = '';
            await client.createOrchestratorTask({
                userId: ORCH_USER_ID, taskType: 'prd.refine', title: 'fu-t2-01-no-slug',
                specJson: {}, interactionMode: 'web', parentTaskId: null,
                cliRuntimeId: 'fu-cli', vibeCodeAgentId: 'fu-vibe',
            });
            expect(captured).toHaveLength(2);
            const callB = captured[1];
            expect(callB.init.headers['X-Tenant-Slug']).toBeUndefined();
            expect(callB.init.headers['Content-Type']).toBe('application/json');
        } finally {
            global.fetch = originalFetch;
            cliConfig.runnerTenantSlug = originalSlug;
        }
    });

    // -----------------------------------------------------------------------
    // Task 5 — wsHub broadcast wiring (integration with real DB)
    //
    // The service module imports wsHub as a singleton and calls
    // wsHub.broadcastStatusChange / broadcastAgentMessage on its write paths.
    // We monkey-patch those methods on the singleton (the same object the
    // service module also has a reference to, since ESM imports are live
    // bindings of the same module instance) and capture invocations. Each
    // test restores the originals in a finally block so other tests are
    // unaffected.
    // -----------------------------------------------------------------------

    test('updateOrchestratorTaskStatus triggers wsHub.broadcastStatusChange with the resolved tenantId (Task 5)', async () => {
        if (skipIfNoOrchDb()) return;
        // tenant_id column is VARCHAR(36); use a UUID to stay in bounds.
        const { randomUUID } = await import('crypto');
        const tenantId = randomUUID();
        const task = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID,
            taskType: 'prd.refine',
            title: `${SUITE_TAG} task5-status-broadcast`,
            specJson: { model_id: TEST_MODEL_ID },
            tenantId,
        }));

        const calls = [];
        const originalStatus = wsHub.broadcastStatusChange;
        wsHub.broadcastStatusChange = (...args) => { calls.push(args); };
        try {
            await updateOrchestratorTaskStatus({ taskId: task.id, status: 'preparing' });
        } finally {
            wsHub.broadcastStatusChange = originalStatus;
        }

        // DB state moved
        const [rows] = await pool.execute('SELECT status FROM ao_tasks WHERE id = ?', [task.id]);
        expect(rows[0].status).toBe('preparing');
        // Broadcast fired exactly once with (taskId, status, tenantId)
        expect(calls).toHaveLength(1);
        expect(calls[0][0]).toBe(task.id);
        expect(calls[0][1]).toBe('preparing');
        expect(calls[0][2]).toBe(tenantId);
    });

    test('appendOrchestratorMessage triggers wsHub.broadcastAgentMessage after commit with effective tenantId (Task 5)', async () => {
        if (skipIfNoOrchDb()) return;
        // tenant_id column is VARCHAR(36); use a UUID to stay in bounds.
        const { randomUUID } = await import('crypto');
        const tenantId = randomUUID();
        const task = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID,
            taskType: 'prd.refine',
            title: `${SUITE_TAG} task5-msg-broadcast`,
            specJson: { model_id: TEST_MODEL_ID },
            tenantId,
        }));
        // Lease so the task has a current_run_id; drain only this tenant's queue.
        let runId = null;
        for (let i = 0; i < 20 && !runId; i += 1) {
            const lease = await leaseNextOrchestratorJob({
                daemonId: 'd', agentId: 'a', capabilities: {}, tenantId,
            });
            if (!lease) break;
            if (lease.taskId === task.id) runId = lease.runId;
        }
        expect(runId).not.toBeNull();

        const calls = [];
        const originalMsg = wsHub.broadcastAgentMessage;
        wsHub.broadcastAgentMessage = (...args) => { calls.push(args); };
        let result;
        try {
            result = await appendOrchestratorMessage({
                taskId: task.id,
                runId,
                msgType: 'system',
                contentJson: { hello: 'task5' },
                // tenantId omitted — must default to the task row's tenant_id
            });
        } finally {
            wsHub.broadcastAgentMessage = originalMsg;
        }

        expect(result.seq).toBe(1);
        // Broadcast happened after commit (we observe it because we awaited
        // appendOrchestratorMessage to its return value).
        expect(calls).toHaveLength(1);
        expect(calls[0][0]).toBe(task.id);
        expect(calls[0][1]).toEqual({
            seq: 1,
            msgType: 'system',
            contentJson: { hello: 'task5' },
        });
        expect(calls[0][2]).toBe(tenantId);

        // Sanity: row landed in DB.
        const [rows] = await pool.execute(
            'SELECT seq, tenant_id FROM ao_task_messages WHERE task_id = ? ORDER BY seq ASC',
            [task.id]
        );
        expect(rows).toHaveLength(1);
        expect(Number(rows[0].seq)).toBe(1);
        expect(rows[0].tenant_id).toBe(tenantId);
    });

    test('appendOrchestratorMessage does NOT broadcast when transaction rolls back (task not found) (Task 5)', async () => {
        if (skipIfNoDb()) return;
        const calls = [];
        const originalMsg = wsHub.broadcastAgentMessage;
        wsHub.broadcastAgentMessage = (...args) => { calls.push(args); };
        let threw = null;
        try {
            await appendOrchestratorMessage({
                taskId: 'nonexistent-task-id-task5-rollback',
                runId: 'nonexistent-run-id',
                msgType: 'system',
                contentJson: {},
                tenantId: ORCH_TENANT_ID,
            });
        } catch (err) {
            threw = err;
        } finally {
            wsHub.broadcastAgentMessage = originalMsg;
        }
        expect(threw).not.toBeNull();
        expect(String(threw.message)).toMatch(/task not found/);
        // Broadcast must NOT have fired — the transaction rolled back before
        // the wsHub call could be reached.
        expect(calls).toHaveLength(0);
    });

    // -----------------------------------------------------------------------
    // Knowledge-source resolver + auto-attach on lease (REQ-07).
    //
    // REQ-07: suite seeds `llm-wiki` for ORCH_TENANT_ID in beforeAll.
    // -----------------------------------------------------------------------

    test('listKnowledgeSourcesForTenant rejects null tenantId (REQ-07)', async () => {
        if (skipIfNoDb()) return;
        await expect(listKnowledgeSourcesForTenant(null)).rejects.toMatchObject({ code: 'TENANT_REQUIRED' });
    });

    test('listKnowledgeSourcesForTenant returns tenant-scoped active sources (REQ-07)', async () => {
        if (skipIfNoDb()) return;
        if (!ORCH_TENANT_ID) return;
        const privateName = `priv-${SUITE_TAG}`;
        try {
            await pool.execute(
                `INSERT INTO ao_knowledge_sources
                    (tenant_id, name, source_type, config_json, scope, is_active)
                 VALUES (?, ?, 'git', ?, 'workspace', 1)`,
                [ORCH_TENANT_ID, privateName, JSON.stringify({ git_url: 'git@example.com:priv.git' })]
            );
            const sources = await listKnowledgeSourcesForTenant(ORCH_TENANT_ID);
            const names = sources.map((s) => s.name);
            expect(names).toEqual(expect.arrayContaining([privateName, 'llm-wiki']));
        } finally {
            await pool.execute(
                'DELETE FROM ao_knowledge_sources WHERE tenant_id = ? AND name = ?',
                [ORCH_TENANT_ID, privateName]
            );
        }
    });

    test('leaseNextOrchestratorJob attaches knowledgeSources + tenantId with git url/branch (REQ-07)', async () => {
        if (skipIfNoOrchDb()) return;
        const created = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID,
            taskType: 'prd.refine',
            title: `${SUITE_TAG} knowledge-attach`,
            specJson: { model_id: TEST_MODEL_ID },
        }));
        let lease = null;
        for (let i = 0; i < 30; i += 1) {
            const next = await leaseNextOrchestratorJob({
                daemonId: 'd-knowledge-1',
                agentId: 'a-knowledge-1',
                capabilities: {},
                tenantId: ORCH_TENANT_ID,
            });
            if (!next) break;
            if (next.taskId === created.id) { lease = next; break; }
        }
        expect(lease).not.toBeNull();
        expect(lease.tenantId).toBe(ORCH_TENANT_ID);
        expect(Array.isArray(lease.knowledgeSources)).toBe(true);

        const names = lease.knowledgeSources.map((s) => s.name);
        expect(names).toEqual(expect.arrayContaining(['llm-wiki']));

        // Git sources carry gitUrl + branch so the CLI can clone.
        const gitRows = lease.knowledgeSources.filter((s) => s.sourceType === 'git');
        expect(gitRows.length).toBeGreaterThanOrEqual(1);
        for (const r of gitRows) {
            expect(typeof r.gitUrl).toBe('string');
            expect(r.gitUrl.length).toBeGreaterThan(0);
            expect(typeof r.branch).toBe('string');
        }

        // Non-git sources (internal_db / lark / mcp) carry no gitUrl — the
        // CLI preparer must skip cloning them and use the API at agent time.
        const internalDbRows = lease.knowledgeSources.filter((s) => s.sourceType === 'internal_db');
        for (const r of internalDbRows) {
            expect(r.gitUrl).toBeUndefined();
        }
    });

    // -----------------------------------------------------------------------
    // Iteration 01-multi-agent-normalizer — agent_type plumbing.
    // -----------------------------------------------------------------------

    test('createOrchestratorTask uses vibe claude_code agent and leaseNextOrchestratorJob returns it', async () => {
        if (skipIfNoOrchDb()) return;
        const created = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID,
            taskType: 'prd.refine',
            title: `${SUITE_TAG} agent-type-default`,
            specJson: { model_id: TEST_MODEL_ID },
        }));
        const [rows] = await pool.execute('SELECT agent_type FROM ao_tasks WHERE id = ?', [created.id]);
        expect(rows[0].agent_type).toBe('claude_code');

        let lease = null;
        for (let i = 0; i < 30; i += 1) {
            const next = await leaseNextOrchestratorJob({
                daemonId: 'd-agent-type',
                agentId: 'a-agent-type',
                capabilities: {},
                tenantId: ORCH_TENANT_ID,
            });
            if (!next) break;
            if (next.taskId === created.id) { lease = next; break; }
        }
        expect(lease).not.toBeNull();
        expect(lease.agentType).toBe('claude_code');
    });

    test('createOrchestratorTask with cursor vibe and lease returns agentType cursor', async () => {
        if (skipIfNoOrchDb()) return;
        const created = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID,
            taskType: 'prd.refine',
            title: `${SUITE_TAG} agent-type-cursor`,
            specJson: {},
            vibeCodeAgentId: ORCH_VIBE_CURSOR_ID,
        }));
        const [rows] = await pool.execute('SELECT agent_type FROM ao_tasks WHERE id = ?', [created.id]);
        expect(rows[0].agent_type).toBe('cursor');

        let lease = null;
        for (let i = 0; i < 30; i += 1) {
            const next = await leaseNextOrchestratorJob({
                daemonId: 'd-agent-type-2',
                agentId: 'a-agent-type-2',
                capabilities: {},
                tenantId: ORCH_TENANT_ID,
            });
            if (!next) break;
            if (next.taskId === created.id) { lease = next; break; }
        }
        expect(lease).not.toBeNull();
        expect(lease.agentType).toBe('cursor');
    });

    test('postCreateTask controller rejects cursor + terminal combination with 400', async () => {
        if (skipIfNoOrchDb()) return;
        if (!ORCH_RT_ID || !ORCH_VIBE_CURSOR_ID) return;
        const ctrl = await import('../../modules/dsphere_cli/orchestrator/dspherecli.orchestrator.controller.js');
        const req = {
            body: {
                user_id: ORCH_USER_ID,
                task_type: 'prd.refine',
                title: 'cursor-terminal-forbidden',
                spec_json: {},
                interaction_mode: 'terminal',
                cli_runtime_id: ORCH_RT_ID,
                vibe_code_agent_id: ORCH_VIBE_CURSOR_ID,
            },
            resolvedTenant: { id: ORCH_TENANT_ID },
            auth: {},
        };
        let statusCode = 200;
        let payload = null;
        const res = {
            status(code) { statusCode = code; return this; },
            json(obj) { payload = obj; return this; },
        };
        await ctrl.postCreateTask(req, res);
        expect(statusCode).toBe(400);
        expect(String(payload?.error || '')).toMatch(/cursor.*terminal|terminal.*mode/i);
    });

    test('postCreateTask controller rejects unsupported vibe agent type with 400', async () => {
        if (skipIfNoOrchDb()) return;
        if (!ORCH_RT_ID || !ORCH_VIBE_UNSUPPORTED_ID) return;
        const ctrl = await import('../../modules/dsphere_cli/orchestrator/dspherecli.orchestrator.controller.js');
        const req = {
            body: {
                user_id: ORCH_USER_ID,
                task_type: 'prd.refine',
                title: 'unsupported-agent',
                spec_json: {},
                cli_runtime_id: ORCH_RT_ID,
                vibe_code_agent_id: ORCH_VIBE_UNSUPPORTED_ID,
            },
            resolvedTenant: { id: ORCH_TENANT_ID },
            auth: {},
        };
        let statusCode = 200;
        let payload = null;
        const res = {
            status(code) { statusCode = code; return this; },
            json(obj) { payload = obj; return this; },
        };
        await ctrl.postCreateTask(req, res);
        expect(statusCode).toBe(400);
        expect(String(payload?.error || '')).toMatch(/not supported|orchestrator/i);
    });
});
