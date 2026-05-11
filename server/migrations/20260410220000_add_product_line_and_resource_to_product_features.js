// Add product_line_id (FK) and resource_menu_ref (JSON) to product_features
export const up = async function (knex) {
  const hasPlCol = await knex.schema.hasColumn('product_features', 'product_line_id');
  if (hasPlCol) return;

  // Match collation of product_lines.id so the FK is compatible
  const [plCols] = await knex.raw(
    `SELECT CHARACTER_SET_NAME, COLLATION_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'product_lines' AND COLUMN_NAME = 'id'`
  );
  const charset = plCols[0]?.CHARACTER_SET_NAME || 'utf8mb4';
  const collation = plCols[0]?.COLLATION_NAME || 'utf8mb4_unicode_ci';

  await knex.raw(
    `ALTER TABLE product_features
       ADD COLUMN product_line_id varchar(36) CHARACTER SET ${charset} COLLATE ${collation} DEFAULT NULL AFTER unit_category,
       ADD COLUMN resource_menu_ref json DEFAULT NULL AFTER product_line_id,
       ADD INDEX idx_product_features_product_line_id (product_line_id),
       ADD CONSTRAINT product_features_product_line_id_foreign
         FOREIGN KEY (product_line_id) REFERENCES product_lines(id) ON DELETE SET NULL`
  );
};

export const down = function (knex) {
  return knex.schema.alterTable('product_features', (table) => {
    table.dropForeign('product_line_id');
    table.dropIndex('product_line_id', 'idx_product_features_product_line_id');
    table.dropColumn('resource_menu_ref');
    table.dropColumn('product_line_id');
  });
};
