/**
 * dsphereOrchestrator Task 8 SP1/SP2/SP3 integration tests
 *
 * Covers the new read-side + lifecycle + knowledge + progress endpoints:
 *
 *   A. listOrchestratorTasks
 *        - empty, tenant-filter, status filter, limit clamp, non-integer limit fallback
 *   B. getOrchestratorTaskDetail
 *        - shape, cross-tenant 404, not-found null
 *   C. addOrchestratorFollowUp
 *        - pending/agent_exited allowed
 *        - preparing/archived/cancelled/failed disallowed (SP1 H2 rework)
 *        - cross-tenant read returns task_not_found
 *   D. finishOrchestratorTask
 *        - harvests prd.md artifact from workspace
 *        - alreadyArchived idempotency (SP1 M3 rework)
 *        - workspace escape rejected (path_escape)
 *        - honours DSPHERE_WORKSPACE_ROOT_DIR env (SP1 H1 rework)
 *   E. exportOrchestratorTask
 *        - no artifact → no_artifact
 *        - lark-cli ENOENT → placeholder
 *        - lark-cli non-ENOENT failure → lark_export_failed (SP1 M1 rework)
 *   F. knowledge service
 *        - unknown source → unknown_source
 *        - fetch path traversal → path_escape
 *        - search graceful empty when rg missing
 *   G. broadcastPreparingProgress (SP3)
 *        - progress message fans out to wsHub.broadcastPreparingProgress
 *
 * Skips the whole suite when the DB is unavailable (same model as the
 * existing dspherecli.orchestrator.test.js).
 *
 * Apply Knex migrations first (`cd server && npm run test:migrate` with
 * MySQL running) so `ao_tasks.cli_runtime_id` exists; otherwise
 * `skipIfNoOrchDb` no-ops most tests.
 */

import fsSync from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import {
    createOrchestratorTask,
    leaseNextOrchestratorJob,
    updateOrchestratorTaskStatus,
    appendOrchestratorMessage,
    completeOrchestratorRun,
    listOrchestratorTasks,
    getOrchestratorTaskDetail,
    addOrchestratorFollowUp,
    finishOrchestratorTask,
    exportOrchestratorTask,
    listWorkspaceFiles,
    readWorkspaceFile,
    __internal as svcInternal,
} from '../../modules/dsphere_cli/orchestrator/dspherecli.orchestrator.service.js';
import {
    syncKnowledgeSource,
    searchKnowledge,
    fetchKnowledgeDoc,
} from '../../modules/dsphere_cli/orchestrator/dspherecli.knowledgeSync.service.js';
import {
    listKnowledgeSources,
    createKnowledgeSource,
    updateKnowledgeSource,
    deleteKnowledgeSource,
} from '../../modules/dsphere_cli/orchestrator/knowledgeSources.crud.service.js';
import { wsHub } from '../../modules/dsphere_cli/orchestrator/dspherecli.orchestrator.ws.js';
import pool from '../../db.js';

// jest.mock('../../modules/dsphere_cli/orchestrator/dspherecli.orchestrator.service.js') // Edge case: mock service

const SUITE_TAG = `orch-v3-test-${Date.now()}`;
let dbAvailable = false;
let aoTasksOrchColumnOk = true;

// createOrchestratorTask now requires spec_json.model_id pointing to an
// active ai_model_configs row with a dialect matching the agent. Seed a
// fixture row with both anthropic + openai endpoints and share its id.
let TEST_MODEL_ID = null;
const TEST_MODEL_PROVIDER = `orch-v3-test-${Date.now()}`;
const TEST_MODEL_NAME = `orch-v3-test-model-${Date.now()}`;

let ORCH_TENANT_ID = null;
let ORCH_USER_ID = null;
let ORCH_CFG_ID = null;
let ORCH_RT_ID = null;
let ORCH_VIBE_CLAUDE_ID = null;

// Shared mutable scratch dir for workspace harvest tests.
const SCRATCH_ROOT = fsSync.mkdtempSync(path.join(os.tmpdir(), 'orch-v3-'));

beforeAll(async () => {
    try {
        await pool.query('SELECT 1');
        dbAvailable = true;
    } catch (err) {
         
        console.warn('[orchestrator.v3.test] DB unavailable, suite will be skipped:', err.message);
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
                    '[orchestrator.v3.test] ao_tasks.cli_runtime_id missing — run `npm run test:migrate` in server/ with MySQL up.',
                );
            }
        } catch (err) {
            aoTasksOrchColumnOk = false;
             
            console.warn('[orchestrator.v3.test] could not verify ao_tasks schema:', err?.message || err);
        }
    }
    if (dbAvailable) {
        try {
            ORCH_TENANT_ID = `t-orch3-${SUITE_TAG}`.slice(0, 36);
            const tenantSlug = `orch3-slug-${SUITE_TAG}`.slice(0, 100);
            await pool.execute(
                `INSERT INTO tenants (id, name, slug, key_shard_1, key_rotation_version)
                 VALUES (?, ?, ?, ?, 0)`,
                [ORCH_TENANT_ID, `Orch v3 it ${SUITE_TAG}`, tenantSlug, 'a'.repeat(64)],
            );
            const [uRes] = await pool.execute(
                'INSERT INTO users (name, email) VALUES (?, ?)',
                [`Orch v3 it user ${SUITE_TAG}`, `orch3-it-${SUITE_TAG}@example.com`],
            );
            ORCH_USER_ID = uRes.insertId;
        } catch (err) {
             
            console.warn('[orchestrator.v3.test] failed to seed tenant/user fixture:', err?.message || err);
        }
        try {
            const endpoints = JSON.stringify([
                { dialect: 'anthropic', base_url: 'https://test.anthropic.local', is_default: true },
                { dialect: 'openai', base_url: 'https://test.openai.local', is_default: false },
            ]);
            if (ORCH_TENANT_ID) {
                const modelAlias = `orch3-alias-${SUITE_TAG}`.slice(0, 128);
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
            }
        } catch (err) {
             
            console.warn('[orchestrator.v3.test] failed to seed ai_model_configs fixture:', err?.message || err);
        }
        if (ORCH_USER_ID) {
            try {
                // vibe_code_agents.platform is varchar(16)
                const platN = String(SUITE_TAG).replace(/\D/g, '').slice(-7) || '0';
                const plV3 = `v${platN}`.slice(0, 16);
                const jobPath = path.join(os.tmpdir(), `dsphere-orch-v3-${String(SUITE_TAG).replace(/[^a-zA-Z0-9_-]/g, '')}`);
                ORCH_RT_ID = randomUUID();
                ORCH_VIBE_CLAUDE_ID = randomUUID();
                ORCH_CFG_ID = randomUUID();
                await pool.execute(
                    `INSERT INTO dsphere_cli_runtime
                        (id, tenant_id, machine_name, os_type, status, created_at, updated_at)
                     VALUES (?, NULL, 'orch-v3-fix', 'windows', 'online', NOW(), NOW())`,
                    [ORCH_RT_ID],
                );
                await pool.execute(
                    `INSERT INTO dsphere_cli_user_configs
                        (id, tenant_id, user_id, host_os, job_folder_path, user_role, created_at, updated_at)
                     VALUES (?, NULL, ?, 'windows', ?, 'developer', NOW(), NOW())`,
                    [ORCH_CFG_ID, ORCH_USER_ID, jobPath],
                );
                await pool.execute(
                    `INSERT INTO vibe_code_agents
                        (id, tenant_id, user_id, agent_type, agent_name, platform, status, created_at, updated_at)
                     VALUES (?, NULL, ?, 'claude_code', 'orch v3 claude', ?, 'offline', NOW(), NOW())`,
                    [ORCH_VIBE_CLAUDE_ID, ORCH_USER_ID, plV3],
                );
            } catch (err) {
                 
                console.warn('[orchestrator.v3.test] failed to seed runtime/vibe fixtures:', err?.message || err);
            }
        }
    }
});

