/**
 * skill_marketplace.usageTracker integration tests (Task 7 tester, Part A)
 *
 * Covers (V3.1):
 *   1. recordSkillUsage inserts a row and persists task_type + source inside
 *      context_json (FU-T7-01 — schema drift confirmed in shipped migration).
 *   2. tenantId is written through unchanged (null default + explicit value).
 *   3. getInsights aggregates by skill — total_uses, distinct_tasks, last_used_at.
 *   4. getInsights `from` filter (created_at >= from) cuts off older records.
 *   5. getInsights tenant scoping (tenantId tri-state semantics).
 *
 * Targets DB at $DB_HOST:$DB_PORT (defaults to localhost:3306 dsphere_internal).
 * Gracefully skips entire suite when DB is unavailable.
 *
 * NOTE: all ID strings are constrained to <= 36 chars (varchar(36) columns on
 * skill_marketplace_skills.id, skill_usage_records.task_id/run_id/tenant_id).
 */

import { jest } from '@jest/globals';
import pool from '../../db.js';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));
import {
    recordSkillUsage,
    getInsights
} from '../../modules/skill_marketplace/usageTracker.service.js';

// Short, 12-char unique tag (timestamp truncated to last 10 digits).
const SHORT_TAG = String(Date.now()).slice(-10);
const SKILL_A = `skA-${SHORT_TAG}`;          // 14 chars
const SKILL_B = `skB-${SHORT_TAG}`;          // 14 chars
const SKILL_FROMFILTER = `skF-${SHORT_TAG}`; // 14 chars
const SKILL_TENANT = `skT-${SHORT_TAG}`;     // 14 chars
const TASK_1 = `tk1-${SHORT_TAG}`;           // 14 chars
const TASK_2 = `tk2-${SHORT_TAG}`;           // 14 chars
const TENANT_A = `tA-${SHORT_TAG}`;          // 13 chars
const TENANT_B = `tB-${SHORT_TAG}`;          // 13 chars

let dbAvailable = false;
let testUserId = null;

const cleanup = async () => {
    // Best-effort cleanup of usage rows + skill rows inserted by this suite.
    try {
        await pool.execute(
            'DELETE FROM skill_usage_records WHERE skill_id IN (?, ?, ?, ?)',
            [SKILL_A, SKILL_B, SKILL_FROMFILTER, SKILL_TENANT]
        );
        await pool.execute(
            'DELETE FROM skill_marketplace_skills WHERE id IN (?, ?, ?, ?)',
            [SKILL_A, SKILL_B, SKILL_FROMFILTER, SKILL_TENANT]
        );
    } catch {
        /* best-effort */
    }
};

const seedSkill = async (id, displayName) => {
    await pool.execute(
        `INSERT INTO skill_marketplace_skills
            (id, name, description, version, runtime_skill_ids_json,
             package_file_name, package_path, package_url, storage_type, created_by)
         VALUES (?, ?, 'fixture', '1.0.0', '[]', 'x.zip', '/tmp/x', 'http://x', 'oss', ?)
         ON DUPLICATE KEY UPDATE name = VALUES(name)`,
        [id, displayName, testUserId]
    );
};

beforeAll(async () => {
    try {
        await pool.query('SELECT 1');
        dbAvailable = true;
    } catch (err) {
         
        console.warn('[skillMarketUsage.test] DB unavailable, suite will be skipped:', err.message);
        return;
    }
    await cleanup();

    const [existingUsers] = await pool.execute('SELECT id FROM users ORDER BY id ASC LIMIT 1');
    if (existingUsers?.[0]?.id != null) {
        testUserId = existingUsers[0].id;
    } else {
        const [insert] = await pool.execute(
            'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
            [`usage-test-${SHORT_TAG}`, `usage-${SHORT_TAG}@test.local`, 'x', '[]']
        );
        testUserId = insert.insertId;
    }

    await seedSkill(SKILL_A, `skA-${SHORT_TAG}`);
    await seedSkill(SKILL_B, `skB-${SHORT_TAG}`);
});

