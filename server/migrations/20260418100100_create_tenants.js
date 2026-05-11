/**
 * Create tenants table — the top-level SaaS tenant entity.
 * Each tenant maps to one subdomain (slug) and optionally a custom domain.
 * Two of the three AES key shards are stored here (key_shard_1).
 * The third shard lives in tenant_key_shards; the pepper is env-only.
 */
export const up = async function up(knex) {
    const exists = await knex.schema.hasTable('tenants');
    if (exists) return;

    await knex.schema.createTable('tenants', (table) => {
        table.string('id', 36).notNullable().primary().comment('UUID');
        table.string('name', 255).notNullable();
        table.string('slug', 100).notNullable().comment('Used as subdomain: slug.dsphere.com');
        table.enum('status', ['active', 'suspended', 'trial', 'cancelled']).defaultTo('trial').notNullable();
        table.string('custom_domain', 255).nullable();
        table.integer('plan_id').unsigned().nullable();
        // AES key shard 1 — hex-encoded 32 bytes (64 chars)
        // The actual tenant AES key = shard_1 XOR shard_2 XOR KEY_SHARD_PEPPER (env)
        table.string('key_shard_1', 64).notNullable().comment('Hex-encoded 32-byte AES key shard 1');
        table.tinyint('key_rotation_version').defaultTo(0).notNullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.unique(['slug'], 'uq_tenants_slug');
        table.unique(['custom_domain'], 'uq_tenants_custom_domain');
        table.index(['status'], 'idx_tenants_status');

        table
            .foreign('plan_id', 'fk_tenants_plan_id')
            .references('id')
            .inTable('tenant_plans')
            .onDelete('SET NULL');
    });
};

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('tenants');
};
