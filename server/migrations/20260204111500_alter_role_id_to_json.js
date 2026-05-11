/**
 * Migration: Change users.role_id (int) to users.role_ids (json) to support multiple roles
 * Date: 2026-02-04 11:15:00
 */

export const up = async function (knex) {
    // 1. Drop FK on role_id if it exists
    const hasRoleId = await knex.schema.hasColumn('users', 'role_id');
    if (hasRoleId) {
        try {
            await knex.schema.alterTable('users', (table) => {
                table.dropForeign('role_id');
            });
        } catch (e) {
            // Ignore if FK doesn't exist
            console.log('FK on role_id might not exist or already dropped', e.message);
        }
    }

    // 2. Add role_ids JSON column
    const hasRoleIds = await knex.schema.hasColumn('users', 'role_ids');
    if (!hasRoleIds) {
        await knex.schema.alterTable('users', (table) => {
            table.json('role_ids').nullable().after('email');
        });

        // 3. Migrate data: Convert single role_id to array in role_ids
        if (hasRoleId) {
            const users = await knex('users').select('id', 'role_id');
            for (const user of users) {
                const roleIds = user.role_id ? [user.role_id] : [];
                await knex('users').where('id', user.id).update({
                    role_ids: JSON.stringify(roleIds)
                });
            }
        }
    }

    // 4. Drop old role_id column
    if (hasRoleId) {
        await knex.schema.alterTable('users', (table) => {
            table.dropColumn('role_id');
        });
    }
};

export const down = async function (knex) {
    // 1. Add role_id column back
    await knex.schema.alterTable('users', (table) => {
        table.integer('role_id').unsigned().nullable().after('email');
    });

    // 2. Migrate data back: Take first ID from role_ids
    const users = await knex('users').select('id', 'role_ids');
    for (const user of users) {
        let roleId = null;
        let ids = [];
        try {
            ids = typeof user.role_ids === 'string' ? JSON.parse(user.role_ids) : user.role_ids;
        } catch {
            // ignore parse errors, roleId stays null
        }

        if (Array.isArray(ids) && ids.length > 0) {
            roleId = ids[0];
        }
        await knex('users').where('id', user.id).update({ role_id: roleId });
    }

    // 3. Add FK
    await knex.schema.alterTable('users', (table) => {
        table.foreign('role_id').references('id').inTable('roles').onDelete('SET NULL');
    });

    // 4. Drop role_ids
    await knex.schema.alterTable('users', (table) => {
        table.dropColumn('role_ids');
    });
};
