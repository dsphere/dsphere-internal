/**
 * Migration: Create prod issue automation tables
 * - error_reports: server/client error reports, dedup/preprocess state, status
 * - ticket_automation_module_watchers: per-module watchers for auto-created tickets
 * - ticket_automation_skills: skills list for AI preprocessing
 * Three-way sync: migrations + init_v5.sql + Prisma.
 */

export const up = async function (knex) {
  if (!(await knex.schema.hasTable('error_reports'))) {
    await knex.raw(`
      CREATE TABLE \`error_reports\` (
        \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
        \`source\` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
        \`raw_message\` mediumtext COLLATE utf8mb4_unicode_ci,
        \`stack_trace\` mediumtext COLLATE utf8mb4_unicode_ci,
        \`stack_fingerprint\` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
        \`module_id\` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        \`path_or_url\` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        \`method\` varchar(16) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        \`user_id\` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        \`created_at\` datetime DEFAULT NULL,
        \`preprocessed_at\` datetime DEFAULT NULL,
        \`ticket_id\` int DEFAULT NULL,
        \`occurrence_count\` int DEFAULT 1,
        \`request_id\` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        \`status\` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pending',
        \`updated_at\` datetime DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        KEY \`idx_error_reports_fingerprint_created\` (\`stack_fingerprint\`, \`created_at\`),
        KEY \`idx_error_reports_source_created\` (\`source\`, \`created_at\`),
        KEY \`idx_error_reports_ticket\` (\`ticket_id\`),
        KEY \`idx_error_reports_preprocessed\` (\`preprocessed_at\`),
        KEY \`idx_error_reports_status\` (\`status\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }

  if (!(await knex.schema.hasTable('ticket_automation_module_watchers'))) {
    await knex.schema.createTable('ticket_automation_module_watchers', (table) => {
      table.increments('id').primary();
      table.string('module_id', 64).notNullable();
      table.integer('user_id').notNullable();
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.unique(['module_id', 'user_id'], { indexName: 'uq_tamw_module_user' });
      table.index(['module_id'], 'idx_tamw_module');
      table.foreign('user_id').references('id').inTable('users').onDelete('CASCADE');
    });
  }

  if (!(await knex.schema.hasTable('ticket_automation_skills'))) {
    await knex.schema.createTable('ticket_automation_skills', (table) => {
      table.increments('id').primary();
      table.string('title', 255).notNullable();
      table.text('content');
      table.integer('sort_order').notNullable().defaultTo(0);
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
      table.index(['sort_order'], 'idx_tas_sort');
    });
  }
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists('ticket_automation_skills');
  await knex.schema.dropTableIfExists('ticket_automation_module_watchers');
  await knex.schema.dropTableIfExists('error_reports');
};