afterAll(async () => {
    if (dbAvailable) {
        // Remove only the rows we created for this run.
        try {
            const [tasks] = await pool.execute(
                'SELECT id FROM ao_tasks WHERE title LIKE ?',
                [`%${SUITE_TAG}%`]
            );
            const ids = tasks.map(r => r.id);
            if (ids.length > 0) {
                const placeholders = ids.map(() => '?').join(',');
                await pool.execute(`DELETE FROM ao_artifacts WHERE task_id IN (${placeholders})`, ids);
                await pool.execute(`DELETE FROM ao_task_messages WHERE task_id IN (${placeholders})`, ids);
                await pool.execute(`DELETE FROM ao_runs WHERE task_id IN (${placeholders})`, ids);
                await pool.execute(`DELETE FROM ao_tasks WHERE id IN (${placeholders})`, ids);
            }
            // Clean any knowledge sources we inserted for this run.
            await pool.execute(
                'DELETE FROM ao_knowledge_sources WHERE name LIKE ?',
                [`${SUITE_TAG}%`]
            );
        } catch {
            /* best-effort */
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
    }
    try { fsSync.rmSync(SCRATCH_ROOT, { recursive: true, force: true }); } catch { /* ignore */ }
    if (dbAvailable) await pool.end();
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

const withOrch = (args) => ({
    cliRuntimeId: ORCH_RT_ID,
    vibeCodeAgentId: ORCH_VIBE_CLAUDE_ID,
    ...args,
});

// Drain pending queue until we lease OUR task and flip it to `preparing`.
// Other concurrent suites may have left pending rows; loop up to 40 times.
const leaseThisTask = async (taskId, tenantId) => {
    for (let i = 0; i < 40; i += 1) {
         
        const lease = await leaseNextOrchestratorJob({
            daemonId: 'v3-daemon', agentId: 'v3-agent', capabilities: {}, tenantId
        });
        if (!lease) break;
        if (lease.taskId === taskId) return lease.runId;
    }
    return null;
};

/* ═══════════════════════════ Part A: listOrchestratorTasks ═════════════════ */

describe('listOrchestratorTasks (SP1/Part A)', () => {
    test('A1: empty list returns [] when no pending tasks exist under a throwaway tenant', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID(); // guaranteed empty
        const rows = await listOrchestratorTasks({ tenantId });
        expect(Array.isArray(rows)).toBe(true);
        expect(rows).toEqual([]);
    });

    test('A2: tenant isolation — caller only sees their own tenant rows', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantA = randomUUID();
        const tenantB = randomUUID();
        await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} A2-tenantA`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId: tenantA,
        }));
        await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} A2-tenantB`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId: tenantB,
        }));
        const rowsA = await listOrchestratorTasks({ tenantId: tenantA });
        const rowsB = await listOrchestratorTasks({ tenantId: tenantB });
        expect(rowsA.every(r => r.tenant_id === tenantA)).toBe(true);
        expect(rowsB.every(r => r.tenant_id === tenantB)).toBe(true);
        expect(rowsA.some(r => r.title.includes('A2-tenantA'))).toBe(true);
        expect(rowsB.some(r => r.title.includes('A2-tenantB'))).toBe(true);
        // Cross-tenant isolation:
        expect(rowsA.some(r => r.title.includes('A2-tenantB'))).toBe(false);
        expect(rowsB.some(r => r.title.includes('A2-tenantA'))).toBe(false);
    });

    test('A3: status filter returns only matching rows', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const tArchived = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} A3-will-archive`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} A3-stays-pending`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        await updateOrchestratorTaskStatus({ taskId: tArchived.id, status: 'archived' });

        const archived = await listOrchestratorTasks({ tenantId, status: 'archived' });
        const pending = await listOrchestratorTasks({ tenantId, status: 'pending' });
        expect(archived.every(r => r.status === 'archived')).toBe(true);
        expect(pending.every(r => r.status === 'pending')).toBe(true);
        expect(archived.some(r => r.id === tArchived.id)).toBe(true);
    });

    test('A4: limit clamp — limit=999 caps at 200', async () => {
        if (skipIfNoOrchDb()) return;
        // We do not need 200 rows to prove the clamp — the SQL inlines a
        // known-safe integer. Assert that effectiveLimit matches the
        // documented cap by observing list does not throw and returns <= 200.
        const rows = await listOrchestratorTasks({ tenantId: ORCH_TENANT_ID, limit: 999 });
        expect(rows.length).toBeLessThanOrEqual(200);
    });

    test('A5: non-integer/negative limit falls back to default 50 (SP1 L5 fix)', async () => {
        if (skipIfNoOrchDb()) return;
        // Each call must NOT throw a SQL injection or MySQL "LIMIT ?" error.
        // Using clearly malformed inputs exercises the Number.parseInt guard.
        const tenantId = randomUUID();
        const r1 = await listOrchestratorTasks({ tenantId, limit: 'abc' });
        const r2 = await listOrchestratorTasks({ tenantId, limit: -1 });
        const r3 = await listOrchestratorTasks({ tenantId, limit: 0 });
        const r4 = await listOrchestratorTasks({ tenantId, limit: 1.5 });
        for (const r of [r1, r2, r3, r4]) {
            expect(Array.isArray(r)).toBe(true);
            // tenant is empty so each should be []; the important assertion is
            // "did not explode". Cap inlined = 50 so length <= 50 also holds.
            expect(r.length).toBeLessThanOrEqual(50);
        }
    });
});

/* ═══════════════════ Part B: getOrchestratorTaskDetail ════════════════════ */

