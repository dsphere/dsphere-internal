/**
 * skill_marketplace.taskBinding integration tests
 *
 * Covers (Task 7, V3.1):
 *   - upsertBinding inserts a new (task_type, skill_id) pair
 *   - listBindingsForTaskType returns the row for that task_type
 *   - upsertBinding called twice updates (priority / binding_kind) instead
 *     of duplicating — enforced by unique (tenant_id, task_type, skill_id)
 *   - deleteBinding removes the row
 *   - V3.1 tenant scoping:
 *       * tenantId = null  (global)   → only global rows come back
 *       * tenantId = 'T-…' (specific) → only that tenant's rows come back
 *       * tenantId = undefined        → no tenant filter (admin view)
 *
 * Targets DB at $DB_HOST:$DB_PORT (defaults to localhost:3306 dsphere_internal).
 * Gracefully skips entire suite when DB is unavailable (mirrors
 * dspherecli.orchestrator.test.js pattern).
 */

import { jest } from '@jest/globals';
import { randomUUID } from 'crypto';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));
import pool from '../../db.js';
import {
    upsertBinding,
    listBindingsForTaskType,
    listAllBindings,
    deleteBinding
} from '../../modules/skill_marketplace/taskBinding.service.js';

const SUITE_TAG = `binding-test-${Date.now()}`;
const TASK_TYPE = `test.${SUITE_TAG}`;
const SKILL_ID = `skill-${SUITE_TAG}`;
const TENANT_ID = `t-${SUITE_TAG}`;

let dbAvailable = false;
let testUserId = null;

beforeAll(async () => {
    try {
        await pool.query('SELECT 1');
        dbAvailable = true;
    } catch (err) {
         
        console.warn('[skillMarketTaskBinding.test] DB unavailable, suite will be skipped:', err.message);
        return;
    }
    // Clean any stale rows for this test's task_type (in case a prior run aborted mid-way).
    await pool.execute('DELETE FROM skill_task_bindings WHERE task_type = ?', [TASK_TYPE]);

    // Need a real user.id because skill_marketplace_skills.created_by has an FK to users.id.
    // Prefer an existing user; otherwise create an ephemeral one tied to this suite.
    const [existingUsers] = await pool.execute('SELECT id FROM users ORDER BY id ASC LIMIT 1');
    if (existingUsers?.[0]?.id != null) {
        testUserId = existingUsers[0].id;
    } else {
        const [insert] = await pool.execute(
            'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
            [`binding-test-${SUITE_TAG}`, `binding-${SUITE_TAG}@test.local`, 'x', '[]']
        );
        testUserId = insert.insertId;
    }

    // Seed a fake skill row so listAllBindings LEFT JOIN resolves skill_name.
    // Required columns per migration 20260313143000: id/name/version/runtime_skill_ids_json/
    // package_file_name/package_path/package_url/created_by.
    await pool.execute(
        `
        INSERT INTO skill_marketplace_skills
            (id, name, description, version, runtime_skill_ids_json,
             package_file_name, package_path, package_url, storage_type, created_by)
        VALUES (?, ?, ?, '1.0.0', '[]', 'x.zip', '/tmp/x', 'http://x', 'oss', ?)
        ON DUPLICATE KEY UPDATE name = VALUES(name)
        `,
        [SKILL_ID, `test-skill-${SUITE_TAG}`, 'test fixture', testUserId]
    );
});

