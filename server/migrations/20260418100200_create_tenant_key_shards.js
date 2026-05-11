/**
 * Create tenant_key_shards table — stores AES key shard 2 for each tenant,
 * intentionally separate from the tenants table so both shards
 * are never returned by the same query (defence-in-depth).
 * Supports key rotation via rotation_version.
 */
export const up = async function up(knex) {
    const exists = await knex.schema.hasTable('tenant_key_shards');
    if (exists) return;

    await knex.schema.createTable('tenant_key_shards', (table) => {
        table.increments('id').primary();
        table.string('tenant_id', 36).notNullable();
        table.tinyint('rotation_version').notNullable().defaultTo(0);
        // AES key shard 2 — hex-encoded 32 bytes
        table.string('key_shard_2', 64).notNullable().comment('Hex-encoded 32-byte AES key shard 2');
        table.timestamp('created_at').defaultTo(knex.fn.now());

        table.unique(['tenant_id', 'rotation_version'], 'uq_tenant_key_shards_tenant_version');
        table
            .foreign('tenant_id', 'fk_tenant_key_shards_tenant_id')
            .references('id')
            .inTable('tenants')
            .onDelete('CASCADE');
    });
};

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('tenant_key_shards');
};
