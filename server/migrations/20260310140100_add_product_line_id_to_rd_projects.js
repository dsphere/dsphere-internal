// Add product_line_id to rd_projects for 1:1 project-to-product-line mapping
export const up = async function (knex) {
  const [cols] = await knex.raw(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rd_projects' AND COLUMN_NAME = 'product_line_id'`
  );
  if (cols.length === 0) {
    await knex.raw(
      `ALTER TABLE rd_projects ADD COLUMN product_line_id varchar(36) DEFAULT NULL AFTER updated_at`
    );
  }

  const [uks] = await knex.raw(
    `SELECT INDEX_NAME FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rd_projects' AND INDEX_NAME = 'uk_rd_projects_product_line_id'`
  );
  if (uks.length === 0) {
    await knex.raw(`ALTER TABLE rd_projects ADD UNIQUE KEY uk_rd_projects_product_line_id (product_line_id)`);
  }

  // Align collation of product_line_id with product_lines.id to allow FK
  const [plCol] = await knex.raw(
    `SELECT CHARACTER_SET_NAME, COLLATION_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'product_lines' AND COLUMN_NAME = 'id'`
  );
  if (plCol.length > 0) {
    const charset = plCol[0].CHARACTER_SET_NAME;
    const collation = plCol[0].COLLATION_NAME;
    await knex.raw(
      `ALTER TABLE rd_projects MODIFY COLUMN product_line_id varchar(36) CHARACTER SET ${charset} COLLATE ${collation} DEFAULT NULL`
    );
  }

  const [fks] = await knex.raw(
    `SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rd_projects' AND CONSTRAINT_NAME = 'rd_projects_ibfk_3'`
  );
  if (fks.length === 0) {
    await knex.raw(
      `ALTER TABLE rd_projects ADD CONSTRAINT rd_projects_ibfk_3
       FOREIGN KEY (product_line_id) REFERENCES product_lines(id) ON DELETE SET NULL ON UPDATE NO ACTION`
    );
  }
};

export const down = function (knex) {
  return knex.schema.alterTable('rd_projects', (table) => {
    table.dropForeign('product_line_id', 'rd_projects_ibfk_3');
    table.dropUnique('product_line_id', 'uk_rd_projects_product_line_id');
    table.dropColumn('product_line_id');
  });
};
