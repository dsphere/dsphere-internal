/**
 * Add product_line_id to quotation_delivery_modes and license_resource_versions
 * so that delivery modes and resource versions are scoped per product line.
 * Three-way sync: migrations + init_v5.sql + Prisma.
 */
export const up = async function (knex) {
  const hasDeliveryModes = await knex.schema.hasTable('quotation_delivery_modes');
  if (hasDeliveryModes && !(await knex.schema.hasColumn('quotation_delivery_modes', 'product_line_id'))) {
    await knex.schema.alterTable('quotation_delivery_modes', (table) => {
      table.string('product_line_id', 36).nullable();
      table.index('product_line_id');
      table.foreign('product_line_id').references('id').inTable('product_lines').onDelete('SET NULL');
    });
    // Per-product-line code: unique (product_line_id, code) so same code can exist in different lines
    try {
      await knex.raw('ALTER TABLE `quotation_delivery_modes` DROP INDEX `quotation_delivery_modes_code_unique`');
      await knex.raw('ALTER TABLE `quotation_delivery_modes` ADD UNIQUE KEY `qdm_pl_code_uniq` (`product_line_id`, `code`)');
    } catch (e) {
      if (!e.message || !e.message.includes("check that it exists")) throw e;
    }
  }

  const hasResourceVersions = await knex.schema.hasTable('license_resource_versions');
  if (hasResourceVersions && !(await knex.schema.hasColumn('license_resource_versions', 'product_line_id'))) {
    await knex.schema.alterTable('license_resource_versions', (table) => {
      table.string('product_line_id', 36).nullable();
      table.index('product_line_id');
      table.foreign('product_line_id').references('id').inTable('product_lines').onDelete('SET NULL');
    });
    try {
      const [rows] = await knex.raw(
        "SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'license_resource_versions' AND COLUMN_NAME = 'version' AND NON_UNIQUE = 0 LIMIT 1"
      );
      const first = rows && rows[0];
      const indexName = first && (first.INDEX_NAME ?? first.index_name);
      if (indexName) {
        await knex.raw(`ALTER TABLE \`license_resource_versions\` DROP INDEX \`${String(indexName).replace(/`/g, '')}\``);
      }
      await knex.raw('ALTER TABLE `license_resource_versions` ADD UNIQUE KEY `lrv_pl_version_uniq` (`product_line_id`, `version`)');
    } catch (e) {
      if (!e.message || (!e.message.includes("check that it exists") && !e.message.includes("Duplicate") && !e.message.includes("Duplicate key"))) throw e;
    }
  }
};

export const down = async function (knex) {
  const hasDeliveryModes = await knex.schema.hasTable('quotation_delivery_modes');
  if (hasDeliveryModes && (await knex.schema.hasColumn('quotation_delivery_modes', 'product_line_id'))) {
    try {
      await knex.raw('ALTER TABLE `quotation_delivery_modes` DROP INDEX `qdm_pl_code_uniq`');
      await knex.raw('ALTER TABLE `quotation_delivery_modes` ADD UNIQUE KEY `quotation_delivery_modes_code_unique` (`code`)');
    } catch {}
    await knex.schema.alterTable('quotation_delivery_modes', (table) => {
      table.dropForeign(['product_line_id']);
      table.dropIndex(['product_line_id']);
      table.dropColumn('product_line_id');
    });
  }

  const hasResourceVersions = await knex.schema.hasTable('license_resource_versions');
  if (hasResourceVersions && (await knex.schema.hasColumn('license_resource_versions', 'product_line_id'))) {
    try {
      await knex.raw('ALTER TABLE `license_resource_versions` DROP INDEX `lrv_pl_version_uniq`');
      await knex.raw('ALTER TABLE `license_resource_versions` ADD UNIQUE KEY `license_resource_versions_version_key` (`version`)');
    } catch {}
    await knex.schema.alterTable('license_resource_versions', (table) => {
      table.dropForeign(['product_line_id']);
      table.dropIndex(['product_line_id']);
      table.dropColumn('product_line_id');
    });
  }
};
