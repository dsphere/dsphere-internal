/**
 * Add iteration_id to license_resource_versions to support
 * iteration-scoped resource version snapshots.
 *
 * - iteration_id = NULL  → product line baseline (stable)
 * - iteration_id = <id>  → iteration snapshot (branch)
 *
 * Drops the old (product_line_id, version) unique constraint
 * because the same version string can now exist as both a
 * baseline and in one or more iteration snapshots.
 */
export const up = async function (knex) {
  const hasTable = await knex.schema.hasTable('license_resource_versions');
  if (!hasTable) return;

  const hasCol = await knex.schema.hasColumn('license_resource_versions', 'iteration_id');
  if (hasCol) return;

  await knex.schema.alterTable('license_resource_versions', (table) => {
    table.string('iteration_id', 36).nullable();
    table.index('iteration_id', 'idx_lrv_iteration_id');
    table
      .foreign('iteration_id')
      .references('id')
      .inTable('product_iterations')
      .onDelete('SET NULL');
  });

  try {
    await knex.raw(
      'ALTER TABLE `license_resource_versions` DROP INDEX `lrv_pl_version_uniq`'
    );
  } catch (e) {
    const msg = (e.message || '').toLowerCase();
    const isIndexNotExist =
      msg.includes('lrv_pl_version_uniq') &&
      (msg.includes('check that') || msg.includes("doesn't exist")) &&
      msg.includes('exists');
    if (!isIndexNotExist) throw e;
  }
};

export const down = async function (knex) {
  const hasTable = await knex.schema.hasTable('license_resource_versions');
  if (!hasTable) return;

  const hasCol = await knex.schema.hasColumn('license_resource_versions', 'iteration_id');
  if (!hasCol) return;

  try {
    await knex.raw(
      'ALTER TABLE `license_resource_versions` ADD UNIQUE KEY `lrv_pl_version_uniq` (`product_line_id`, `version`)'
    );
  } catch {}

  await knex.schema.alterTable('license_resource_versions', (table) => {
    table.dropForeign(['iteration_id']);
    table.dropIndex([], 'idx_lrv_iteration_id');
    table.dropColumn('iteration_id');
  });
};
