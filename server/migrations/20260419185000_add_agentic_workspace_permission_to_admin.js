/**
 * Grant UI_NAV_AGENTIC_WORKSPACE permission to the Admin role.
 * Idempotent — skips if the permission is already present.
 */
export async function up(knex) {
    const row = await knex('roles').where({ name: 'Admin' }).first();
    if (!row) return;
    let perms = typeof row.permissions === 'string' ? JSON.parse(row.permissions) : (row.permissions || []);
    if (!perms.includes('UI_NAV_AGENTIC_WORKSPACE')) {
        await knex('roles')
            .where({ name: 'Admin' })
            .update({ permissions: JSON.stringify([...perms, 'UI_NAV_AGENTIC_WORKSPACE']) });
    }
}

export async function down(_knex) {
    // no-op — permission removal is safe to do manually
}
