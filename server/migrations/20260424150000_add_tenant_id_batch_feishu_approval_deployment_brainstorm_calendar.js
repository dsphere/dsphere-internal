/**
 * Add nullable tenant_id to feishu_auto_reply_rules, deployment_resource_types, crew_duty, candidates,
 * calendar_workdays, brainstorm_votes, approval_domain_bindings (idempotent; backfill where possible).
 */
async function hasColumn(knex, table, column) {
  const r = await knex.raw(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, [column]);
  return Array.isArray(r?.[0]) && r[0].length > 0;
}

async function addColumnNullable(knex, table) {
  if (!(await knex.schema.hasTable(table))) return false;
  if (await hasColumn(knex, table, 'tenant_id')) return false;
  await knex.schema.alterTable(table, (t) => {
    t.string('tenant_id', 36).nullable();
  });
  return true;
}

async function addIndexIfMissing(knex, table, name) {
  if (!(await knex.schema.hasTable(table))) return;
  const r = await knex.raw(`SHOW INDEX FROM \`${table}\` WHERE Key_name = ?`, [name]);
  if (Array.isArray(r?.[0]) && r[0].length > 0) return;
  try {
    await knex.schema.alterTable(table, (t) => {
      t.index(['tenant_id'], name);
    });
  } catch {
    /* ignore */
  }
}

const TABLES = [
  'feishu_auto_reply_rules',
  'deployment_resource_types',
  'crew_duty',
  'candidates',
  'calendar_workdays',
  'brainstorm_votes',
  'approval_domain_bindings',
];

export const up = async function (knex) {
  for (const t of TABLES) {
    await addColumnNullable(knex, t);
  }

  if (await knex.schema.hasTable('feishu_auto_reply_rules')) {
    await knex.raw(`
      UPDATE \`feishu_auto_reply_rules\` f
      LEFT JOIN \`users\` u1 ON u1.id = f.created_by
      LEFT JOIN \`users\` u2 ON u2.id = f.updated_by
      SET f.tenant_id = COALESCE(u1.tenant_id, u2.tenant_id)
      WHERE f.tenant_id IS NULL
    `);
  }

  if (await knex.schema.hasTable('deployment_resource_types')) {
    await knex.raw(`
      UPDATE \`deployment_resource_types\` d
      INNER JOIN \`product_lines\` pl ON pl.id = d.product_line_id
      SET d.tenant_id = pl.tenant_id
      WHERE d.tenant_id IS NULL AND pl.tenant_id IS NOT NULL
    `);
  }

  if (await knex.schema.hasTable('crew_duty')) {
    await knex.raw(`
      UPDATE \`crew_duty\` cd
      INNER JOIN \`users\` u ON u.id = cd.member_id
      SET cd.tenant_id = u.tenant_id
      WHERE cd.tenant_id IS NULL AND u.tenant_id IS NOT NULL
    `);
  }

  if (await knex.schema.hasTable('candidates')) {
    await knex.raw(`
      UPDATE \`candidates\` c
      LEFT JOIN \`job_postings\` j ON j.id = c.job_id
      SET c.tenant_id = j.tenant_id
      WHERE c.tenant_id IS NULL AND j.tenant_id IS NOT NULL
    `);
  }

  if (await knex.schema.hasTable('calendar_workdays')) {
    await knex.raw(`
      UPDATE \`calendar_workdays\` cw
      LEFT JOIN \`users\` u ON u.id = cw.created_by
      SET cw.tenant_id = u.tenant_id
      WHERE cw.tenant_id IS NULL AND u.tenant_id IS NOT NULL
    `);
  }

  if ((await knex.schema.hasTable('brainstorm_votes')) && (await knex.schema.hasTable('brainstorm_ideas'))) {
    await knex.raw(`
      UPDATE \`brainstorm_votes\` v
      INNER JOIN \`brainstorm_ideas\` i ON i.id = v.idea_id
      LEFT JOIN \`users\` u ON u.id = v.voter_id
      SET v.tenant_id = COALESCE(i.tenant_id, u.tenant_id)
      WHERE v.tenant_id IS NULL
    `);
  }

  for (const t of TABLES) {
    const idx = `idx_${t}_tenant_id`.slice(0, 64);
    await addIndexIfMissing(knex, t, idx);
  }
};

export const down = async function (knex) {
  for (const t of [...TABLES].reverse()) {
    if (!(await knex.schema.hasTable(t))) continue;
    if (!(await hasColumn(knex, t, 'tenant_id'))) continue;
    const idx = `idx_${t}_tenant_id`.slice(0, 64);
    try {
      await knex.raw(`ALTER TABLE \`${t}\` DROP INDEX \`${idx}\``);
    } catch {
      /* ignore */
    }
    await knex.schema.alterTable(t, (tab) => {
      tab.dropColumn('tenant_id');
    });
  }
};