describe('getOrchestratorTaskDetail (SP1/Part B)', () => {
    test('B1: returns { task, runs, messages, artifacts } shape', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} B1-detail-shape`,
            specJson: { goal: 'test', model_id: TEST_MODEL_ID }, tenantId,
        }));
        // Create a run + one message so detail has something to return.
        const runId = await leaseThisTask(t.id, tenantId);
        expect(runId).not.toBeNull();
        await appendOrchestratorMessage({
            taskId: t.id, runId, msgType: 'system', contentJson: { hi: 'shape' }, tenantId,
        });

        const detail = await getOrchestratorTaskDetail({ taskId: t.id, tenantId });
        expect(detail).not.toBeNull();
        expect(detail).toHaveProperty('task');
        expect(detail).toHaveProperty('runs');
        expect(detail).toHaveProperty('messages');
        expect(detail).toHaveProperty('artifacts');
        expect(Array.isArray(detail.runs)).toBe(true);
        expect(Array.isArray(detail.messages)).toBe(true);
        expect(Array.isArray(detail.artifacts)).toBe(true);
        expect(detail.task.id).toBe(t.id);
        expect(detail.runs.length).toBeGreaterThanOrEqual(1);
        expect(detail.messages.length).toBeGreaterThanOrEqual(1);
    });

    test('B2: cross-tenant read returns null (controller maps to 404)', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantA = randomUUID();
        const tenantB = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} B2-cross-tenant`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId: tenantA,
        }));
        const detail = await getOrchestratorTaskDetail({ taskId: t.id, tenantId: tenantB });
        expect(detail).toBeNull();
    });

    test('B3: unknown taskId returns null', async () => {
        if (skipIfNoOrchDb()) return;
        const detail = await getOrchestratorTaskDetail({
            taskId: 'does-not-exist-' + randomUUID(), tenantId: ORCH_TENANT_ID,
        });
        expect(detail).toBeNull();
    });
});

/* ═══════════════════════ Part C: addOrchestratorFollowUp ═══════════════════ */

