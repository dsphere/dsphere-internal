/**
 * Create auth_refresh_tokens table for mobile Bearer/Refresh authentication.
 * Stores hashed refresh tokens only, scoped by user and tenant.
 */
export const up = async function up(knex) {
    const exists = await knex.schema.hasTable('auth_refresh_tokens');
    if (exists) return;

    await knex.schema.createTable('auth_refresh_tokens', (table) => {
        table.increments('id').primary();
        table.integer('user_id').notNullable();
        table.string('tenant_id', 36).nullable();
        table.string('token_hash', 128).notNullable();
        table.string('user_agent', 255).nullable();
        table.string('ip_address', 45).nullable();
        table.timestamp('expires_at').notNullable();
        table.timestamp('revoked_at').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());

        table.unique(['token_hash'], { indexName: 'uq_auth_refresh_tokens_hash' });
        table.index(['user_id', 'tenant_id'], 'idx_auth_refresh_tokens_user_tenant');
        table.index(['expires_at'], 'idx_auth_refresh_tokens_expires_at');
        table.index(['revoked_at'], 'idx_auth_refresh_tokens_revoked_at');

        table
            .foreign('user_id', 'fk_auth_refresh_tokens_user_id')
            .references('id')
            .inTable('users')
            .onDelete('CASCADE');
        table
            .foreign('tenant_id', 'fk_auth_refresh_tokens_tenant_id')
            .references('id')
            .inTable('tenants')
            .onDelete('SET NULL');
    });
};

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('auth_refresh_tokens');
};
