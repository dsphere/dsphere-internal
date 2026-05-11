/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
module.exports.up = async function(knex) {
  const hasFeishuGroups = await knex.schema.hasTable('ticket_feishu_groups');
  if (!hasFeishuGroups) {
    await knex.schema.createTable('ticket_feishu_groups', function(table) {
      table.increments('id', { primaryKey: true }).unsigned();
      table.integer('ticket_id').notNullable().unique();
      table.string('feishu_group_id', 64).notNullable();
      table.string('group_name', 255).notNullable();
      table.string('group_url', 512);
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.integer('created_by');
      table.timestamp('updated_at').defaultTo(knex.fn.now());

      table.index(['ticket_id'], 'idx_ticket_feishu_ticket');
      table.index(['feishu_group_id'], 'idx_feishu_group_id');
      table.index(['created_by'], 'idx_feishu_created_by');
    });
  }

  const hasGroupMembers = await knex.schema.hasTable('feishu_group_members');
  if (!hasGroupMembers) {
    await knex.schema.createTable('feishu_group_members', function(table) {
      table.increments('id', { primaryKey: true }).unsigned();
      table.integer('group_id').notNullable().unsigned();
      table.integer('user_id').notNullable();
      table.string('feishu_user_id', 64).notNullable();
      table.string('join_status', 20).defaultTo('invited');
      table.timestamp('invited_at').defaultTo(knex.fn.now());
      table.timestamp('joined_at');
      table.timestamp('left_at');

      table.index(['group_id'], 'idx_feishu_group_member_group');
      table.index(['user_id'], 'idx_feishu_group_member_user');
      table.index(['feishu_user_id'], 'idx_feishu_user_id');
      table.index(['join_status'], 'idx_join_status');
    });
  }

  const addConstraintIfNotExists = async (sql) => {
    try { await knex.raw(sql); } catch (e) {
      if (e.code !== 'ER_FK_DUP_NAME' && e.errno !== 1826 && e.errno !== 1061) throw e;
    }
  };

  await addConstraintIfNotExists(`
    ALTER TABLE ticket_feishu_groups
    ADD CONSTRAINT ticket_feishu_groups_ticket_id_foreign
    FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
  `);
  await addConstraintIfNotExists(`
    ALTER TABLE ticket_feishu_groups
    ADD CONSTRAINT ticket_feishu_groups_created_by_foreign
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
  `);
  await addConstraintIfNotExists(`
    ALTER TABLE feishu_group_members
    ADD CONSTRAINT feishu_group_members_group_id_foreign
    FOREIGN KEY (group_id) REFERENCES ticket_feishu_groups(id) ON DELETE CASCADE
  `);
  await addConstraintIfNotExists(`
    ALTER TABLE feishu_group_members
    ADD CONSTRAINT feishu_group_members_user_id_foreign
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  `);
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
module.exports.down = function(knex) {
  return knex.schema
    .dropTableIfExists('feishu_group_members')
    .dropTableIfExists('ticket_feishu_groups');
};