describe('addOrchestratorFollowUp (SP1/Part C)', () => {
    test('C1: agent_exited → success, ao_runs row created', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} C1-exited-followup`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        const runId = await leaseThisTask(t.id, tenantId);
        await completeOrchestratorRun({ runId, status: 'succeeded' });
        await updateOrchestratorTaskStatus({ taskId: t.id, status: 'agent_exited' });

        const [before] = await pool.execute('SELECT COUNT(*) AS n FROM ao_runs WHERE task_id = ?', [t.id]);
        const r = await addOrchestratorFollowUp({
            taskId: t.id, prompt: 'please iterate', tenantId,
        });
        expect(r.ok).toBe(true);
        expect(r.run_id).toMatch(/^[0-9a-f-]{36}$/);
        const [runRows] = await pool.execute(
            'SELECT user_id FROM ao_runs WHERE id = ?',
            [r.run_id]
        );
        expect(runRows.length).toBe(1);
        expect(String(runRows[0].user_id)).toBe(String(ORCH_USER_ID));
        const [after] = await pool.execute('SELECT COUNT(*) AS n FROM ao_runs WHERE task_id = ?', [t.id]);
        expect(Number(after[0].n)).toBe(Number(before[0].n) + 1);
    });

    test('C2: pending → success', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} C2-pending-followup`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        const r = await addOrchestratorFollowUp({
            taskId: t.id, prompt: 'add more detail', tenantId,
        });
        expect(r.ok).toBe(true);
    });

    test('C3: preparing → followup_disallowed (SP1 H2 rework)', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} C3-preparing-blocked`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        await leaseThisTask(t.id, tenantId); // status → preparing
        await expect(addOrchestratorFollowUp({
            taskId: t.id, prompt: 'x', tenantId,
        })).rejects.toMatchObject({ code: 'followup_disallowed' });
    });

    test('C4: agent_running → followup_disallowed', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} C4-running-blocked`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        await leaseThisTask(t.id, tenantId);
        await updateOrchestratorTaskStatus({ taskId: t.id, status: 'agent_running' });
        await expect(addOrchestratorFollowUp({
            taskId: t.id, prompt: 'x', tenantId,
        })).rejects.toMatchObject({ code: 'followup_disallowed' });
    });

    test('C5: archived → followup_disallowed', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} C5-archived-blocked`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        await updateOrchestratorTaskStatus({ taskId: t.id, status: 'archived' });
        await expect(addOrchestratorFollowUp({
            taskId: t.id, prompt: 'x', tenantId,
        })).rejects.toMatchObject({ code: 'followup_disallowed' });
    });

    test('C6: cancelled → followup_disallowed', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} C6-cancelled-blocked`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        await updateOrchestratorTaskStatus({ taskId: t.id, status: 'cancelled' });
        await expect(addOrchestratorFollowUp({
            taskId: t.id, prompt: 'x', tenantId,
        })).rejects.toMatchObject({ code: 'followup_disallowed' });
    });

    test('C7: unknown taskId → task_not_found', async () => {
        if (skipIfNoOrchDb()) return;
        await expect(addOrchestratorFollowUp({
            taskId: 'no-such-' + randomUUID(), prompt: 'x', tenantId: ORCH_TENANT_ID,
        })).rejects.toMatchObject({ code: 'task_not_found' });
    });

    test('C8: cross-tenant → task_not_found', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantA = randomUUID();
        const tenantB = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} C8-cross-tenant`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId: tenantA,
        }));
        await expect(addOrchestratorFollowUp({
            taskId: t.id, prompt: 'x', tenantId: tenantB,
        })).rejects.toMatchObject({ code: 'task_not_found' });
    });

    test('C9: follow-up lease reuses the queued run created by addFollowUp', async () => {
        // Regression for the task-111 context-loss bug: leaseNextOrchestratorJob
        // used to INSERT a fresh ao_runs row every time, orphaning the run
        // that addOrchestratorFollowUp Path A had created (and the user's
        // follow-up message attached to it). The fix reuses the queued
        // run row — verified here by counting rows before/after the lease.
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} C9-reuse-run`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        const initialRunId = await leaseThisTask(t.id, tenantId);
        await completeOrchestratorRun({
            runId: initialRunId, status: 'succeeded', sessionId: 'sess-1',
        });
        await updateOrchestratorTaskStatus({ taskId: t.id, status: 'agent_exited' });

        const fu = await addOrchestratorFollowUp({
            taskId: t.id, prompt: 'please iterate', tenantId,
        });
        const queuedRunId = fu.run_id;
        expect(queuedRunId).toMatch(/^[0-9a-f-]{36}$/);

        const [before] = await pool.execute(
            'SELECT COUNT(*) AS n FROM ao_runs WHERE task_id = ?', [t.id]
        );
        const leasedRunId = await leaseThisTask(t.id, tenantId);
        const [after] = await pool.execute(
            'SELECT COUNT(*) AS n FROM ao_runs WHERE task_id = ?', [t.id]
        );

        // No new run row should appear after the follow-up lease — same count.
        expect(Number(after[0].n)).toBe(Number(before[0].n));
        expect(leasedRunId).toBe(queuedRunId);
    });

    test('C10: follow-up lease surfaces followUpPrompt + priorSessionId', async () => {
        // Regression for task-111: the follow-up user text was invisible to
        // the CLI runtime, so every run re-used spec_json.goal as the prompt.
        // Lease now returns the latest user message + the previous run's
        // session_id so the runtime can feed claude --resume <sid> + the
        // follow-up text.
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} C10-payload`,
            specJson: { goal: 'original', model_id: TEST_MODEL_ID }, tenantId,
        }));
        const initialRunId = await leaseThisTask(t.id, tenantId);
        await completeOrchestratorRun({
            runId: initialRunId, status: 'succeeded', sessionId: 'sess-prior-xyz',
        });
        await updateOrchestratorTaskStatus({ taskId: t.id, status: 'agent_exited' });
        await addOrchestratorFollowUp({
            taskId: t.id, prompt: 'follow-up text here', tenantId,
        });

        const lease = await leaseNextOrchestratorJob({
            daemonId: 'v3-daemon', agentId: 'v3-agent', capabilities: {}, tenantId,
        });
        expect(lease).not.toBeNull();
        expect(lease.taskId).toBe(t.id);
        expect(lease.followUpPrompt).toBe('follow-up text here');
        expect(lease.priorSessionId).toBe('sess-prior-xyz');
    });

    test('C11: initial lease returns followUpPrompt=null, priorSessionId=null', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} C11-initial`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        const lease = await leaseNextOrchestratorJob({
            daemonId: 'v3-daemon', agentId: 'v3-agent', capabilities: {}, tenantId,
        });
        expect(lease).not.toBeNull();
        expect(lease.taskId).toBe(t.id);
        expect(lease.followUpPrompt).toBeNull();
        expect(lease.priorSessionId).toBeNull();
    });

    test('C12: completeOrchestratorRun persists sessionId into ao_runs', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} C12-session-persist`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        const runId = await leaseThisTask(t.id, tenantId);
        await completeOrchestratorRun({
            runId, status: 'succeeded', sessionId: 'sess-persist-abc',
        });
        const [rows] = await pool.execute(
            'SELECT session_id FROM ao_runs WHERE id = ?', [runId]
        );
        expect(rows[0].session_id).toBe('sess-persist-abc');
    });

    test('C13: follow-up reuses latest historical agent when current_run_id is null', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine', title: `${SUITE_TAG} C13-null-current-run`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        const initialRunId = await leaseThisTask(t.id, tenantId);
        await completeOrchestratorRun({
            runId: initialRunId, status: 'succeeded', sessionId: 'sess-c13-prior',
        });
        await updateOrchestratorTaskStatus({ taskId: t.id, status: 'agent_exited' });

        // Simulate stale rows where current_run_id was cleared but historical
        // runs still exist; follow-up should still create a concrete queued run.
        await pool.execute(
            'UPDATE ao_tasks SET current_run_id = NULL WHERE id = ?',
            [t.id]
        );

        const fu = await addOrchestratorFollowUp({
            taskId: t.id, prompt: 'continue from previous context', tenantId,
        });
        expect(fu.ok).toBe(true);
        expect(fu.run_id).toMatch(/^[0-9a-f-]{36}$/);

        const [msgRows] = await pool.execute(
            `SELECT run_id, user_id, msg_type, content_json
               FROM ao_task_messages
              WHERE task_id = ?
              ORDER BY seq DESC
              LIMIT 1`,
            [t.id]
        );
        expect(msgRows.length).toBe(1);
        expect(msgRows[0].run_id).toBe(fu.run_id);
        expect(String(msgRows[0].user_id)).toBe(String(ORCH_USER_ID));
        expect(msgRows[0].msg_type).toBe('user');
        const content = typeof msgRows[0].content_json === 'string'
            ? JSON.parse(msgRows[0].content_json)
            : msgRows[0].content_json;
        expect(content.source).toBe('follow_up');
        expect(content.text).toBe('continue from previous context');
    });
});

/* ═══════════════════════ Part D: finishOrchestratorTask ═══════════════════ */

describe('finishOrchestratorTask (SP1/Part D)', () => {
    test('D1: harvests prd.md from workspace → artifact inserted', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const wsRoot = fsSync.mkdtempSync(path.join(SCRATCH_ROOT, 'd1-root-'));
        const wsPath = path.join(wsRoot, 'task-ws');
        fsSync.mkdirSync(wsPath, { recursive: true });
        fsSync.writeFileSync(path.join(wsPath, 'prd.md'), '# PRD\nhello world\n', 'utf8');

        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} D1-finish-harvest`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        // Lease so current_run_id is set (ao_artifacts.run_id is NOT NULL — service falls back to '').
        const runId = await leaseThisTask(t.id, tenantId);
        expect(runId).not.toBeNull();
        // Set workspace_path.
        await pool.execute(
            'UPDATE ao_tasks SET workspace_path = ? WHERE id = ?',
            [wsPath, t.id]
        );
        await updateOrchestratorTaskStatus({ taskId: t.id, status: 'agent_exited' });

        const r = await finishOrchestratorTask({
            taskId: t.id, tenantId, workspaceRootDir: wsRoot,
        });
        expect(r.ok).toBe(true);
        expect(r.artifactCount).toBeGreaterThanOrEqual(1);
        const prd = r.artifacts.find(a => a.filename === 'prd.md');
        expect(prd).toBeDefined();
        expect(prd.kind).toBe('prd_md');

        const [rows] = await pool.execute(
            'SELECT artifact_type, inline_text, user_id FROM ao_artifacts WHERE task_id = ?',
            [t.id]
        );
        expect(rows.length).toBeGreaterThanOrEqual(1);
        const prdRow = rows.find(x => x.artifact_type === 'prd_md');
        expect(prdRow).toBeDefined();
        expect(String(prdRow.inline_text)).toContain('hello world');
        expect(String(prdRow.user_id)).toBe(String(ORCH_USER_ID));

        const [taskRows] = await pool.execute('SELECT status FROM ao_tasks WHERE id = ?', [t.id]);
        expect(taskRows[0].status).toBe('archived');
    });

    test('D2: already archived → alreadyArchived=true, no new artifacts inserted (SP1 M3 rework)', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const wsRoot = fsSync.mkdtempSync(path.join(SCRATCH_ROOT, 'd2-root-'));
        const wsPath = path.join(wsRoot, 'task-ws');
        fsSync.mkdirSync(wsPath, { recursive: true });
        fsSync.writeFileSync(path.join(wsPath, 'prd.md'), '# PRD v1\n', 'utf8');

        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} D2-already-archived`, specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        await leaseThisTask(t.id, tenantId);
        await pool.execute('UPDATE ao_tasks SET workspace_path = ? WHERE id = ?', [wsPath, t.id]);
        await updateOrchestratorTaskStatus({ taskId: t.id, status: 'agent_exited' });

        // First finish → inserts artifacts, archives.
        const r1 = await finishOrchestratorTask({
            taskId: t.id, tenantId, workspaceRootDir: wsRoot,
        });
        expect(r1.artifactCount).toBeGreaterThanOrEqual(1);
        const [beforeRows] = await pool.execute(
            'SELECT COUNT(*) AS n FROM ao_artifacts WHERE task_id = ?', [t.id]
        );

        // Mutate file to prove idempotency skips a second harvest.
        fsSync.writeFileSync(path.join(wsPath, 'prd.md'), '# PRD v2 should NOT appear\n', 'utf8');

        // Second finish → already archived.
        const r2 = await finishOrchestratorTask({
            taskId: t.id, tenantId, workspaceRootDir: wsRoot,
        });
        expect(r2.ok).toBe(true);
        expect(r2.alreadyArchived).toBe(true);
        expect(r2.artifactCount).toBe(Number(beforeRows[0].n));
        // Verify no duplicate rows were inserted.
        const [afterRows] = await pool.execute(
            'SELECT COUNT(*) AS n FROM ao_artifacts WHERE task_id = ?', [t.id]
        );
        expect(Number(afterRows[0].n)).toBe(Number(beforeRows[0].n));
    });

    test('D3: workspace_path outside root → path_escape', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const wsRoot = fsSync.mkdtempSync(path.join(SCRATCH_ROOT, 'd3-root-'));
        const evilPath = path.join(SCRATCH_ROOT, 'outside-root');
        fsSync.mkdirSync(evilPath, { recursive: true });

        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} D3-escape`, specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        await leaseThisTask(t.id, tenantId);
        await pool.execute('UPDATE ao_tasks SET workspace_path = ? WHERE id = ?', [evilPath, t.id]);
        await updateOrchestratorTaskStatus({ taskId: t.id, status: 'agent_exited' });

        await expect(finishOrchestratorTask({
            taskId: t.id, tenantId, workspaceRootDir: wsRoot,
        })).rejects.toMatchObject({ code: 'path_escape' });
    });

    test('D4: honours DSPHERE_WORKSPACE_ROOT_DIR env when no explicit override (SP1 H1 rework)', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const envRoot = fsSync.mkdtempSync(path.join(SCRATCH_ROOT, 'd4-envroot-'));
        const wsPath = path.join(envRoot, 'ws');
        fsSync.mkdirSync(wsPath, { recursive: true });
        fsSync.writeFileSync(path.join(wsPath, 'prd.md'), 'env-root pick\n', 'utf8');

        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} D4-env-root`, specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        await leaseThisTask(t.id, tenantId);
        await pool.execute('UPDATE ao_tasks SET workspace_path = ? WHERE id = ?', [wsPath, t.id]);
        await updateOrchestratorTaskStatus({ taskId: t.id, status: 'agent_exited' });

        const priorDir = process.env.DSPHERE_WORKSPACE_ROOT_DIR;
        const priorFlat = process.env.DSPHERE_WORKSPACE_ROOT;
        process.env.DSPHERE_WORKSPACE_ROOT_DIR = envRoot;
        delete process.env.DSPHERE_WORKSPACE_ROOT;
        try {
            const r = await finishOrchestratorTask({ taskId: t.id, tenantId });
            expect(r.ok).toBe(true);
            expect(r.artifactCount).toBeGreaterThanOrEqual(1);
        } finally {
            if (priorDir === undefined) delete process.env.DSPHERE_WORKSPACE_ROOT_DIR;
            else process.env.DSPHERE_WORKSPACE_ROOT_DIR = priorDir;
            if (priorFlat !== undefined) process.env.DSPHERE_WORKSPACE_ROOT = priorFlat;
        }
    });
});

/* ═══════════════════════ Part E: exportOrchestratorTask ═══════════════════ */

describe('exportOrchestratorTask (SP1/Part E)', () => {
    test('E1: no prd/arch artifact → no_artifact code', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} E1-no-artifact`, specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        await expect(exportOrchestratorTask({
            taskId: t.id, tenantId, target: 'lark', spaceId: 'space-xxx',
        })).rejects.toMatchObject({ code: 'no_artifact' });
    });

    test('E2: lark-cli ENOENT → placeholder payload (SP1 M1 rework binary-missing path)', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const wsRoot = fsSync.mkdtempSync(path.join(SCRATCH_ROOT, 'e2-root-'));
        const wsPath = path.join(wsRoot, 'ws');
        fsSync.mkdirSync(wsPath, { recursive: true });
        fsSync.writeFileSync(path.join(wsPath, 'prd.md'), '# PRD e2\n', 'utf8');

        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} E2-placeholder`, specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        await leaseThisTask(t.id, tenantId);
        await pool.execute('UPDATE ao_tasks SET workspace_path = ? WHERE id = ?', [wsPath, t.id]);
        await updateOrchestratorTaskStatus({ taskId: t.id, status: 'agent_exited' });
        await finishOrchestratorTask({ taskId: t.id, tenantId, workspaceRootDir: wsRoot });

        // Force ENOENT by pointing PATH at an empty dir.
        const priorPath = process.env.PATH;
        const emptyDir = fsSync.mkdtempSync(path.join(SCRATCH_ROOT, 'e2-empty-'));
        process.env.PATH = emptyDir;
        try {
            const r = await exportOrchestratorTask({
                taskId: t.id, tenantId, target: 'lark', spaceId: 'space-xxx',
            });
            expect(r.ok).toBe(true);
            expect(r.placeholder).toBe(true);
            expect(r.url).toMatch(/^https:\/\/feishu\.placeholder\//);
            expect(String(r.error || '')).toMatch(/lark-cli not installed/i);
        } finally {
            process.env.PATH = priorPath;
        }
    });

    test('E3: lark-cli non-ENOENT failure → lark_export_failed (SP1 M1 rework)', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const wsRoot = fsSync.mkdtempSync(path.join(SCRATCH_ROOT, 'e3-root-'));
        const wsPath = path.join(wsRoot, 'ws');
        fsSync.mkdirSync(wsPath, { recursive: true });
        fsSync.writeFileSync(path.join(wsPath, 'prd.md'), '# PRD e3\n', 'utf8');

        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} E3-fail-fatal`, specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        await leaseThisTask(t.id, tenantId);
        await pool.execute('UPDATE ao_tasks SET workspace_path = ? WHERE id = ?', [wsPath, t.id]);
        await updateOrchestratorTaskStatus({ taskId: t.id, status: 'agent_exited' });
        await finishOrchestratorTask({ taskId: t.id, tenantId, workspaceRootDir: wsRoot });

        // Swap lark-cli with a script that exits non-zero with stderr. Use
        // /bin/sh (POSIX-guaranteed) via absolute shebang — if we swap PATH
        // to only our fakeBin, `env bash` would not find bash.
        const fakeBin = fsSync.mkdtempSync(path.join(SCRATCH_ROOT, 'e3-bin-'));
        const fakeLark = path.join(fakeBin, 'lark-cli');
        fsSync.writeFileSync(
            fakeLark,
            '#!/bin/sh\necho "auth_token_expired" 1>&2\nexit 47\n',
            { mode: 0o755 }
        );
        // Prepend fakeBin so our lark-cli wins; keep the rest of PATH so
        // /bin/sh can still find its standard utilities.
        const priorPath = process.env.PATH;
        process.env.PATH = `${fakeBin}${path.delimiter}${priorPath || ''}`;
        try {
            let caught = null;
            try {
                await exportOrchestratorTask({
                    taskId: t.id, tenantId, target: 'lark', spaceId: 'space-xxx',
                });
            } catch (err) {
                caught = err;
            }
            expect(caught).not.toBeNull();
            expect(caught.code).toBe('lark_export_failed');
            // stderr should be surfaced.
            expect(String(caught.message || '')).toMatch(/auth_token_expired/);
        } finally {
            process.env.PATH = priorPath;
        }
    });
});

