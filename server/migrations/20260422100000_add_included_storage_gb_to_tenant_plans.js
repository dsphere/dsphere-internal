/**
 * Plan-level included storage (GB) bundled with the tier — additive with
 * subscription purchased pool (seat_count × storage_per_seat_gb) for quota enforcement.
 */
export const up = async function up(knex) {
    const hasCol = await knex.schema.hasColumn('tenant_plans', 'included_storage_gb');
    if (hasCol) return;
    await knex.schema.alterTable('tenant_plans', (table) => {
        table
            .decimal('included_storage_gb', 10, 2)
            .notNullable()
            .defaultTo(0)
            .comment('GB included with plan; total quota adds purchased pool (seats × storage_per_seat_gb)');
    });
};

export const down = async function down(knex) {
    const hasCol = await knex.schema.hasColumn('tenant_plans', 'included_storage_gb');
    if (!hasCol) return;
    await knex.schema.alterTable('tenant_plans', (table) => {
        table.dropColumn('included_storage_gb');
    });
};
