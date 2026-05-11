/**
 * Add tenant_id to ai_model_configs for per-tenant AI model configuration.
 * Replaces UNIQUE(provider, model_name) with UNIQUE(tenant_id, provider, model_name).
 */

export const up = async function up(knex) {
    const hasTable = await knex.schema.hasTable('ai_model_configs');
    if (!hasTable) return;
    const hasCol = await knex.schema.hasColumn('ai_model_configs', 'tenant_id');

    if (!hasCol) {
        await knex.raw('ALTER TABLE `ai_model_configs` ADD COLUMN `tenant_id` VARCHAR(36) NULL AFTER `id`');

        const first = await knex('tenants').select('id').orderBy('created_at', 'asc').orderBy('id', 'asc').first();
        if (!first?.id) {
            throw new Error(
                'Migration add_tenant_id_to_ai_model_configs: at least one row in `tenants` is required before applying',
            );
        }
        await knex('ai_model_configs').update({ tenant_id: first.id }).whereNull('tenant_id');
    }

    // Always run the alter step - handles partial migration where column exists but constraints weren't added
    // First try to drop the old unique index, ignore error if it doesn't exist
    try {
        await knex.raw('ALTER TABLE `ai_model_configs` DROP INDEX `uq_ai_model_provider_model_name`');
    } catch {
        // Index doesn't exist, ignore
    }

    // Now modify column collation and add constraints
    await knex.raw(`
    ALTER TABLE \`ai_model_configs\`
      MODIFY COLUMN \`tenant_id\` VARCHAR(36) NOT NULL COLLATE utf8mb4_0900_ai_ci,
      ADD UNIQUE KEY \`uq_ai_model_tenant_provider_model_name\` (\`tenant_id\`, \`provider\`, \`model_name\`),
      ADD CONSTRAINT \`fk_ai_model_configs_tenant_id\` FOREIGN KEY (\`tenant_id\`) REFERENCES \`tenants\` (\`id\`) ON DELETE CASCADE
  `);
};

export const down = async function down(knex) {
    const hasCol = await knex.schema.hasColumn('ai_model_configs', 'tenant_id');
    if (!hasCol) return;

    await knex.raw('ALTER TABLE `ai_model_configs` DROP FOREIGN KEY `fk_ai_model_configs_tenant_id`');
    await knex.raw(`
    ALTER TABLE \`ai_model_configs\`
      DROP INDEX \`uq_ai_model_tenant_provider_model_name\`,
      ADD UNIQUE KEY \`uq_ai_model_provider_model_name\` (\`provider\`, \`model_name\`)
  `);
    await knex.schema.alterTable('ai_model_configs', (table) => {
        table.dropColumn('tenant_id');
    });
};
