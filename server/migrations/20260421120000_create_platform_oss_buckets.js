/**
 * Platform-managed Aliyun OSS bucket catalog (Operation Platform).
 * Credentials stored as ciphertext (global app AES key); tenants reference rows via system_settings.
 */
export const up = async function up(knex) {
    const exists = await knex.schema.hasTable('platform_oss_buckets');
    if (exists) return;
    await knex.schema.createTable('platform_oss_buckets', (table) => {
        table.increments('id').unsigned().primary();
        table.string('display_name', 255).notNullable();
        table.string('region', 64).notNullable().defaultTo('oss-cn-hangzhou');
        table.string('endpoint', 512).nullable();
        table.string('bucket', 255).notNullable();
        table.text('access_key_id_ciphertext').notNullable();
        table.text('access_key_secret_ciphertext').notNullable();
        table.boolean('is_enabled').notNullable().defaultTo(true);
        table.integer('sort_order').notNullable().defaultTo(0);
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    });
};

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('platform_oss_buckets');
};
