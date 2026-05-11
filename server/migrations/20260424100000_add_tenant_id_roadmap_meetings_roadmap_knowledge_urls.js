/**
 * Add tenant_id to roadmap_meetings and roadmap_knowledge_urls (denormalized from product_roadmaps for row-level scoping).
 */
async function hasColumn(knex, table, column) {
  const r = await knex.raw(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, [column]);
  const row = r?.[0];
  return Array.isArray(row) && row.length > 0;
}

export const up = async function (knex) {
  for (const table of ['roadmap_meetings', 'roadmap_knowledge_urls']) {
    if (!(await knex.schema.hasTable(table))) continue;
    if (await hasColumn(knex, table, 'tenant_id')) continue;
    await knex.schema.alterTable(table, (t) => {
      t.string('tenant_id', 36).nullable();
    });
  }

  if (await knex.schema.hasTable('roadmap_meetings')) {
    await knex.raw(`
      UPDATE \`roadmap_meetings\` m
      INNER JOIN \`product_roadmaps\` pr ON pr.id = m.roadmap_id
      SET m.tenant_id = pr.tenant_id
      WHERE m.tenant_id IS NULL
    `);
  }
  if (await knex.schema.hasTable('roadmap_knowledge_urls')) {
    await knex.raw(`
      UPDATE \`roadmap_knowledge_urls\` k
      INNER JOIN \`product_roadmaps\` pr ON pr.id = k.roadmap_id
      SET k.tenant_id = pr.tenant_id
      WHERE k.tenant_id IS NULL
    `);
  }

  for (const table of ['roadmap_meetings', 'roadmap_knowledge_urls']) {
    if (!(await knex.schema.hasTable(table))) continue;
    const idx = table === 'roadmap_meetings' ? 'idx_roadmap_meetings_tenant_id' : 'idx_roadmap_knowledge_urls_tenant_id';
    const rows = await knex.raw(`SHOW INDEX FROM \`${table}\` WHERE Key_name = ?`, [idx]);
    const exists = Array.isArray(rows?.[0]) && rows[0].length > 0;
    if (!exists) {
      await knex.schema.alterTable(table, (t) => {
        t.index(['tenant_id'], idx);
      });
    }
  }

  for (const [table, fk] of [
    ['roadmap_meetings', 'roadmap_meetings_tenant_fk'],
    ['roadmap_knowledge_urls', 'roadmap_knowledge_urls_tenant_fk'],
  ]) {
    if (!(await knex.schema.hasTable('tenants')) || !(await knex.schema.hasTable(table))) continue;
    const r = await knex.raw('SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_TYPE = "FOREIGN KEY" AND CONSTRAINT_NAME = ?', [table, fk]);
    const hasFk = Array.isArray(r?.[0]) && r[0].length > 0;
    if (hasFk) continue;
    try {
      await knex.raw(
        `ALTER TABLE \`${table}\` ADD CONSTRAINT \`${fk}\` FOREIGN KEY (\`tenant_id\`) REFERENCES \`tenants\` (\`id\`) ON DELETE SET NULL`
      );
    } catch {
      /* FK may be unsupported on some test DBs */
    }
  }
};

export const down = async function (knex) {
  for (const [table, fk] of [
    ['roadmap_meetings', 'roadmap_meetings_tenant_fk'],
    ['roadmap_knowledge_urls', 'roadmap_knowledge_urls_tenant_fk'],
  ]) {
    if (!(await knex.schema.hasTable(table))) continue;
    try {
      await knex.raw(`ALTER TABLE \`${table}\` DROP FOREIGN KEY \`${fk}\``);
    } catch {
      /* ignore */
    }
  }
  for (const table of ['roadmap_meetings', 'roadmap_knowledge_urls']) {
    if (!(await knex.schema.hasTable(table))) continue;
    if (!(await hasColumn(knex, table, 'tenant_id'))) continue;
    const idxName =
      table === 'roadmap_meetings' ? 'idx_roadmap_meetings_tenant_id' : 'idx_roadmap_knowledge_urls_tenant_id';
    try {
      await knex.raw(`ALTER TABLE \`${table}\` DROP INDEX \`${idxName}\``);
    } catch {
      /* ignore */
    }
    await knex.schema.alterTable(table, (t) => {
      t.dropColumn('tenant_id');
    });
  }
};
