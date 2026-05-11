/**
 * Archive snapshot invariants:
 * 1) Archive includes full product module tree, even modules without test cases.
 * 2) Archive detail remains immutable after product menu/case changes.
 *
 * Run:
 * RUN_DB_INTEGRATION_TESTS=true npm run test:migrate
 * RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/qa_test_case_archives.snapshot_modules.integration.test.js --runInBand
 */
// jest.mock('../../modules/qa/qa.service.js') // Edge case: mock QA service
import { v4 as uuidv4 } from 'uuid';
import pool from '../../db.js';
import { createTestCaseArchive, getTestCaseArchiveDetail } from '../../modules/qa/qa.service.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('qa_test_case_archives module snapshot integration', () => {
    const suffix = uuidv4().slice(0, 8);
    const userEmail = `integ.qa.archive.snapshot.${suffix}@example.com`;
    const plWithCaseId = `integ-qa-arc-pl-case-${suffix}`;
    const plNoCaseId = `integ-qa-arc-pl-empty-${suffix}`;
    const rvWithCaseId = `integ-qa-arc-rv-case-${suffix}`;
    const rvNoCaseId = `integ-qa-arc-rv-empty-${suffix}`;
    const caseId = `integ-qa-arc-case-${suffix}`;
    const archiveWithCaseIdRef = { value: null };
    const archiveNoCaseIdRef = { value: null };
    let schemaReady = false;
    let userId = null;

    beforeAll(async () => {
        const [tableRows] = await pool.query(
            `
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = DATABASE()
              AND table_name IN (
                'users', 'product_lines', 'license_resource_versions',
                'qa_test_cases', 'qa_test_case_archives', 'qa_test_case_archive_items', 'qa_test_case_archive_modules'
              )
            `
        );
        const tables = new Set((Array.isArray(tableRows) ? tableRows : []).map((row) => String(row.table_name)));
        if (
            !tables.has('users')
            || !tables.has('product_lines')
            || !tables.has('license_resource_versions')
            || !tables.has('qa_test_cases')
            || !tables.has('qa_test_case_archives')
            || !tables.has('qa_test_case_archive_items')
            || !tables.has('qa_test_case_archive_modules')
        ) {
            schemaReady = false;
            return;
        }

        const [columnRows] = await pool.query(
            `
            SELECT column_name
            FROM information_schema.columns
            WHERE table_schema = DATABASE()
              AND table_name = 'qa_test_case_archive_items'
              AND column_name IN ('qa_module_path', 'case_notes')
            `
        );
        const columns = new Set((Array.isArray(columnRows) ? columnRows : []).map((row) => String(row.column_name)));
        schemaReady = columns.has('qa_module_path') && columns.has('case_notes');
        if (!schemaReady) return;

        const [userResult] = await pool.query(
            'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
            ['Integration QA Archive Snapshot User', userEmail, 'hash', '[]']
        );
        userId = userResult.insertId;

        await pool.query('INSERT INTO product_lines (id, name) VALUES (?, ?), (?, ?)', [
            plWithCaseId, `Integ Archive With Cases ${suffix}`,
            plNoCaseId, `Integ Archive Empty ${suffix}`
        ]);

        const menuWithCase = {
            WORKSPACE: {
                uid: 'workspace_root',
                name: '工作台',
                children: [
                    { uid: 'workspace_app', name: '应用管理', children: [] },
                    { uid: 'workspace_device', name: '设备管理', children: [] }
                ]
            }
        };
        const menuNoCase = {
            WORKSPACE: {
                uid: 'workspace_root_empty',
                name: '工作台',
                children: [
                    { uid: 'workspace_empty_module', name: '空模块', children: [] }
                ]
            }
        };

        await pool.query(
            `
            INSERT INTO license_resource_versions (id, product_line_id, version, menu_json, is_active)
            VALUES (?, ?, ?, ?, 1), (?, ?, ?, ?, 1)
            `,
            [
                rvWithCaseId, plWithCaseId, '1.0.0', JSON.stringify(menuWithCase),
                rvNoCaseId, plNoCaseId, '1.0.0', JSON.stringify(menuNoCase)
            ]
        );

        const caseRef = {
            v: 1,
            resourceVersionId: rvWithCaseId,
            domain: 'menu',
            segments: [
                { uid: 'workspace_root', name: '工作台' },
                { uid: 'workspace_app', name: '应用管理' }
            ]
        };

        await pool.query(
            `
            INSERT INTO qa_test_cases (
                id, case_no, title, test_case_type, product_line_id, qa_module_id, qa_resource_menu_ref, preconditions, case_notes, test_steps, created_by
            ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)
            `,
            [
                caseId,
                Number(`8${Date.now().toString().slice(-7)}`),
                'Archive Snapshot Case',
                'Functional Testing',
                plWithCaseId,
                JSON.stringify(caseRef),
                '前置条件A',
                '用例备注A',
                JSON.stringify([{ stepNumber: 1, stepDescription: '执行步骤A', expectedResult: '期望A', notes: '' }]),
                userId
            ]
        );
    });

    afterAll(async () => {
        if (schemaReady) {
            await pool.query('DELETE FROM qa_test_case_archive_modules WHERE archive_id IN (?, ?)', [archiveWithCaseIdRef.value, archiveNoCaseIdRef.value]);
            await pool.query('DELETE FROM qa_test_case_archive_items WHERE archive_id IN (?, ?)', [archiveWithCaseIdRef.value, archiveNoCaseIdRef.value]);
            await pool.query('DELETE FROM qa_test_case_archives WHERE id IN (?, ?)', [archiveWithCaseIdRef.value, archiveNoCaseIdRef.value]);
            await pool.query('DELETE FROM qa_test_cases WHERE id = ?', [caseId]);
            await pool.query('DELETE FROM license_resource_versions WHERE id IN (?, ?)', [rvWithCaseId, rvNoCaseId]);
            await pool.query('DELETE FROM product_lines WHERE id IN (?, ?)', [plWithCaseId, plNoCaseId]);
            if (userId != null) {
                await pool.query('DELETE FROM users WHERE id = ?', [userId]);
            }
        }
    });

    it('captures full module tree and remains immutable after later changes', async () => {
        if (!schemaReady) {
            console.warn('Skipping integration assertion: test database schema is not ready.');
            return;
        }

        const archiveWithCase = await createTestCaseArchive({ productLineId: plWithCaseId, remark: 'archive-with-case' }, userId);
        archiveWithCaseIdRef.value = archiveWithCase.id;
        const detail1 = await getTestCaseArchiveDetail(archiveWithCase.id);
        expect(Array.isArray(detail1.modules)).toBe(true);
        expect(detail1.modules.some((m) => m.modulePath === '工作台 / 应用管理')).toBe(true);
        expect(detail1.modules.some((m) => m.modulePath === '工作台 / 设备管理')).toBe(true);
        expect(Array.isArray(detail1.items)).toBe(true);
        expect(detail1.items.length).toBe(1);
        expect(detail1.items[0].qaModulePath).toBe('工作台 / 应用管理');

        const menuChanged = {
            WORKSPACE: {
                uid: 'workspace_root',
                name: '工作台',
                children: [
                    { uid: 'workspace_app', name: '应用管理(已改名)', children: [] },
                    { uid: 'workspace_device', name: '设备中心', children: [] }
                ]
            }
        };
        await pool.query(
            'UPDATE license_resource_versions SET menu_json = ? WHERE id = ?',
            [JSON.stringify(menuChanged), rvWithCaseId]
        );
        await pool.query(
            'UPDATE qa_test_cases SET title = ?, case_notes = ? WHERE id = ?',
            ['Archive Snapshot Case Changed', '用例备注变更后', caseId]
        );

        const detail2 = await getTestCaseArchiveDetail(archiveWithCase.id);
        expect(detail2.modules.some((m) => m.modulePath === '工作台 / 设备管理')).toBe(true);
        expect(detail2.modules.some((m) => m.modulePath === '工作台 / 设备中心')).toBe(false);
        expect(detail2.items[0].title).toBe('Archive Snapshot Case');
        expect(detail2.items[0].caseNotes).toBe('用例备注A');
    });

    it('can archive a product line with zero test cases while preserving modules', async () => {
        if (!schemaReady) return;

        const archiveNoCase = await createTestCaseArchive({ productLineId: plNoCaseId, remark: 'archive-empty' }, userId);
        archiveNoCaseIdRef.value = archiveNoCase.id;
        const detail = await getTestCaseArchiveDetail(archiveNoCase.id);

        expect(detail.caseCount).toBe(0);
        expect(Array.isArray(detail.items)).toBe(true);
        expect(detail.items.length).toBe(0);
        expect(Array.isArray(detail.modules)).toBe(true);
        expect(detail.modules.some((m) => m.modulePath === '工作台 / 空模块')).toBe(true);
    });
});
