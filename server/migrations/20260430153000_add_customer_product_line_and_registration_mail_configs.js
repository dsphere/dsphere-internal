/**
 * Add customer product line linkage and multi-mailbox registration configs.
 * - customers.product_line_id -> product_lines.id
 * - tenant_customer_registration_mail_configs (multi-row, tenant-scoped)
 * - backfill one default config per tenant from tenant_email_settings
 */

const MAIL_FIELDS = [
  'cust_reg_content_keywords',
  'cust_reg_imap_host',
  'cust_reg_imap_pass',
  'cust_reg_imap_port',
  'cust_reg_imap_user',
  'cust_reg_mail_folder',
  'cust_reg_subject_filter',
];

const hasAnyConfigValue = (row) =>
  MAIL_FIELDS.some((key) => row?.[key] != null && String(row[key]).trim() !== '');

const getProductLineIdColumnSpec = async (knex) => {
  const [row] = await knex('information_schema.COLUMNS')
    .select('COLUMN_TYPE as columnType', 'CHARACTER_SET_NAME as charsetName', 'COLLATION_NAME as collationName')
    .whereRaw('TABLE_SCHEMA = DATABASE()')
    .andWhere('TABLE_NAME', 'product_lines')
    .andWhere('COLUMN_NAME', 'id')
    .limit(1);
  if (!row?.columnType) {
    throw new Error('Migration requires product_lines.id to exist before adding customers.product_line_id FK');
  }
  const charsetSql = row.charsetName ? ` CHARACTER SET ${row.charsetName}` : '';
  const collationSql = row.collationName ? ` COLLATE ${row.collationName}` : '';
  return `${row.columnType}${charsetSql}${collationSql}`;
};

const hasForeignKey = async (knex, tableName, constraintName) => {
  const [row] = await knex('information_schema.TABLE_CONSTRAINTS')
    .select('CONSTRAINT_NAME')
    .whereRaw('TABLE_SCHEMA = DATABASE()')
    .andWhere('TABLE_NAME', tableName)
    .andWhere('CONSTRAINT_TYPE', 'FOREIGN KEY')
    .andWhere('CONSTRAINT_NAME', constraintName)
    .limit(1);
  return Boolean(row?.CONSTRAINT_NAME);
};

