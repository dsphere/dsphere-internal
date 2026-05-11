/**
 * Remove legacy AI model categorization and multimodal flags.
 *
 * We now resolve AI models purely by assignment/provider-model identity.
 */
export const up = async function up(knex) {
  if (await knex.schema.hasTable('ai_model_configs')) {
    const hasCategories = await knex.schema.hasColumn('ai_model_configs', 'categories');
    const hasIsMultimodal = await knex.schema.hasColumn('ai_model_configs', 'is_multimodal');
    if (hasCategories || hasIsMultimodal) {
      await knex.schema.alterTable('ai_model_configs', (table) => {
        if (hasCategories) table.dropColumn('categories');
        if (hasIsMultimodal) table.dropColumn('is_multimodal');
      });
    }
  }

  if (await knex.schema.hasTable('platform_ai_model_configs')) {
    const hasCategories = await knex.schema.hasColumn('platform_ai_model_configs', 'categories');
    const hasIsMultimodal = await knex.schema.hasColumn('platform_ai_model_configs', 'is_multimodal');
    if (hasCategories || hasIsMultimodal) {
      await knex.schema.alterTable('platform_ai_model_configs', (table) => {
        if (hasCategories) table.dropColumn('categories');
        if (hasIsMultimodal) table.dropColumn('is_multimodal');
      });
    }
  }
};

export const down = async function down(knex) {
  if (await knex.schema.hasTable('ai_model_configs')) {
    const hasCategories = await knex.schema.hasColumn('ai_model_configs', 'categories');
    const hasIsMultimodal = await knex.schema.hasColumn('ai_model_configs', 'is_multimodal');
    if (!hasCategories || !hasIsMultimodal) {
      await knex.schema.alterTable('ai_model_configs', (table) => {
        if (!hasCategories) table.json('categories').nullable().after('model_alias');
        if (!hasIsMultimodal) table.boolean('is_multimodal').nullable().defaultTo(false).after('is_active');
      });
    }
  }

  if (await knex.schema.hasTable('platform_ai_model_configs')) {
    const hasCategories = await knex.schema.hasColumn('platform_ai_model_configs', 'categories');
    const hasIsMultimodal = await knex.schema.hasColumn('platform_ai_model_configs', 'is_multimodal');
    if (!hasCategories || !hasIsMultimodal) {
      await knex.schema.alterTable('platform_ai_model_configs', (table) => {
        if (!hasCategories) table.json('categories').nullable().after('api_key_ciphertext');
        if (!hasIsMultimodal) table.boolean('is_multimodal').notNullable().defaultTo(false).after('categories');
      });
    }
  }
};
