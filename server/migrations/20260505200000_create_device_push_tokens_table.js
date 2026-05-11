/**
 * Migration: Create device_push_tokens table
 * Stores mobile device push notification tokens for Expo/FCM/APNs
 */

export const up = function(knex) {
    return knex.schema.createTable('device_push_tokens', (table) => {
        table.increments('id').primary();
        table.string('tenant_id', 36).notNullable();
        table.integer('user_id').notNullable();
        table.string('device_id', 255).notNullable();
        table.string('push_token', 512).notNullable();
        table.enum('platform', ['ios', 'android']).notNullable();
        table.string('app_version', 32).nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.unique(['tenant_id', 'user_id', 'device_id'], { indexName: 'uq_device_push_tokens_device' });
        table.index(['tenant_id', 'user_id'], 'idx_device_push_tokens_tenant_user');

        table.foreign('tenant_id', 'fk_device_push_tokens_tenant_id')
            .references('id')
            .inTable('tenants')
            .onDelete('CASCADE');

        table.foreign('user_id', 'fk_device_push_tokens_user_id')
            .references('id')
            .inTable('users')
            .onDelete('CASCADE');
    });
};

export const down = function(knex) {
    return knex.schema.dropTableIfExists('device_push_tokens');
};
