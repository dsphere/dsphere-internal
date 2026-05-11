/**
 * Add nullable tenant_id (varchar 36) to license, knowledge, leave, recruitment, and HR/HRM
 * tables for row-level scoping. Backfill from product_lines / users / parent rows where possible.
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
  'license_records',
  'license_presets',
  'leave_types',
  'knowledge_versions',
  'knowledge_tags',
  'knowledge_entry_tags',
  'knowledge_categories',
  'knowledge_attachments',
  'knowledge_ai_feedback',
  'job_postings',
  'hrm_performance_reviews',
  'hrm_performance_cycles',
  'hrm_payroll_input_items',
  'hrm_payroll_input_batches',
  'hrm_organizations',
  'hrm_employee_lifecycle_history',
  'hrm_compensation_changes',
  'hrm_checklist_templates',
  'hrm_checklist_tasks',
  'hrm_checklist_instances',
  'hrm_attendance_records',
  'hr_sick_leave_requests',
  'hr_salary_records',
  'hr_salary_base',
  'hr_kpi_cycles',
  'hr_kpi_templates',
  'hr_kpi_assignments',
  'hr_employee_assurance',
];

export const up = async function (knex) {
  for (const t of TABLES) {
    await addColumnNullable(knex, t);
  }

  // License → product line on license_resource_versions
  if (await knex.schema.hasTable('license_records')) {
    await knex.raw(`
      UPDATE \`license_records\` lr
      INNER JOIN \`license_resource_versions\` lrv ON lrv.id = lr.resource_version_id
      LEFT JOIN \`product_lines\` pl ON pl.id = lrv.product_line_id
      SET lr.tenant_id = pl.tenant_id
      WHERE lr.tenant_id IS NULL AND pl.tenant_id IS NOT NULL
    `);
  }
  if (await knex.schema.hasTable('license_presets')) {
    await knex.raw(`
      UPDATE \`license_presets\` lp
      INNER JOIN \`license_resource_versions\` lrv ON lrv.id = lp.resource_version_id
      LEFT JOIN \`product_lines\` pl ON pl.id = lrv.product_line_id
      SET lp.tenant_id = pl.tenant_id
      WHERE lp.tenant_id IS NULL AND pl.tenant_id IS NOT NULL
    `);
  }

  // Knowledge: categories / tags from author editors
  if (await knex.schema.hasTable('knowledge_categories')) {
    await knex.raw(`
      UPDATE \`knowledge_categories\` c
      LEFT JOIN \`users\` u1 ON u1.id = c.created_by
      LEFT JOIN \`users\` u2 ON u2.id = c.updated_by
      SET c.tenant_id = COALESCE(u1.tenant_id, u2.tenant_id)
      WHERE c.tenant_id IS NULL
    `);
  }
  if (await knex.schema.hasTable('knowledge_tags')) {
    await knex.raw(`
      UPDATE \`knowledge_tags\` t
      LEFT JOIN \`users\` u1 ON u1.id = t.created_by
      LEFT JOIN \`users\` u2 ON u2.id = t.updated_by
      SET t.tenant_id = COALESCE(u1.tenant_id, u2.tenant_id)
      WHERE t.tenant_id IS NULL
    `);
  }
  if (await knex.schema.hasTable('knowledge_entry_tags') && (await knex.schema.hasTable('knowledge_entries'))) {
    await knex.raw(`
      UPDATE \`knowledge_entry_tags\` ket
      INNER JOIN \`knowledge_entries\` ke ON ke.id = ket.entry_id
      INNER JOIN \`users\` u ON u.id = ke.author_id
      SET ket.tenant_id = u.tenant_id
      WHERE ket.tenant_id IS NULL AND u.tenant_id IS NOT NULL
    `);
  }
  if (await knex.schema.hasTable('knowledge_versions')) {
    await knex.raw(`
      UPDATE \`knowledge_versions\` kv
      INNER JOIN \`knowledge_entries\` ke ON ke.id = kv.entry_id
      INNER JOIN \`users\` u ON u.id = ke.author_id
      SET kv.tenant_id = u.tenant_id
      WHERE kv.tenant_id IS NULL AND u.tenant_id IS NOT NULL
    `);
  }
  if (await knex.schema.hasTable('knowledge_attachments')) {
    await knex.raw(`
      UPDATE \`knowledge_attachments\` ka
      INNER JOIN \`knowledge_entries\` ke ON ke.id = ka.entry_id
      INNER JOIN \`users\` u ON u.id = ke.author_id
      SET ka.tenant_id = u.tenant_id
      WHERE ka.tenant_id IS NULL AND u.tenant_id IS NOT NULL
    `);
  }
  if (await knex.schema.hasTable('knowledge_ai_feedback')) {
    await knex.raw(`
      UPDATE \`knowledge_ai_feedback\` f
      INNER JOIN \`users\` u ON u.id = f.user_id
      SET f.tenant_id = u.tenant_id
      WHERE f.tenant_id IS NULL AND u.tenant_id IS NOT NULL
    `);
  }

  // leave_types
  if (await knex.schema.hasTable('leave_types')) {
    await knex.raw(`
      UPDATE \`leave_types\` lt
      LEFT JOIN \`users\` u1 ON u1.id = lt.created_by
      LEFT JOIN \`users\` u2 ON u2.id = lt.updated_by
      SET lt.tenant_id = COALESCE(u1.tenant_id, u2.tenant_id)
      WHERE lt.tenant_id IS NULL
    `);
  }

  // HRM: user-scoped
  for (const [tbl, col] of [
    ['hrm_performance_reviews', 'user_id'],
    ['hrm_compensation_changes', 'user_id'],
    ['hrm_payroll_input_items', 'user_id'],
    ['hrm_checklist_instances', 'user_id'],
    ['hrm_employee_lifecycle_history', 'user_id'],
    ['hrm_attendance_records', 'user_id'],
    ['hr_sick_leave_requests', 'employee_id'],
    ['hr_salary_records', 'employee_id'],
    ['hr_salary_base', 'employee_id'],
    ['hr_kpi_assignments', 'employee_id'],
  ]) {
    if (await knex.schema.hasTable(tbl)) {
      await knex.raw(
        `UPDATE \`${tbl}\` t
         INNER JOIN \`users\` u ON u.id = t.\`${col}\`
         SET t.tenant_id = u.tenant_id
         WHERE t.tenant_id IS NULL AND u.tenant_id IS NOT NULL`
      );
    }
  }

  if (await knex.schema.hasTable('hrm_payroll_input_batches')) {
    await knex.raw(`
      UPDATE \`hrm_payroll_input_batches\` b
      LEFT JOIN \`users\` u ON u.id = b.created_by
      SET b.tenant_id = u.tenant_id
      WHERE b.tenant_id IS NULL AND u.tenant_id IS NOT NULL
    `);
  }

  if (await knex.schema.hasTable('hrm_organizations')) {
    await knex.raw(`
      UPDATE \`hrm_organizations\` o
      LEFT JOIN \`users\` um ON um.id = o.manager_user_id
      LEFT JOIN \`users\` uc ON uc.id = o.created_by
      SET o.tenant_id = COALESCE(um.tenant_id, uc.tenant_id)
      WHERE o.tenant_id IS NULL
    `);
  }

  if (await knex.schema.hasTable('hrm_performance_cycles')) {
    await knex.raw(`
      UPDATE \`hrm_performance_cycles\` c
      LEFT JOIN \`users\` u ON u.id = c.created_by
      SET c.tenant_id = u.tenant_id
      WHERE c.tenant_id IS NULL AND u.tenant_id IS NOT NULL
    `);
  }

  if (await knex.schema.hasTable('hrm_checklist_templates')) {
    await knex.raw(`
      UPDATE \`hrm_checklist_templates\` t
      LEFT JOIN \`users\` u ON u.id = t.created_by
      SET t.tenant_id = u.tenant_id
      WHERE t.tenant_id IS NULL AND u.tenant_id IS NOT NULL
    `);
  }

  if (await knex.schema.hasTable('hrm_checklist_tasks') && (await knex.schema.hasTable('hrm_checklist_instances'))) {
    await knex.raw(`
      UPDATE \`hrm_checklist_tasks\` tsk
      INNER JOIN \`hrm_checklist_instances\` i ON i.id = tsk.instance_id
      INNER JOIN \`users\` u ON u.id = i.user_id
      SET tsk.tenant_id = u.tenant_id
      WHERE tsk.tenant_id IS NULL AND u.tenant_id IS NOT NULL
    `);
  }

  if (await knex.schema.hasTable('hr_kpi_cycles') && (await knex.schema.hasTable('hr_kpi_assignments'))) {
    await knex.raw(`
      UPDATE \`hr_kpi_cycles\` c
      INNER JOIN (
        SELECT a.cycle_id, MAX(u.tenant_id) AS tid
        FROM \`hr_kpi_assignments\` a
        INNER JOIN \`users\` u ON u.id = a.employee_id
        WHERE u.tenant_id IS NOT NULL
        GROUP BY a.cycle_id
      ) s ON s.cycle_id = c.id
      SET c.tenant_id = s.tid
      WHERE c.tenant_id IS NULL
    `);
  }

  if (await knex.schema.hasTable('hr_kpi_templates')) {
    await knex.raw(`
      UPDATE \`hr_kpi_templates\` t
      LEFT JOIN \`users\` u ON u.id = t.created_by
      SET t.tenant_id = u.tenant_id
      WHERE t.tenant_id IS NULL AND u.tenant_id IS NOT NULL
    `);
  }

  if (await knex.schema.hasTable('hr_employee_assurance')) {
    await knex.raw(`
      UPDATE \`hr_employee_assurance\` a
      LEFT JOIN \`users\` u ON u.id = a.created_by
      SET a.tenant_id = u.tenant_id
      WHERE a.tenant_id IS NULL AND u.tenant_id IS NOT NULL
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
