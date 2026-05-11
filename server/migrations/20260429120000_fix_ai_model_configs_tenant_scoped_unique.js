/**
 * Replace legacy UNIQUE(provider, model_name) with UNIQUE(tenant_id, provider, model_name).
 *
 * `20260421150000_add_tenant_id_to_ai_model_configs` no-ops when `tenant_id` already exists, so
 * some databases still have `uq_ai_model_provider_model_name` and block inserts for a second tenant.
 */
export const up = async function up(knex) {
    if (!(await knex.schema.hasTable('ai_model_configs'))) return;
    if (!(await knex.schema.hasColumn('ai_model_configs', 'tenant_id'))) {
        throw new Error('fix_ai_model_configs_tenant_scoped_unique: tenant_id column is required');
    }

    const indexExists = async (name) => {
        const [r] = await knex.raw(
            `SELECT 1 AS ok
         FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'ai_model_configs'
           AND INDEX_NAME = ?
         LIMIT 1`,
            [name]
        );
        return Array.isArray(r) && r.length > 0;
    };

    const hasGlobalUnique = await indexExists('uq_ai_model_provider_model_name');
    const hasTenantUnique = await indexExists('uq_ai_model_tenant_provider_model_name');

    if (hasGlobalUnique) {
        await knex.raw('ALTER TABLE `ai_model_configs` DROP INDEX `uq_ai_model_provider_model_name`');
    }
    if (!hasTenantUnique) {
        await knex.raw(
            'ALTER TABLE `ai_model_configs` ADD UNIQUE KEY `uq_ai_model_tenant_provider_model_name` (`tenant_id`, `provider`, `model_name`)'
        );
    }
};

export const down = async function down(knex) {
    if (!(await knex.schema.hasTable('ai_model_configs'))) return;

    const indexExists = async (name) => {
        const [r] = await knex.raw(
            `SELECT 1 AS ok
         FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'ai_model_configs'
           AND INDEX_NAME = ?
         LIMIT 1`,
            [name]
        );
        return Array.isArray(r) && r.length > 0;
    };

    const hasTenantUnique = await indexExists('uq_ai_model_tenant_provider_model_name');
    const hasGlobalUnique = await indexExists('uq_ai_model_provider_model_name');

    if (hasTenantUnique) {
        await knex.raw('ALTER TABLE `ai_model_configs` DROP INDEX `uq_ai_model_tenant_provider_model_name`');
    }
    if (!hasGlobalUnique) {
        await knex.raw(
            'ALTER TABLE `ai_model_configs` ADD UNIQUE KEY `uq_ai_model_provider_model_name` (`provider`, `model_name`)'
        );
    }
};