afterAll(async () => {
    if (dbAvailable) {
        try {
            await pool.execute('DELETE FROM skill_task_bindings WHERE task_type = ?', [TASK_TYPE]);
            await pool.execute('DELETE FROM skill_marketplace_skills WHERE id = ?', [SKILL_ID]);
        } catch { /* best-effort cleanup */ }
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

describe('skill_marketplace.taskBinding', () => {
    test('upsertBinding then listBindingsForTaskType returns the row (V3.1 tenantId=null = global)', async () => {
        if (skipIfNoDb()) return;
        await upsertBinding({
            taskType: TASK_TYPE,
            skillId: SKILL_ID,
            bindingKind: 'required',
            scope: 'skill',
            priority: 10,
            createdBy: testUserId,
            tenantId: null
        });
        const rows = await listBindingsForTaskType(TASK_TYPE, { tenantId: null });
        expect(rows).toHaveLength(1);
        expect(rows[0].skill_id).toBe(SKILL_ID);
        expect(Number(rows[0].priority)).toBe(10);
        expect(rows[0].binding_kind).toBe('required');
        expect(rows[0].tenant_id).toBeNull();
    });

    test('upsertBinding twice updates rather than duplicates (unique on tenant_id+task_type+skill_id)', async () => {
        if (skipIfNoDb()) return;
        await upsertBinding({
            taskType: TASK_TYPE,
            skillId: SKILL_ID,
            bindingKind: 'optional',
            scope: 'skill',
            priority: 99,
            createdBy: testUserId,
            tenantId: null
        });
        const rows = await listBindingsForTaskType(TASK_TYPE, { tenantId: null });
        expect(rows).toHaveLength(1);
        expect(rows[0].binding_kind).toBe('optional');
        expect(Number(rows[0].priority)).toBe(99);
    });

    test('V3.1 tenant scoping — global and tenant-specific rows are isolated', async () => {
        if (skipIfNoDb()) return;
        // Insert a tenant-specific binding for the same task_type+skill_id pair
        await upsertBinding({
            taskType: TASK_TYPE,
            skillId: SKILL_ID,
            bindingKind: 'required',
            scope: 'skill',
            priority: 50,
            createdBy: testUserId,
            tenantId: TENANT_ID
        });

        // Filtering by tenantId=null → only the global row
        const globalRows = await listBindingsForTaskType(TASK_TYPE, { tenantId: null });
        expect(globalRows).toHaveLength(1);
        expect(globalRows[0].tenant_id).toBeNull();
        expect(Number(globalRows[0].priority)).toBe(99); // set by prior test

        // Filtering by tenantId=TENANT_ID → only tenant row
        const tenantRows = await listBindingsForTaskType(TASK_TYPE, { tenantId: TENANT_ID });
        expect(tenantRows).toHaveLength(1);
        expect(tenantRows[0].tenant_id).toBe(TENANT_ID);
        expect(Number(tenantRows[0].priority)).toBe(50);

        // No tenant filter (admin view) → both rows
        const allRows = await listBindingsForTaskType(TASK_TYPE, { tenantId: undefined });
        expect(allRows.length).toBeGreaterThanOrEqual(2);
        const tenantIds = allRows.map((r) => r.tenant_id);
        expect(tenantIds).toContain(null);
        expect(tenantIds).toContain(TENANT_ID);
    });

    test('listAllBindings joins skill name and respects tenant filter', async () => {
        if (skipIfNoDb()) return;
        const scoped = await listAllBindings({ tenantId: TENANT_ID });
        const ours = scoped.filter((r) => r.task_type === TASK_TYPE);
        expect(ours).toHaveLength(1);
        expect(ours[0].skill_name).toBe(`test-skill-${SUITE_TAG}`);
    });

    test('deleteBinding removes only the specified tenant scope', async () => {
        if (skipIfNoDb()) return;
        // Delete tenant-specific binding only
        await deleteBinding({ taskType: TASK_TYPE, skillId: SKILL_ID, tenantId: TENANT_ID });
        const tenantRows = await listBindingsForTaskType(TASK_TYPE, { tenantId: TENANT_ID });
        expect(tenantRows).toHaveLength(0);
        // Global row should still be there
        const globalRows = await listBindingsForTaskType(TASK_TYPE, { tenantId: null });
        expect(globalRows).toHaveLength(1);
        // Now delete the global row too
        await deleteBinding({ taskType: TASK_TYPE, skillId: SKILL_ID, tenantId: null });
        const finalRows = await listBindingsForTaskType(TASK_TYPE, { tenantId: null });
        expect(finalRows).toHaveLength(0);
    });
});

// Suppress unused-import warning in lint for tooling that doesn't parse jest globals.
void randomUUID;
