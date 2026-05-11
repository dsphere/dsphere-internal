/**
 * Feishu QR login: bind Lark open_id / union_id to users for scan-to-login.
 */

export const up = async function (knex) {
  const hasOpen = await knex.schema.hasColumn('users', 'feishu_open_id');
  if (!hasOpen) {
    await knex.schema.alterTable('users', (table) => {
      table.string('feishu_open_id', 64).nullable().unique('users_feishu_open_id_unique');
    });
  }
  const hasUnion = await knex.schema.hasColumn('users', 'feishu_union_id');
  if (!hasUnion) {
    await knex.schema.alterTable('users', (table) => {
      table.string('feishu_union_id', 64).nullable().unique('users_feishu_union_id_unique');
    });
  }
};

export const down = async function (knex) {
  const hasOpen = await knex.schema.hasColumn('users', 'feishu_open_id');
  if (hasOpen) {
    await knex.schema.alterTable('users', (table) => {
      table.dropUnique(['feishu_open_id'], 'users_feishu_open_id_unique');
      table.dropColumn('feishu_open_id');
    });
  }
  const hasUnion = await knex.schema.hasColumn('users', 'feishu_union_id');
  if (hasUnion) {
    await knex.schema.alterTable('users', (table) => {
      table.dropUnique(['feishu_union_id'], 'users_feishu_union_id_unique');
      table.dropColumn('feishu_union_id');
    });
  }
};