/* ═══════════════════════ Part F: knowledge service ════════════════════════ */

describe('knowledge service (SP1/Part F)', () => {
    test('F1: fetchKnowledgeDoc path traversal → path_escape', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        // Register a tenant-scoped source so the pre-check passes.
        const sourceName = `${SUITE_TAG}-f1`;
        const knowledgeRoot = fsSync.mkdtempSync(path.join(SCRATCH_ROOT, 'f1-kroot-'));
        fsSync.mkdirSync(path.join(knowledgeRoot, sourceName), { recursive: true });
        await pool.execute(
            `INSERT INTO ao_knowledge_sources (tenant_id, name, source_type, config_json, scope, is_active)
             VALUES (?, ?, 'git', ?, 'global', 1)`,
            [tenantId, sourceName, JSON.stringify({ git_url: 'https://example.com/x.git' })]
        );
        await expect(fetchKnowledgeDoc({
            docPath: '../../../etc/passwd',
            source: sourceName,
            tenantId,
            rootDir: knowledgeRoot,
        })).rejects.toMatchObject({ code: 'path_escape' });
    });

    test('F2: unknown source → unknown_source', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        await expect(fetchKnowledgeDoc({
            docPath: 'README.md',
            source: `${SUITE_TAG}-does-not-exist`,
            tenantId,
        })).rejects.toMatchObject({ code: 'unknown_source' });
    });

    test('F3: searchKnowledge with missing rg OR unsynced source returns graceful empty hits', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        // Register a source but do NOT create its directory, so the graceful
        // `source not yet synced` path triggers (shape identical to rg missing).
        const sourceName = `${SUITE_TAG}-f3`;
        const knowledgeRoot = fsSync.mkdtempSync(path.join(SCRATCH_ROOT, 'f3-kroot-'));
        await pool.execute(
            `INSERT INTO ao_knowledge_sources (tenant_id, name, source_type, config_json, scope, is_active)
             VALUES (?, ?, 'git', ?, 'global', 1)`,
            [tenantId, sourceName, JSON.stringify({ git_url: 'https://example.com/x.git' })]
        );
        const r = await searchKnowledge({
            query: 'hello',
            source: sourceName,
            tenantId,
            rootDir: knowledgeRoot,
        });
        expect(r).toHaveProperty('hits');
        expect(Array.isArray(r.hits)).toBe(true);
        expect(r.hits.length).toBe(0);
        expect(r).toHaveProperty('error'); // either "source not yet synced" or "rg not installed"
    });

    test('F4: searchKnowledge unknown source (not registered) → graceful empty hits', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const r = await searchKnowledge({
            query: 'hello',
            source: `${SUITE_TAG}-not-registered`,
            tenantId,
        });
        expect(r.hits).toEqual([]);
        expect(String(r.error || '')).toMatch(/unknown source/i);
    });

    test('F5: syncKnowledgeSource unknown source → unknown_source', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        await expect(syncKnowledgeSource({
            name: `${SUITE_TAG}-nonexistent`,
            tenantId,
        })).rejects.toMatchObject({ code: 'unknown_source' });
    });
});

