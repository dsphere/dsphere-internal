/**
 * Migration: Replace users.role (varchar) with users.role_id (int)
 * Date: 2026-02-04 10:45:00
 * Description: 
 * 1. Add role_id column to users.
 * 2. Migrate data from role string to role_id by joining with roles table.
 * 3. Add foreign key.
 * 4. Drop legacy role column.
 */

export const up = async function (knex) {
    // 1. Add role_id
    const hasRoleId = await knex.schema.hasColumn('users', 'role_id');
    if (!hasRoleId) {
        await knex.schema.alterTable('users', (table) => {
            table.integer('role_id').nullable().after('email');
        });

        // 2. Migrate data
    // Only run data migration if we just added the column AND the source column exists
    const hasRoleColumn = await knex.schema.hasColumn('users', 'role');
    if (hasRoleColumn) {
        await knex.raw(`
            UPDATE users u 
            JOIN roles r ON u.role = r.name 
            SET u.role_id = r.id
        `);
    }
    }

    // 3. Add FK and drop column
    const hasRole = await knex.schema.hasColumn('users', 'role');
    if (hasRole) {
        try {
            await knex.schema.alterTable('users', (table) => {
                table.foreign('role_id').references('id').inTable('roles').onDelete('SET NULL');
            });
        } catch (error) {
            console.log('Constraint creation failed (ignoring):', error.message);
        }

        await knex.schema.alterTable('users', (table) => {
            table.dropColumn('role');
        });
    }
};

export const down = async function (knex) {
    // 1. Add role column back
    await knex.schema.alterTable('users', (table) => {
        table.string('role', 50).nullable().after('email');
    });

    // 2. Migrate data back
    await knex.raw(`
        UPDATE users u 
        JOIN roles r ON u.role_id = r.id 
        SET u.role = r.name
    `);

    // 3. Drop role_id
    await knex.schema.alterTable('users', (table) => {
        table.dropForeign('role_id');
        table.dropColumn('role_id');
    });
};
