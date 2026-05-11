/**
 * Add per-user Vibe Coding configuration storage.
 * Stores Technical Center Vibe Coding list JSON for each user.
 */
export async function up(knex) {
  const hasTable = await knex.schema.hasTable('vibe_coding_user_configs');
  if (hasTable) return;

  await knex.schema.createTable('vibe_coding_user_configs', (table) => {
    table.string('id', 36).primary();
    table.integer('user_id').notNullable();
    table.json('rules_json').nullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.unique(['user_id'], { indexName: 'uq_vibe_coding_user_configs_user_id' });
    table.index(['updated_at'], 'idx_vibe_coding_user_configs_updated_at');
  });

  try {
    await knex.raw(`
      ALTER TABLE vibe_coding_user_configs
      ADD CONSTRAINT fk_vibe_coding_user_configs_user
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    `);
  } catch {
    // Ignore if constraint already exists.
  }
}

export async function down(knex) {
  try {
    await knex.raw('ALTER TABLE vibe_coding_user_configs DROP FOREIGN KEY fk_vibe_coding_user_configs_user');
  } catch {
    // Ignore missing constraint.
  }

  const hasTable = await knex.schema.hasTable('vibe_coding_user_configs');
  if (hasTable) {
    await knex.schema.dropTable('vibe_coding_user_configs');
  }
}
