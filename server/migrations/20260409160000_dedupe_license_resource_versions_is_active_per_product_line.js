/**
 * Historical bug: activation cleared is_active only within the same iteration_id scope,
 * so baseline (iteration_id NULL) and iteration snapshots could both be active.
 * Keep a single active row per product_line_id (newest created_at wins).
 */

export const up = async function (knex) {
  const has = await knex.schema.hasTable('license_resource_versions');
  if (!has) return;

  const dupes = await knex('license_resource_versions')
    .select('product_line_id')
    .whereNotNull('product_line_id')
    .where('is_active', true)
    .groupBy('product_line_id')
    .havingRaw('COUNT(*) > 1');

  for (const row of dupes) {
    const plId = row.product_line_id;
    const list = await knex('license_resource_versions')
      .where({ product_line_id: plId, is_active: true })
      .orderBy('created_at', 'desc')
      .select('id');
    const keep = list[0]?.id;
    if (!keep) continue;
    await knex('license_resource_versions')
      .where({ product_line_id: plId, is_active: true })
      .whereNot('id', keep)
      .update({ is_active: false });
  }
};

export const down = async function () {
  // Data-only repair; cannot restore previous flags
};