afterAll(async () => {
    if (dbAvailable) {
        await cleanup();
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

describe('skill_marketplace.usageTracker', () => {
    test('recordSkillUsage inserts a row and stores task_type + source in context_json (FU-T7-01)', async () => {
        if (skipIfNoDb()) return;
        const runId = `r1-${SHORT_TAG}`;
        await recordSkillUsage({
            taskId: TASK_1,
            runId,
            skillId: SKILL_A,
            taskType: 'prd.refine',
            source: 'workspace_prep',
            tenantId: null
        });
        const [rows] = await pool.execute(
            `SELECT task_id, run_id, skill_id, tenant_id, context_json
             FROM skill_usage_records
             WHERE skill_id = ? AND task_id = ? AND run_id = ?`,
            [SKILL_A, TASK_1, runId]
        );
        expect(rows).toHaveLength(1);
        const row = rows[0];
        expect(row.skill_id).toBe(SKILL_A);
        expect(row.tenant_id).toBeNull();
        // mysql2 may return JSON as a parsed object OR a string depending on
        // driver version/settings. Normalise to an object before asserting.
        const ctx = typeof row.context_json === 'string' ? JSON.parse(row.context_json) : row.context_json;
        expect(ctx).toMatchObject({ task_type: 'prd.refine', source: 'workspace_prep' });
    });

    test('recordSkillUsage writes tenant_id when provided, NULL when omitted', async () => {
        if (skipIfNoDb()) return;
        const runTa = `rTa-${SHORT_TAG}`;
        await recordSkillUsage({
            taskId: TASK_1,
            runId: runTa,
            skillId: SKILL_A,
            taskType: 'prd.refine',
            source: 'planner',
            tenantId: TENANT_A
        });
        const [rows] = await pool.execute(
            'SELECT tenant_id FROM skill_usage_records WHERE run_id = ?',
            [runTa]
        );
        expect(rows).toHaveLength(1);
        expect(rows[0].tenant_id).toBe(TENANT_A);

        // default tenantId -> null
        const runNil = `rNi-${SHORT_TAG}`;
        await recordSkillUsage({
            taskId: TASK_1,
            runId: runNil,
            skillId: SKILL_A
            // no tenantId argument; defaults to null
        });
        const [nilRows] = await pool.execute(
            'SELECT tenant_id FROM skill_usage_records WHERE run_id = ?',
            [runNil]
        );
        expect(nilRows).toHaveLength(1);
        expect(nilRows[0].tenant_id).toBeNull();
    });

    test('getInsights aggregates total_uses + distinct_tasks per skill (admin view)', async () => {
        if (skipIfNoDb()) return;
        // 2 uses of SKILL_B on TASK_1, 1 use of SKILL_B on TASK_2 => total=3, distinct=2.
        await recordSkillUsage({
            taskId: TASK_1, runId: `rAg1-${SHORT_TAG}`,
            skillId: SKILL_B, taskType: 'arch.design', source: 'workspace_prep'
        });
        await recordSkillUsage({
            taskId: TASK_1, runId: `rAg2-${SHORT_TAG}`,
            skillId: SKILL_B, taskType: 'arch.design', source: 'workspace_prep'
        });
        await recordSkillUsage({
            taskId: TASK_2, runId: `rAg3-${SHORT_TAG}`,
            skillId: SKILL_B, taskType: 'arch.design', source: 'planner'
        });

        // admin view — no tenantId key at all
        const rows = await getInsights({});
        const mine = rows.find((r) => r.skill_id === SKILL_B);
        expect(mine).toBeTruthy();
        expect(Number(mine.total_uses)).toBeGreaterThanOrEqual(3);
        expect(Number(mine.distinct_tasks)).toBeGreaterThanOrEqual(2);
        // skill_name sourced from the LEFT JOIN
        expect(mine.skill_name).toBe(`skB-${SHORT_TAG}`);
    });

    test('getInsights `from` filter excludes rows older than from timestamp', async () => {
        if (skipIfNoDb()) return;
        await seedSkill(SKILL_FROMFILTER, `skF-${SHORT_TAG}`);

        // Row 1: created_at = NOW() - 7 days (bypass service to backdate)
        await pool.execute(
            `INSERT INTO skill_usage_records
                (tenant_id, task_id, run_id, skill_id, skill_version, context_json, created_at)
             VALUES (NULL, ?, ?, ?, NULL, ?, DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 7 DAY))`,
            [`tOld-${SHORT_TAG}`, `rOld-${SHORT_TAG}`, SKILL_FROMFILTER, JSON.stringify({ task_type: 't', source: 's' })]
        );
        // Row 2: "now"
        await recordSkillUsage({
            taskId: `tNow-${SHORT_TAG}`, runId: `rNow-${SHORT_TAG}`,
            skillId: SKILL_FROMFILTER, taskType: 't', source: 's'
        });

        // Filter with from = now-1h => only the "now" row.
        const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000)
            .toISOString().slice(0, 19).replace('T', ' ');
        const rows = await getInsights({ from: oneHourAgo });
        const mine = rows.find((r) => r.skill_id === SKILL_FROMFILTER);
        expect(mine).toBeTruthy();
        expect(Number(mine.total_uses)).toBe(1);

        // Without filter: 2 rows visible.
        const allRows = await getInsights({});
        const all = allRows.find((r) => r.skill_id === SKILL_FROMFILTER);
        expect(Number(all.total_uses)).toBe(2);
    });

    test('getInsights tenantId filter isolates tenant data', async () => {
        if (skipIfNoDb()) return;
        await seedSkill(SKILL_TENANT, `skT-${SHORT_TAG}`);

        // Tenant A: 1 row
        await recordSkillUsage({
            taskId: `tA-${SHORT_TAG}`, runId: `rA-${SHORT_TAG}`,
            skillId: SKILL_TENANT, tenantId: TENANT_A
        });
        // Tenant B: 2 rows (different tasks)
        await recordSkillUsage({
            taskId: `tB1-${SHORT_TAG}`, runId: `rB1-${SHORT_TAG}`,
            skillId: SKILL_TENANT, tenantId: TENANT_B
        });
        await recordSkillUsage({
            taskId: `tB2-${SHORT_TAG}`, runId: `rB2-${SHORT_TAG}`,
            skillId: SKILL_TENANT, tenantId: TENANT_B
        });

        const rowsA = await getInsights({ tenantId: TENANT_A });
        const aRow = rowsA.find((r) => r.skill_id === SKILL_TENANT);
        expect(aRow).toBeTruthy();
        expect(Number(aRow.total_uses)).toBe(1);

        const rowsB = await getInsights({ tenantId: TENANT_B });
        const bRow = rowsB.find((r) => r.skill_id === SKILL_TENANT);
        expect(bRow).toBeTruthy();
        expect(Number(bRow.total_uses)).toBe(2);

        // admin view (no tenantId key) — sees both
        const rowsAll = await getInsights({});
        const allRow = rowsAll.find((r) => r.skill_id === SKILL_TENANT);
        expect(Number(allRow.total_uses)).toBe(3);
    });

    test('handles empty usage records gracefully', async () => {
        if (skipIfNoDb()) return;
        const emptyTenant = `empty-${SHORT_TAG}`;
        const rows = await getInsights({ tenantId: emptyTenant });
        expect(Array.isArray(rows)).toBe(true);
    });

    test('handles invalid tenant filter gracefully', async () => {
        if (skipIfNoDb()) return;
        const rows = await getInsights({ tenantId: '' });
        expect(Array.isArray(rows)).toBe(true);
    });

    test('handles null skill_id in usage records', async () => {
        if (skipIfNoDb()) return;
        await pool.execute(
            `INSERT INTO skill_usage_records
                (tenant_id, task_id, run_id, skill_id, context_json)
             VALUES (NULL, ?, ?, NULL, '{}')`,
            [`nullSkill-${SHORT_TAG}`, `rNs-${SHORT_TAG}`]
        );
        const [rows] = await pool.execute(
            'SELECT * FROM skill_usage_records WHERE task_id = ?',
            [`nullSkill-${SHORT_TAG}`]
        );
        expect(rows).toHaveLength(1);
        expect(rows[0].skill_id).toBeNull();
    });
});
