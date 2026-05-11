/**
 * Add tenant_id to user_starred_entities for row-level multi-tenant isolation.
 * Backfills from tickets / rd_tasks, drops orphan star rows, replaces unique key.
 */
export const up = async function (knex) {
  const has = await knex.schema.hasTable('user_starred_entities');
  if (!has) {
    await knex.schema.createTable('user_starred_entities', (table) => {
      table.increments('id').primary();
      table.string('tenant_id', 36).notNullable();
      table.integer('user_id').notNullable();
      table.string('entity_type', 32).notNullable();
      table.string('entity_id', 64).notNullable();
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.unique(
        ['tenant_id', 'user_id', 'entity_type', 'entity_id'],
        'uq_user_starred_entities_t_user_type_entity'
      );
      table.index(['tenant_id'], 'idx_user_starred_tenant_id');
      table.index(['tenant_id', 'user_id', 'entity_type'], 'idx_user_starred_tenant_user_type');
      table.index(['entity_type', 'entity_id'], 'idx_user_starred_entity');
    });
    await knex.raw(`
      ALTER TABLE \`user_starred_entities\`
      ADD CONSTRAINT \`user_starred_entities_tenant_fk\` FOREIGN KEY (\`tenant_id\`) REFERENCES \`tenants\` (\`id\`) ON DELETE CASCADE
    `);
    await knex.raw(`
      ALTER TABLE \`user_starred_entities\`
      ADD CONSTRAINT \`user_starred_entities_user_fk\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE CASCADE
    `);
    return;
  }

  const colCheck = await knex.raw("SHOW COLUMNS FROM `user_starred_entities` LIKE 'tenant_id'");
  const hasColumn = Array.isArray(colCheck?.[0]) && colCheck[0].length > 0;
  if (hasColumn) {
    return;
  }

  await knex.schema.alterTable('user_starred_entities', (table) => {
    table.string('tenant_id', 36).nullable();
  });

  await knex.raw(`
    UPDATE \`user_starred_entities\` u
    INNER JOIN \`tickets\` t ON t.id = CAST(u.entity_id AS UNSIGNED)
    SET u.tenant_id = t.tenant_id
    WHERE u.entity_type = 'ticket' AND u.tenant_id IS NULL
      AND u.entity_id REGEXP '^[0-9]+$'
  `);

  // Collation: rd_tasks.id may be utf8mb4_0900_ai_ci (MySQL 8 default) while entity_id is
  // utf8mb4_unicode_ci — BINARY compare avoids "Illegal mix of collations" on JOIN.
  await knex.raw(`
    UPDATE \`user_starred_entities\` u
    INNER JOIN \`rd_tasks\` r ON BINARY r.id = BINARY u.entity_id
    SET u.tenant_id = r.tenant_id
    WHERE u.entity_type = 'rdtask' AND u.tenant_id IS NULL
  `);

  await knex.raw('DELETE FROM `user_starred_entities` WHERE `tenant_id` IS NULL');

  let rows = await knex.raw('SHOW INDEX FROM `user_starred_entities`');
  const idxRows = Array.isArray(rows?.[0]) ? rows[0] : [];
  for (const row of idxRows) {
    if (row.Key_name === 'uniq_user_star_entity') {
      await knex.raw('ALTER TABLE `user_starred_entities` DROP INDEX `uniq_user_star_entity`');
    }
  }

  try {
    await knex.schema.alterTable('user_starred_entities', (table) => {
      table.dropIndex(['user_id', 'entity_type'], 'idx_user_starred_user_type');
    });
  } catch {
    /* index may be missing on some DBs */
  }

  await knex.raw('ALTER TABLE `user_starred_entities` MODIFY `tenant_id` varchar(36) NOT NULL');

  await knex.schema.alterTable('user_starred_entities', (table) => {
    table.unique(
      ['tenant_id', 'user_id', 'entity_type', 'entity_id'],
      'uq_user_starred_entities_t_user_type_entity'
    );
  });
  await knex.schema.alterTable('user_starred_entities', (table) => {
    table.index(['tenant_id'], 'idx_user_starred_tenant_id');
  });
  await knex.schema.alterTable('user_starred_entities', (table) => {
    table.index(['tenant_id', 'user_id', 'entity_type'], 'idx_user_starred_tenant_user_type');
  });

  await knex.raw(`
    ALTER TABLE \`user_starred_entities\`
    ADD CONSTRAINT \`user_starred_entities_tenant_fk\` FOREIGN KEY (\`tenant_id\`) REFERENCES \`tenants\` (\`id\`) ON DELETE CASCADE
  `);
  await knex.raw(`
    ALTER TABLE \`user_starred_entities\`
    ADD CONSTRAINT \`user_starred_entities_user_fk\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE CASCADE
  `);
};

export const down = async function (knex) {
  const has = await knex.schema.hasTable('user_starred_entities');
  if (!has) return;
  const colCheck = await knex.raw("SHOW COLUMNS FROM `user_starred_entities` LIKE 'tenant_id'");
  if (!Array.isArray(colCheck?.[0]) || colCheck[0].length === 0) return;

  await knex.raw('SET FOREIGN_KEY_CHECKS=0');
  try {
    await knex.raw('ALTER TABLE `user_starred_entities` DROP FOREIGN KEY `user_starred_entities_tenant_fk`');
  } catch {
    /* ignore */
  }
  try {
    await knex.raw('ALTER TABLE `user_starred_entities` DROP FOREIGN KEY `user_starred_entities_user_fk`');
  } catch {
    /* ignore */
  }
  await knex.raw('SET FOREIGN_KEY_CHECKS=1');

  try {
    await knex.raw('ALTER TABLE `user_starred_entities` DROP INDEX `uq_user_starred_entities_t_user_type_entity`');
  } catch {
    /* ignore */
  }
  try {
    await knex.raw('ALTER TABLE `user_starred_entities` DROP INDEX `idx_user_starred_tenant_id`');
  } catch {
    /* ignore */
  }
  try {
    await knex.raw('ALTER TABLE `user_starred_entities` DROP INDEX `idx_user_starred_tenant_user_type`');
  } catch {
    /* ignore */
  }

  const hasTenantCol = await knex.schema.hasColumn('user_starred_entities', 'tenant_id');
  if (hasTenantCol) {
    await knex.schema.alterTable('user_starred_entities', (table) => {
      table.dropColumn('tenant_id');
    });
  }

  const rows = await knex.raw('SHOW INDEX FROM `user_starred_entities`');
  const keys = (Array.isArray(rows?.[0]) ? rows[0] : []).map((r) => r.Key_name);
  if (!keys.includes('uniq_user_star_entity')) {
    await knex.schema.alterTable('user_starred_entities', (table) => {
      table.unique(['user_id', 'entity_type', 'entity_id'], 'uniq_user_star_entity');
    });
  }
  if (!keys.includes('idx_user_starred_user_type')) {
    await knex.schema.alterTable('user_starred_entities', (table) => {
      table.index(['user_id', 'entity_type'], 'idx_user_starred_user_type');
    });
  }
};
