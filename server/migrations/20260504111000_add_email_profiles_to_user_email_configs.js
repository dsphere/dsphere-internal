/**
 * Add multi-profile support to user_email_configs.
 * - Convert one-config-per-user to many configs per user.
 * - Add profile metadata and default profile selection.
 */

const TABLE_NAME = 'user_email_configs';
const UNIQUE_USER_INDEX = 'user_id';
const USER_ID_FK_INDEX = 'idx_user_email_configs_user_id';
const TENANT_USER_INDEX = 'idx_user_email_configs_tenant_user';
const TENANT_USER_DEFAULT_INDEX = 'idx_user_email_configs_tenant_user_default';

const hasIndex = async (knex, tableName, indexName) => {
  const [rows] = await knex.raw(`SHOW INDEX FROM \`${tableName}\` WHERE Key_name = ?`, [indexName]);
  return Array.isArray(rows) && rows.length > 0;
};

export const up = async function up(knex) {
  const exists = await knex.schema.hasTable(TABLE_NAME);
  if (!exists) return;

  const hasProfileName = await knex.schema.hasColumn(TABLE_NAME, 'profile_name');
  if (!hasProfileName) {
    await knex.schema.alterTable(TABLE_NAME, (table) => {
      table.string('profile_name', 255).notNullable().defaultTo('Default').after('user_id');
    });
  }

  const hasIsDefault = await knex.schema.hasColumn(TABLE_NAME, 'is_default');
  if (!hasIsDefault) {
    await knex.schema.alterTable(TABLE_NAME, (table) => {
      table.boolean('is_default').notNullable().defaultTo(false).after('profile_name');
    });
  }

  if (await hasIndex(knex, TABLE_NAME, UNIQUE_USER_INDEX)) {
    // MySQL requires an index for FK(user_id). Add a replacement non-unique index
    // before dropping the unique index currently serving that FK.
    if (!(await hasIndex(knex, TABLE_NAME, USER_ID_FK_INDEX))) {
      await knex.schema.alterTable(TABLE_NAME, (table) => {
        table.index(['user_id'], USER_ID_FK_INDEX);
      });
    }
    await knex.schema.alterTable(TABLE_NAME, (table) => {
      table.dropUnique(['user_id'], UNIQUE_USER_INDEX);
    });
  }

  await knex.raw(
    `UPDATE \`${TABLE_NAME}\`
     SET profile_name = COALESCE(NULLIF(profile_name, ''), 'Default')`
  );

  await knex.raw(
    `UPDATE \`${TABLE_NAME}\` cfg
     JOIN (
       SELECT user_id, MIN(id) AS keep_id
       FROM \`${TABLE_NAME}\`
       GROUP BY user_id
     ) picked ON picked.user_id = cfg.user_id
     SET cfg.is_default = CASE WHEN cfg.id = picked.keep_id THEN 1 ELSE 0 END`
  );

  if (!(await hasIndex(knex, TABLE_NAME, TENANT_USER_INDEX))) {
    await knex.schema.alterTable(TABLE_NAME, (table) => {
      table.index(['tenant_id', 'user_id'], TENANT_USER_INDEX);
    });
  }

  if (!(await hasIndex(knex, TABLE_NAME, TENANT_USER_DEFAULT_INDEX))) {
    await knex.schema.alterTable(TABLE_NAME, (table) => {
      table.index(['tenant_id', 'user_id', 'is_default'], TENANT_USER_DEFAULT_INDEX);
    });
  }
};

export const down = async function down(knex) {
  const exists = await knex.schema.hasTable(TABLE_NAME);
  if (!exists) return;

  if (await hasIndex(knex, TABLE_NAME, TENANT_USER_DEFAULT_INDEX)) {
    await knex.schema.alterTable(TABLE_NAME, (table) => {
      table.dropIndex(['tenant_id', 'user_id', 'is_default'], TENANT_USER_DEFAULT_INDEX);
    });
  }

  if (await hasIndex(knex, TABLE_NAME, TENANT_USER_INDEX)) {
    await knex.schema.alterTable(TABLE_NAME, (table) => {
      table.dropIndex(['tenant_id', 'user_id'], TENANT_USER_INDEX);
    });
  }

  await knex.raw(
    `DELETE cfg
     FROM \`${TABLE_NAME}\` cfg
     JOIN (
       SELECT user_id, MAX(id) AS keep_id
       FROM \`${TABLE_NAME}\`
       GROUP BY user_id
     ) keep_rows ON keep_rows.user_id = cfg.user_id
     WHERE cfg.id <> keep_rows.keep_id`
  );

  if (!(await hasIndex(knex, TABLE_NAME, UNIQUE_USER_INDEX))) {
    await knex.schema.alterTable(TABLE_NAME, (table) => {
      table.unique(['user_id'], UNIQUE_USER_INDEX);
    });
  }

  if (await hasIndex(knex, TABLE_NAME, USER_ID_FK_INDEX)) {
    await knex.schema.alterTable(TABLE_NAME, (table) => {
      table.dropIndex(['user_id'], USER_ID_FK_INDEX);
    });
  }

  const hasIsDefault = await knex.schema.hasColumn(TABLE_NAME, 'is_default');
  if (hasIsDefault) {
    await knex.schema.alterTable(TABLE_NAME, (table) => {
      table.dropColumn('is_default');
    });
  }

  const hasProfileName = await knex.schema.hasColumn(TABLE_NAME, 'profile_name');
  if (hasProfileName) {
    await knex.schema.alterTable(TABLE_NAME, (table) => {
      table.dropColumn('profile_name');
    });
  }
};
