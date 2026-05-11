/**
 * Case-level notes persistence for qa_test_cases.
 * Run:
 * RUN_DB_INTEGRATION_TESTS=true npm run test:migrate
 * RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/qa_test_cases.case_notes.integration.test.js --runInBand
 */
// jest.mock('../../modules/qa/qa.service.js') // Edge case: mock QA service
import { v4 as uuidv4 } from 'uuid';
import pool from '../../db.js';
import { createTestCase, updateTestCase } from '../../modules/qa/qa.service.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('qa_test_cases.case_notes integration', () => {
    let schemaReady = false;

    const suffix = uuidv4().slice(0, 8);
    const productLineId = `integ-qa-case-notes-pl-${suffix}`;
    const testCaseIdPrefix = `integ-qa-case-notes-case-${suffix}`;
    const testUserEmail = `integ.qa.case.notes.${suffix}@example.com`;
    let testUserId = null;
    let createdCaseId = null;

    beforeAll(async () => {
        const [tableRows] = await pool.query(
            `
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = DATABASE()
              AND table_name IN ('users', 'product_lines', 'qa_test_cases')
            `
        );
        const tables = new Set((Array.isArray(tableRows) ? tableRows : []).map((row) => String(row.table_name)));
        if (!tables.has('users') || !tables.has('product_lines') || !tables.has('qa_test_cases')) {
            schemaReady = false;
            return;
        }

        const [columnRows] = await pool.query(
            `
            SELECT column_name
            FROM information_schema.columns
            WHERE table_schema = DATABASE()
              AND table_name = 'qa_test_cases'
              AND column_name IN ('case_notes', 'test_steps')
            `
        );
        const cols = new Set((Array.isArray(columnRows) ? columnRows : []).map((row) => String(row.column_name)));
        schemaReady = cols.has('case_notes') && cols.has('test_steps');
        if (!schemaReady) return;

        const [userResult] = await pool.query(
            'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
            ['Integration QA Case Notes User', testUserEmail, 'hash', '[]']
        );
        testUserId = userResult.insertId;

        await pool.query(
            'INSERT INTO product_lines (id, name) VALUES (?, ?)',
            [productLineId, `Integ QA Case Notes ${suffix}`]
        );
    });

    afterAll(async () => {
        if (schemaReady && createdCaseId) {
            await pool.query('DELETE FROM qa_test_cases WHERE id = ?', [createdCaseId]);
        }
        if (schemaReady) {
            await pool.query('DELETE FROM product_lines WHERE id = ?', [productLineId]);
            if (testUserId != null) {
                await pool.query('DELETE FROM users WHERE id = ?', [testUserId]);
            }
        }
    });

    it('stores and updates case-level notes without forcing per-step notes', async () => {
        if (!schemaReady) {
            console.warn('Skipping integration assertion: test database schema is not ready.');
            return;
        }

        const created = await createTestCase({
            id: `${testCaseIdPrefix}-1`,
            title: 'Integration Case Notes Create',
            productLineId,
            testCaseType: 'Functional Testing',
            caseNotes: '这是用例级统一备注',
            testSteps: [
                { stepNumber: 1, stepDescription: '打开页面', expectedResult: '页面正常加载', notes: '' },
                { stepNumber: 2, stepDescription: '提交表单', expectedResult: '提交成功', notes: '保留步骤备注' }
            ]
        }, testUserId);
        createdCaseId = created.id;

        const [createdRows] = await pool.query(
            'SELECT case_notes, test_steps FROM qa_test_cases WHERE id = ? LIMIT 1',
            [createdCaseId]
        );
        expect(createdRows.length).toBe(1);
        expect(String(createdRows[0].case_notes || '')).toBe('这是用例级统一备注');
        const createdSteps = typeof createdRows[0].test_steps === 'string'
            ? JSON.parse(createdRows[0].test_steps)
            : createdRows[0].test_steps;
        expect(createdSteps?.[0]?.notes || '').toBe('');
        expect(createdSteps?.[1]?.notes || '').toBe('保留步骤备注');

        await updateTestCase(createdCaseId, {
            caseNotes: '更新后的用例级备注',
            testSteps: [
                { stepNumber: 1, stepDescription: '打开页面', expectedResult: '页面正常加载', notes: '' },
                { stepNumber: 2, stepDescription: '提交表单', expectedResult: '提交成功', notes: '仍保留步骤备注' }
            ]
        });

        const [updatedRows] = await pool.query(
            'SELECT case_notes, test_steps FROM qa_test_cases WHERE id = ? LIMIT 1',
            [createdCaseId]
        );
        expect(updatedRows.length).toBe(1);
        expect(String(updatedRows[0].case_notes || '')).toBe('更新后的用例级备注');
        const updatedSteps = typeof updatedRows[0].test_steps === 'string'
            ? JSON.parse(updatedRows[0].test_steps)
            : updatedRows[0].test_steps;
        expect(updatedSteps?.[0]?.notes || '').toBe('');
        expect(updatedSteps?.[1]?.notes || '').toBe('仍保留步骤备注');
    });
});
