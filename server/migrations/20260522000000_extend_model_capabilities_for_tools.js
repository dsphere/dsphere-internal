/**
 * Migration: Extend model_capabilities table with tool-related fields.
 * Supports model-aware tool selection in semantic tool selector.
 */

export const up = async function (knex) {
  const hasRequiresToolNameSanitization = await knex.schema.hasColumn(
    'model_capabilities',
    'requires_tool_name_sanitization'
  );
  const hasMaxToolsPerRequest = await knex.schema.hasColumn(
    'model_capabilities',
    'max_tools_per_request'
  );
  const hasToolDescriptionMaxLength = await knex.schema.hasColumn(
    'model_capabilities',
    'tool_description_max_length'
  );

  await knex.schema.alterTable('model_capabilities', (table) => {
    if (!hasRequiresToolNameSanitization) {
      table
        .boolean('requires_tool_name_sanitization')
        .defaultTo(false)
        .comment('If true, tool names with dots must be sanitized (e.g., customers.list → customers__list)');
    }
    if (!hasMaxToolsPerRequest) {
      table
        .integer('max_tools_per_request')
        .unsigned()
        .nullable()
        .comment('Maximum number of tools that can be sent in a single request');
    }
    if (!hasToolDescriptionMaxLength) {
      table
        .integer('tool_description_max_length')
        .unsigned()
        .nullable()
        .comment('Maximum character length for tool descriptions');
    }
  });
};

export const down = async function (knex) {
  const hasRequiresToolNameSanitization = await knex.schema.hasColumn(
    'model_capabilities',
    'requires_tool_name_sanitization'
  );
  const hasMaxToolsPerRequest = await knex.schema.hasColumn(
    'model_capabilities',
    'max_tools_per_request'
  );
  const hasToolDescriptionMaxLength = await knex.schema.hasColumn(
    'model_capabilities',
    'tool_description_max_length'
  );

  await knex.schema.alterTable('model_capabilities', (table) => {
    if (hasRequiresToolNameSanitization) {
      table.dropColumn('requires_tool_name_sanitization');
    }
    if (hasMaxToolsPerRequest) {
      table.dropColumn('max_tools_per_request');
    }
    if (hasToolDescriptionMaxLength) {
      table.dropColumn('tool_description_max_length');
    }
  });
};
