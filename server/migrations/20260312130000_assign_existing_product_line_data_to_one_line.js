/**
 * Data migration: assign existing delivery modes, resource versions, and function items
 * to a single product line (the one that was using this data before the product-line scoping change).
 *
 * Usage (production):
 *   1. Identify the product line ID that should own the existing data (e.g. from product_lines.id).
 *   2. Set env before running migrations:
 *        ASSIGN_EXISTING_DATA_TO_PRODUCT_LINE_ID=<that-product-line-uuid>
 *   3. Run: npm run migrate  (or your migration command)
 *
 * If ASSIGN_EXISTING_DATA_TO_PRODUCT_LINE_ID is not set (env or startup), this migration is
 * ignored: no updates are performed, existing rows keep product_line_id = NULL.
 */
export const up = async function (knex) {
  const productLineId = process.env.ASSIGN_EXISTING_DATA_TO_PRODUCT_LINE_ID?.trim();
  if (!productLineId) {
    console.log('[migration] 20260312130000: ASSIGN_EXISTING_DATA_TO_PRODUCT_LINE_ID not set, skipping data assignment.');
    return;
  }

  const exists = await knex('product_lines').where('id', productLineId).first('id');
  if (!exists) {
    throw new Error(
      `ASSIGN_EXISTING_DATA_TO_PRODUCT_LINE_ID=${productLineId} does not exist in product_lines. Fix the env and re-run.`
    );
  }

  if (await knex.schema.hasColumn('quotation_delivery_modes', 'product_line_id')) {
    const updated = await knex('quotation_delivery_modes')
      .whereNull('product_line_id')
      .update({ product_line_id: productLineId });
    if (updated > 0) {
      console.log(`[migration] Assigned ${updated} quotation_delivery_modes to product line ${productLineId}`);
    }
  }

  if (await knex.schema.hasColumn('license_resource_versions', 'product_line_id')) {
    const updated = await knex('license_resource_versions')
      .whereNull('product_line_id')
      .update({ product_line_id: productLineId });
    if (updated > 0) {
      console.log(`[migration] Assigned ${updated} license_resource_versions to product line ${productLineId}`);
    }
  }

  if (await knex.schema.hasColumn('quotation_function_items', 'product_line_id')) {
    const updated = await knex('quotation_function_items')
      .whereNull('product_line_id')
      .update({ product_line_id: productLineId });
    if (updated > 0) {
      console.log(`[migration] Assigned ${updated} quotation_function_items to product line ${productLineId}`);
    }
  }
};

export const down = async function (knex) {
  const productLineId = process.env.ASSIGN_EXISTING_DATA_TO_PRODUCT_LINE_ID?.trim();
  if (!productLineId) {
    console.log('[migration] 20260312130000 down: ASSIGN_EXISTING_DATA_TO_PRODUCT_LINE_ID not set, skipping.');
    return;
  }

  if (await knex.schema.hasColumn('quotation_delivery_modes', 'product_line_id')) {
    await knex('quotation_delivery_modes').where('product_line_id', productLineId).update({ product_line_id: null });
  }
  if (await knex.schema.hasColumn('license_resource_versions', 'product_line_id')) {
    await knex('license_resource_versions').where('product_line_id', productLineId).update({ product_line_id: null });
  }
  if (await knex.schema.hasColumn('quotation_function_items', 'product_line_id')) {
    await knex('quotation_function_items').where('product_line_id', productLineId).update({ product_line_id: null });
  }
};