export const up = async function up(knex) {
  const productLineIdColumnSpec = await getProductLineIdColumnSpec(knex);
  const hasCustomerProductLine = await knex.schema.hasColumn('customers', 'product_line_id');
  if (!hasCustomerProductLine) {
    await knex.schema.alterTable('customers', (table) => {
      table.specificType('product_line_id', productLineIdColumnSpec).nullable();
      table.index(['product_line_id'], 'idx_customers_product_line_id');
    });
  } else {
    await knex.raw(
      `ALTER TABLE \`customers\` MODIFY COLUMN \`product_line_id\` ${productLineIdColumnSpec} NULL`
    );
  }
  const fkExists = await hasForeignKey(knex, 'customers', 'fk_customers_product_line_id');
  if (!fkExists) {
    await knex.raw(
      'ALTER TABLE `customers` ADD CONSTRAINT `fk_customers_product_line_id` FOREIGN KEY (`product_line_id`) REFERENCES `product_lines` (`id`) ON DELETE SET NULL'
    );
  }

  const hasMailConfigTable = await knex.schema.hasTable('tenant_customer_registration_mail_configs');
  if (!hasMailConfigTable) {
    await knex.schema.createTable('tenant_customer_registration_mail_configs', (table) => {
      table.increments('id').primary();
      table.string('tenant_id', 36).notNullable();
      table.string('name', 255).nullable();
      for (const field of MAIL_FIELDS) {
        table.specificType(field, 'longtext').nullable();
      }
      table.specificType('product_line_id', productLineIdColumnSpec).nullable();
      table.boolean('is_enabled').notNullable().defaultTo(true);
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());

      table.index(['tenant_id'], 'idx_tenant_customer_mail_configs_tenant_id');
      table.index(['product_line_id'], 'idx_tenant_customer_mail_configs_product_line_id');
      table.index(['tenant_id', 'is_enabled'], 'idx_tenant_customer_mail_configs_tenant_enabled');

      table
        .foreign('tenant_id', 'fk_tenant_customer_mail_configs_tenant_id')
        .references('id')
        .inTable('tenants')
        .onDelete('CASCADE');
      table
        .foreign('product_line_id', 'fk_tenant_customer_mail_configs_product_line_id')
        .references('id')
        .inTable('product_lines')
        .onDelete('SET NULL');
    });
  }

  const hasLegacyTable = await knex.schema.hasTable('tenant_email_settings');
  if (!hasLegacyTable) return;

  const existing = await knex('tenant_customer_registration_mail_configs')
    .select('tenant_id')
    .groupBy('tenant_id');
  const existingTenantSet = new Set(existing.map((r) => String(r.tenant_id)));

  const rows = await knex('tenant_email_settings').select('tenant_id', ...MAIL_FIELDS, 'created_at', 'updated_at');
  for (const row of rows) {
    const tenantId = String(row.tenant_id || '').trim();
    if (!tenantId || existingTenantSet.has(tenantId)) continue;
    if (!hasAnyConfigValue(row)) continue;
    await knex('tenant_customer_registration_mail_configs').insert({
      tenant_id: tenantId,
      name: 'Default',
      cust_reg_content_keywords: row.cust_reg_content_keywords ?? null,
      cust_reg_imap_host: row.cust_reg_imap_host ?? null,
      cust_reg_imap_pass: row.cust_reg_imap_pass ?? null,
      cust_reg_imap_port: row.cust_reg_imap_port ?? null,
      cust_reg_imap_user: row.cust_reg_imap_user ?? null,
      cust_reg_mail_folder: row.cust_reg_mail_folder ?? null,
      cust_reg_subject_filter: row.cust_reg_subject_filter ?? null,
      is_enabled: true,
      created_at: row.created_at ?? knex.fn.now(),
      updated_at: row.updated_at ?? knex.fn.now(),
    });
    existingTenantSet.add(tenantId);
  }
};

export const down = async function down(knex) {
  const hasMailConfigTable = await knex.schema.hasTable('tenant_customer_registration_mail_configs');
  if (hasMailConfigTable) {
    const hasLegacyTable = await knex.schema.hasTable('tenant_email_settings');
    if (hasLegacyTable) {
      const rows = await knex('tenant_customer_registration_mail_configs')
        .select('tenant_id', ...MAIL_FIELDS, 'updated_at')
        .orderBy('tenant_id', 'asc')
        .orderBy('id', 'asc');

      const firstByTenant = new Map();
      for (const row of rows) {
        const tenantId = String(row.tenant_id || '').trim();
        if (!tenantId || firstByTenant.has(tenantId)) continue;
        firstByTenant.set(tenantId, row);
      }

      for (const [tenantId, row] of firstByTenant.entries()) {
        const patch = {};
        for (const field of MAIL_FIELDS) patch[field] = row[field] ?? null;
        await knex('tenant_email_settings')
          .insert({ tenant_id: tenantId, ...patch, updated_at: row.updated_at ?? knex.fn.now() })
          .onConflict('tenant_id')
          .merge({ ...patch, updated_at: row.updated_at ?? knex.fn.now() });
      }
    }

    await knex.schema.dropTableIfExists('tenant_customer_registration_mail_configs');
  }

  const hasCustomerProductLine = await knex.schema.hasColumn('customers', 'product_line_id');
  if (hasCustomerProductLine) {
    const fkExists = await hasForeignKey(knex, 'customers', 'fk_customers_product_line_id');
    await knex.schema.alterTable('customers', (table) => {
      if (fkExists) {
        table.dropForeign(['product_line_id'], 'fk_customers_product_line_id');
      }
      table.dropIndex(['product_line_id'], 'idx_customers_product_line_id');
      table.dropColumn('product_line_id');
    });
  }
};
