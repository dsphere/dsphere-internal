/**
 * users.marital_status, users.degree, users.id_expiry_date (requires migrated test DB).
 * Run: RUN_DB_INTEGRATION_TESTS=true npm run test:migrate && RUN_DB_INTEGRATION_TESTS=true npm test -- server/tests/integration/hrUsersProfileExtraColumns.schema.test.js --runInBand
 */
// jest.mock('../../utils/db.js') // Edge case: mock database for isolated testing
import db from '../../utils/db.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('users HRM profile extra columns (marital_status, degree, id_expiry_date)', () => {
    const email = 'hr_users_profile_cols_integration@test.local';

    beforeAll(async () => {
        await db.migrate.latest();
        await db('users').where({ email }).del();
    });

    afterAll(async () => {
        await db('users').where({ email }).del();
        await db.destroy();
    });

    it('persists and reads marital_status, degree, id_expiry_date', async () => {
        await db('users').insert({
            name: 'HRM Cols Test',
            email,
            password_hash: 'x',
            role_ids: JSON.stringify([])
        });
        const inserted = await db('users').where({ email }).first();
        const id = inserted.id;

        const expiry = '2035-06-15';
        await db('users').where({ id }).update({
            marital_status: '已婚',
            degree: '硕士',
            id_expiry_date: expiry
        });

        const row = await db('users').where({ id }).first();
        expect(row.marital_status).toBe('已婚');
        expect(row.degree).toBe('硕士');
        expect(row.id_expiry_date).toBeDefined();
        const dateStr =
            typeof row.id_expiry_date === 'string'
                ? row.id_expiry_date.slice(0, 10)
                : row.id_expiry_date.toISOString().slice(0, 10);
        expect(dateStr).toBe(expiry);
    }, 60000);
});