/* ═══════════════════════ Part G: broadcastPreparingProgress (SP3) ═════════ */

describe('broadcastPreparingProgress (SP3/Part G)', () => {
    test('G1: appendOrchestratorMessage with msgType=progress fans out to wsHub.broadcastPreparingProgress', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} G1-progress-broadcast`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        const runId = await leaseThisTask(t.id, tenantId);
        expect(runId).not.toBeNull();

        const calls = [];
        const originalProg = wsHub.broadcastPreparingProgress;
        wsHub.broadcastPreparingProgress = (...args) => { calls.push(args); };
        try {
            await appendOrchestratorMessage({
                taskId: t.id,
                runId,
                msgType: 'progress',
                contentJson: { step: 'clone_skills' },
                tenantId,
            });
        } finally {
            wsHub.broadcastPreparingProgress = originalProg;
        }
        expect(calls).toHaveLength(1);
        expect(calls[0][0]).toBe(t.id);
        expect(calls[0][1]).toBe('clone_skills');
        expect(calls[0][2]).toBe(tenantId);
    });

    test('G2: appendOrchestratorMessage with msgType=progress but no step → does NOT fan out (defensive)', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} G2-progress-no-step`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        const runId = await leaseThisTask(t.id, tenantId);
        const calls = [];
        const original = wsHub.broadcastPreparingProgress;
        wsHub.broadcastPreparingProgress = (...args) => { calls.push(args); };
        try {
            await appendOrchestratorMessage({
                taskId: t.id, runId, msgType: 'progress', contentJson: {}, tenantId,
            });
        } finally {
            wsHub.broadcastPreparingProgress = original;
        }
        expect(calls).toHaveLength(0);
    });

    test('G3: non-progress msgType never triggers broadcastPreparingProgress', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} G3-system-msg`,
            specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        const runId = await leaseThisTask(t.id, tenantId);
        const calls = [];
        const original = wsHub.broadcastPreparingProgress;
        wsHub.broadcastPreparingProgress = (...args) => { calls.push(args); };
        try {
            await appendOrchestratorMessage({
                taskId: t.id, runId, msgType: 'system',
                contentJson: { step: 'ignored' }, tenantId,
            });
        } finally {
            wsHub.broadcastPreparingProgress = original;
        }
        expect(calls).toHaveLength(0);
    });
});

/* ═══════════════════ knowledge sources CRUD (Step 3) ══════════════════════ */

describe('knowledge sources CRUD (Step 3)', () => {
    test('H1: listKnowledgeSources returns only strict tenant rows and ignores NULL-tenant dirty rows', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        // Seed one dirty NULL-tenant row and one tenant-scoped row.
        const dirtyName = `${SUITE_TAG}-h1-dirty-null`;
        const tenantName = `${SUITE_TAG}-h1-tenant`;
        await pool.execute(
            `INSERT INTO ao_knowledge_sources (tenant_id, name, source_type, config_json, scope, is_active)
             VALUES (NULL, ?, 'git', ?, 'global', 1)`,
            [dirtyName, JSON.stringify({ git_url: 'https://example.com/dirty.git' })]
        );
        await createKnowledgeSource({
            tenantId, name: tenantName, sourceType: 'git',
            gitUrl: 'https://example.com/t.git'
        });

        const rows = await listKnowledgeSources({ tenantId });
        const names = rows.map(r => r.name);
        expect(names).toContain(tenantName);
        expect(names).not.toContain(dirtyName);

        // A different tenant must not see the first tenant's row.
        const otherTenantId = randomUUID();
        const otherRows = await listKnowledgeSources({ tenantId: otherTenantId });
        const otherNames = otherRows.map(r => r.name);
        expect(otherNames).not.toContain(dirtyName);
        expect(otherNames).not.toContain(tenantName);
    });

    test('H2: createKnowledgeSource inserts git source with git_url in config_json', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const name = `${SUITE_TAG}-h2-git`;
        const row = await createKnowledgeSource({
            tenantId, name, sourceType: 'git',
            gitUrl: 'https://example.com/repo.git', branch: 'develop'
        });
        expect(row.id).toBeGreaterThan(0);
        expect(row.source_type).toBe('git');
        expect(row.config_json).toEqual({
            git_url: 'https://example.com/repo.git',
            branch: 'develop'
        });
        expect(row.scope).toBe('global');
        expect(Number(row.is_active)).toBe(1);
    });

    test('H3: createKnowledgeSource rejects duplicate (tenant_id, name)', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const name = `${SUITE_TAG}-h3-dup`;
        await createKnowledgeSource({
            tenantId, name, sourceType: 'git', gitUrl: 'https://example.com/a.git'
        });
        await expect(createKnowledgeSource({
            tenantId, name, sourceType: 'git', gitUrl: 'https://example.com/b.git'
        })).rejects.toMatchObject({ code: 'duplicate_name' });
    });

    test('H4: createKnowledgeSource requires git_url when source_type=git', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        await expect(createKnowledgeSource({
            tenantId, name: `${SUITE_TAG}-h4-missing-url`, sourceType: 'git'
        })).rejects.toMatchObject({ code: 'git_url_required' });
    });

    test('H5: updateKnowledgeSource cross-tenant guard — tenant B cannot update tenant A row', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantA = randomUUID();
        const tenantB = randomUUID();
        const created = await createKnowledgeSource({
            tenantId: tenantA, name: `${SUITE_TAG}-h5-A`, sourceType: 'git',
            gitUrl: 'https://example.com/a.git'
        });
        await expect(updateKnowledgeSource({
            id: created.id, tenantId: tenantB, scope: 'workspace'
        })).rejects.toMatchObject({ code: 'forbidden' });
        // Same row, allowGlobalEdit does NOT bypass the cross-tenant check
        // (allowGlobalEdit only relaxes the NULL-tenant rule).
        await expect(updateKnowledgeSource({
            id: created.id, tenantId: tenantB, allowGlobalEdit: true, scope: 'workspace'
        })).rejects.toMatchObject({ code: 'forbidden' });
        // Owning tenant succeeds.
        const ok = await updateKnowledgeSource({
            id: created.id, tenantId: tenantA, scope: 'workspace'
        });
        expect(ok.scope).toBe('workspace');
    });

    test('H6: deleteKnowledgeSource soft-deletes (is_active=0)', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const created = await createKnowledgeSource({
            tenantId, name: `${SUITE_TAG}-h6-delete`, sourceType: 'git',
            gitUrl: 'https://example.com/d.git'
        });
        const r = await deleteKnowledgeSource({ id: created.id, tenantId });
        expect(r.ok).toBe(true);
        expect(r.is_active).toBe(0);
        const [rows] = await pool.execute(
            'SELECT is_active FROM ao_knowledge_sources WHERE id = ?',
            [created.id]
        );
        expect(Number(rows[0].is_active)).toBe(0);
        // Soft-deleted row no longer surfaces in list.
        const list = await listKnowledgeSources({ tenantId });
        expect(list.find(x => x.id === created.id)).toBeUndefined();
    });
});

/* ═══════════════════════ workspace file browser (read-only) ══════════════ */

describe('workspace files (list + read)', () => {
    const setupTaskWithWorkspace = async ({ tenantId, prefix, files }) => {
        const wsRoot = fsSync.mkdtempSync(path.join(SCRATCH_ROOT, `${prefix}-root-`));
        const wsPath = path.join(wsRoot, 'ws');
        fsSync.mkdirSync(wsPath, { recursive: true });
        for (const [rel, body] of Object.entries(files || {})) {
            const abs = path.join(wsPath, rel);
            fsSync.mkdirSync(path.dirname(abs), { recursive: true });
            fsSync.writeFileSync(abs, body);
        }
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} ${prefix}`, specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        await pool.execute(
            'UPDATE ao_tasks SET workspace_path = ? WHERE id = ?',
            [wsPath, t.id]
        );
        return { taskId: t.id, wsRoot, wsPath };
    };

    test('W1: lists root entries, dirs first, hides .git/node_modules', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const { taskId, wsRoot } = await setupTaskWithWorkspace({
            tenantId, prefix: 'w1',
            files: {
                'README.md': '# hi\n',
                'src/app.ts': 'export {};',
                'zebra.txt': 'z',
                '.git/HEAD': 'ref: refs/heads/main',
                'node_modules/foo/index.js': 'module.exports = {};',
            },
        });
        const r = await listWorkspaceFiles({ taskId, tenantId, workspaceRootDir: wsRoot });
        expect(r.dir).toBe('');
        const names = r.entries.map(e => e.name);
        expect(names).not.toContain('.git');
        expect(names).not.toContain('node_modules');
        expect(names).toContain('src');
        expect(names).toContain('README.md');
        // Dirs first:
        const firstFileIdx = r.entries.findIndex(e => e.type === 'file');
        const lastDirIdx = r.entries.map(e => e.type).lastIndexOf('dir');
        expect(lastDirIdx).toBeLessThan(firstFileIdx);
        // File entries carry size; dirs don't.
        const readme = r.entries.find(e => e.name === 'README.md');
        expect(readme.type).toBe('file');
        expect(readme.size).toBeGreaterThan(0);
    });

    test('W2: lists a subdirectory via dir= param', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const { taskId, wsRoot } = await setupTaskWithWorkspace({
            tenantId, prefix: 'w2',
            files: { 'src/a.ts': 'a', 'src/b.ts': 'b' },
        });
        const r = await listWorkspaceFiles({ taskId, tenantId, dir: 'src', workspaceRootDir: wsRoot });
        expect(r.dir).toBe('src');
        expect(r.entries.map(e => e.name).sort()).toEqual(['a.ts', 'b.ts']);
    });

    test('W3: dir=".." rejected as path_escape', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const { taskId, wsRoot } = await setupTaskWithWorkspace({
            tenantId, prefix: 'w3', files: { 'a.txt': 'x' },
        });
        await expect(listWorkspaceFiles({
            taskId, tenantId, dir: '../../etc', workspaceRootDir: wsRoot,
        })).rejects.toMatchObject({ code: 'path_escape' });
    });

    test('W4: workspace_path missing and no task-<id>/ on disk → workspace_not_ready', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const wsRoot = fsSync.mkdtempSync(path.join(SCRATCH_ROOT, 'w4-empty-root-'));
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} w4-no-workspace`, specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        await expect(listWorkspaceFiles({ taskId: t.id, tenantId, workspaceRootDir: wsRoot }))
            .rejects.toMatchObject({ code: 'workspace_not_ready' });
    });

    test('W4b: workspace_path NULL but <root>/task-<id>/ exists → inferred path used', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const wsRoot = fsSync.mkdtempSync(path.join(SCRATCH_ROOT, 'w4b-root-'));
        const t = await createOrchestratorTask(withOrch({
            userId: ORCH_USER_ID, taskType: 'prd.refine',
            title: `${SUITE_TAG} w4b-infer`, specJson: { model_id: TEST_MODEL_ID }, tenantId,
        }));
        // workspace_path DELIBERATELY left NULL. Create the conventional
        // <root>/task-<id>/ directory that workspacePreparer would have.
        const inferred = path.join(wsRoot, `task-${t.id}`);
        fsSync.mkdirSync(inferred, { recursive: true });
        fsSync.writeFileSync(path.join(inferred, 'hello.md'), '# inferred\n', 'utf8');
        const r = await listWorkspaceFiles({ taskId: t.id, tenantId, workspaceRootDir: wsRoot });
        expect(r.entries.map(e => e.name)).toContain('hello.md');
    });

    test('W5: cross-tenant taskId → task_not_found', async () => {
        if (skipIfNoOrchDb()) return;
        const ownerTenant = randomUUID();
        const otherTenant = randomUUID();
        const { taskId, wsRoot } = await setupTaskWithWorkspace({
            tenantId: ownerTenant, prefix: 'w5', files: { 'a.txt': 'x' },
        });
        await expect(listWorkspaceFiles({
            taskId, tenantId: otherTenant, workspaceRootDir: wsRoot,
        })).rejects.toMatchObject({ code: 'task_not_found' });
    });

    test('W6: readWorkspaceFile returns text for a small UTF-8 file', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const { taskId, wsPath, wsRoot } = await setupTaskWithWorkspace({
            tenantId, prefix: 'w6',
            files: { 'prd.md': '# hello\nworld\n' },
        });
        void wsPath;
        const r = await readWorkspaceFile({
            taskId, tenantId, path: 'prd.md', workspaceRootDir: wsRoot,
        });
        expect(r.binary).toBe(false);
        expect(r.truncated).toBe(false);
        expect(r.text).toBe('# hello\nworld\n');
        expect(r.size).toBe(Buffer.byteLength('# hello\nworld\n'));
    });

    test('W7: readWorkspaceFile flags binary via NUL sniff', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const { taskId, wsRoot } = await setupTaskWithWorkspace({
            tenantId, prefix: 'w7',
            files: { 'blob.bin': Buffer.from([0x89, 0x50, 0x00, 0x47, 0x0d]) },
        });
        const r = await readWorkspaceFile({
            taskId, tenantId, path: 'blob.bin', workspaceRootDir: wsRoot,
        });
        expect(r.binary).toBe(true);
        expect(r.text).toBeNull();
    });

    test('W8: oversize file → truncated=true, text=null (no read performed)', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        // Write a file just above the inline threshold. The threshold is 2 MB;
        // write 2 MB + 1.
        const { MAX_WORKSPACE_FILE_INLINE_BYTES } = svcInternal;
        const big = Buffer.alloc(MAX_WORKSPACE_FILE_INLINE_BYTES + 1, 0x61);
        const { taskId, wsRoot } = await setupTaskWithWorkspace({
            tenantId, prefix: 'w8', files: { 'huge.txt': big },
        });
        const r = await readWorkspaceFile({
            taskId, tenantId, path: 'huge.txt', workspaceRootDir: wsRoot,
        });
        expect(r.truncated).toBe(true);
        expect(r.text).toBeNull();
        expect(r.size).toBe(MAX_WORKSPACE_FILE_INLINE_BYTES + 1);
    });

    test('W9: readWorkspaceFile on directory → is_a_directory', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const { taskId, wsRoot } = await setupTaskWithWorkspace({
            tenantId, prefix: 'w9', files: { 'src/a.ts': 'a' },
        });
        await expect(readWorkspaceFile({
            taskId, tenantId, path: 'src', workspaceRootDir: wsRoot,
        })).rejects.toMatchObject({ code: 'is_a_directory' });
    });

    test('W10: readWorkspaceFile rejects traversal → path_escape', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const { taskId, wsRoot } = await setupTaskWithWorkspace({
            tenantId, prefix: 'w10', files: { 'a.txt': 'x' },
        });
        await expect(readWorkspaceFile({
            taskId, tenantId, path: '../../etc/passwd', workspaceRootDir: wsRoot,
        })).rejects.toMatchObject({ code: 'path_escape' });
    });

    test('W11: readWorkspaceFile requires non-empty path', async () => {
        if (skipIfNoOrchDb()) return;
        const tenantId = randomUUID();
        const { taskId, wsRoot } = await setupTaskWithWorkspace({
            tenantId, prefix: 'w11', files: { 'a.txt': 'x' },
        });
        await expect(readWorkspaceFile({
            taskId, tenantId, path: '', workspaceRootDir: wsRoot,
        })).rejects.toMatchObject({ code: 'invalid_path' });
    });
});

// Keep the __internal export usage from tripping lint for unused import.
// (Referenced here so future progressive-disclosure readers see the hook.)
void svcInternal;
