/**
 * rd_tasks.status: MySQL ENUM -> VARCHAR(64) so automation and integrations can set
 * arbitrary status labels without ENUM mismatch; UI still uses canonical values.
 */
export const up = async function (knex) {
  const has = await knex.schema.hasTable('rd_tasks');
  if (!has) return;
  await knex.raw(`
    ALTER TABLE \`rd_tasks\`
    MODIFY COLUMN \`status\` VARCHAR(64)
    COLLATE utf8mb4_unicode_ci
    DEFAULT 'New'
  `);
};

export const down = async function (knex) {
  const has = await knex.schema.hasTable('rd_tasks');
  if (!has) return;
  await knex.raw(`
    ALTER TABLE \`rd_tasks\`
    MODIFY COLUMN \`status\` ENUM(
      'New',
      'Under PRD',
      'Done PRD',
      'Developing',
      'Developed',
      'Ready for Testing',
      'Testing',
      'Tested',
      'Test Failed',
      'On Hold',
      'Rejected',
      'Online',
      'Deployed',
      'Closed'
    ) COLLATE utf8mb4_unicode_ci DEFAULT 'New'
  `);
};
