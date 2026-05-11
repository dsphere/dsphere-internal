/**
 * Backfill + runtime behavior for qa_test_cases.qa_resource_menu_ref.
 * Run:
 * RUN_DB_INTEGRATION_TESTS=true npm run test:migrate
 * RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/qa_test_cases.resource_menu_ref_backfill.test.js --runInBand
 */
// jest.mock('../../modules/qa/qa.service.js') // Edge case: mock QA service
import knex from 'knex';
import { v4 as uuidv4 } from 'uuid';
import knexConfig from '../../knexfile.js';
import pool from '../../db.js';
import { getTestCases } from '../../modules/qa/qa.service.js';
import { up as backfillQaResourceMenuRef } from '../../migrations/20260416160000_backfill_qa_test_cases_resource_menu_ref.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('qa_test_cases resource menu ref backfill', () => {
    const db = knex(knexConfig.test);
    let schemaReady = false;

    const suffix = uuidv4().slice(0, 8);
    const productLineId = `integ-qa-ref-pl-${suffix}`;
    const resourceVersionId = `integ-qa-ref-rv-${suffix}`;
    const rootModuleId = `integ-qa-ref-mod-root-${suffix}`;
    const leafModuleId = `integ-qa-ref-mod-leaf-${suffix}`;
    const testCaseId = `integ-qa-ref-case-${suffix}`;
    const caseNo = Number(`9${Date.now().toString().slice(-7)}`);
    const testUserEmail = `integ.qa.ref.${suffix}@example.com`;
    let testUserId = null;

    beforeAll(async () => {
        const [tableRows] = await pool.query(
            `
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = DATABASE()
              AND table_name IN ('users', 'product_lines', 'license_resource_versions', 'qa_modules', 'qa_test_cases')
            `
        );
        const tables = new Set((Array.isArray(tableRows) ? tableRows : []).map((row) => String(row.table_name)));
        if (
            !tables.has('users')
            || !tables.has('product_lines')
            || !tables.has('license_resource_versions')
            || !tables.has('qa_modules')
            || !tables.has('qa_test_cases')
        ) {
            schemaReady = false;
            return;
        }

        const [columnRows] = await pool.query(
            `
            SELECT column_name
            FROM information_schema.columns
            WHERE table_schema = DATABASE()
              AND table_name = 'license_resource_versions'
              AND column_name IN ('product_line_id', 'version', 'menu_json', 'is_active')
            `
        );
        const requiredColumns = new Set((Array.isArray(columnRows) ? columnRows : []).map((row) => String(row.column_name)));
        if (
            !requiredColumns.has('product_line_id')
            || !requiredColumns.has('version')
            || !requiredColumns.has('menu_json')
            || !requiredColumns.has('is_active')
        ) {
            schemaReady = false;
            return;
        }
        schemaReady = true;

        const [userResult] = await pool.query(
            'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
            ['Integration QA Ref User', testUserEmail, 'hash', '[]']
        );
        testUserId = userResult.insertId;

        await pool.query(
            'INSERT INTO product_lines (id, name) VALUES (?, ?)',
            [productLineId, `Integ QA Ref ${suffix}`]
        );

        const menuJson = {
            WORKSPACE: {
                uid: 'workspace_root',
                name: '工作台',
                children: [
                    {
                        uid: 'workspace_device_management',
                        name: '设备管理',
                        children: []
                    }
                ]
            }
        };

        await pool.query(
            `
            INSERT INTO license_resource_versions (id, product_line_id, version, menu_json, is_active)
            VALUES (?, ?, ?, ?, ?)
            `,
            [resourceVersionId, productLineId, '1.0.0', JSON.stringify(menuJson), 1]
        );

        await pool.query(
            `
            INSERT INTO qa_modules (
                id, product_line_id, parent_id, source_uid, name, sort_order, is_local, is_deleted, synced_version_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `,
            [rootModuleId, productLineId, null, 'workspace_root', '工作台', 0, 0, 0, resourceVersionId]
        );

        await pool.query(
            `
            INSERT INTO qa_modules (
                id, product_line_id, parent_id, source_uid, name, sort_order, is_local, is_deleted, synced_version_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `,
            [leafModuleId, productLineId, rootModuleId, 'workspace_device_management', '设备管理', 0, 0, 0, resourceVersionId]
        );

        await pool.query(
            `
            INSERT INTO qa_test_cases (
                id, case_no, title, test_case_type, product_line_id, qa_module_id, created_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            `,
            [testCaseId, caseNo, 'Backfill QA Resource Ref', 'Unit Testing', productLineId, leafModuleId, testUserId]
        );
    });

    afterAll(async () => {
        if (schemaReady) {
            await pool.query('DELETE FROM qa_test_cases WHERE id = ?', [testCaseId]);
            await pool.query('DELETE FROM qa_modules WHERE id IN (?, ?)', [leafModuleId, rootModuleId]);
            await pool.query('DELETE FROM license_resource_versions WHERE id = ?', [resourceVersionId]);
            await pool.query('DELETE FROM product_lines WHERE id = ?', [productLineId]);
            if (testUserId != null) {
                await pool.query('DELETE FROM users WHERE id = ?', [testUserId]);
            }
        }
        await db.destroy();
    });

    it('backfills resource ref from qa_module path and keeps list path stable', async () => {
        if (!schemaReady) {
            console.warn('Skipping integration assertion: test database schema is not ready.');
            return;
        }
        await backfillQaResourceMenuRef(db);

        const [rows] = await pool.query(
            'SELECT qa_resource_menu_ref FROM qa_test_cases WHERE id = ? LIMIT 1',
            [testCaseId]
        );
        expect(rows.length).toBe(1);
        expect(rows[0].qa_resource_menu_ref).toBeTruthy();

        const ref = typeof rows[0].qa_resource_menu_ref === 'string'
            ? JSON.parse(rows[0].qa_resource_menu_ref)
            : rows[0].qa_resource_menu_ref;
        expect(ref?.v).toBe(1);
        expect(ref?.domain).toBe('menu');
        expect(ref?.resourceVersionId).toBe(resourceVersionId);
        expect(Array.isArray(ref?.segments)).toBe(true);
        expect(ref.segments.map((s) => s.name)).toEqual(['工作台', '设备管理']);

        await pool.query('UPDATE qa_modules SET name = ? WHERE id = ?', ['设备管理(旧)', leafModuleId]);

        const list = await getTestCases({ productLineId });
        expect(Array.isArray(list)).toBe(true);
        const row = list.find((item) => item.id === testCaseId);
        expect(row).toBeTruthy();
        expect(row.qaModulePath).toBe('工作台 / 设备管理');
    });
});

