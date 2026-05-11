/**
 * Move `ticket_automation_*` columns from wide `system_settings` into `tenant_ticket_settings`.
 * Idempotent: no-op when `system_settings` has no `ticket_automation_enabled` (fresh init_v5 or EAV
 * path in 20260501120000 already used current wide column list).
 */
import { TENANT_TICKET_SETTINGS_FIELD_KEYS } from '../modules/settings/tenantTicketSettingsColumns.js';

const SS = 'system_settings';
const TTICK = 'tenant_ticket_settings';
const TKEYS = TENANT_TICKET_SETTINGS_FIELD_KEYS;

const ensureTableAndColumns = async (knex) => {
  if (!(await knex.schema.hasTable(TTICK))) {
    await knex.schema.createTable(TTICK, (t) => {
      t.string('tenant_id', 36).notNullable();
      for (const col of TKEYS) {
        t.specificType(col, 'longtext');
      }
      t.timestamp('created_at').defaultTo(knex.fn.now());
      t.timestamp('updated_at').defaultTo(knex.fn.now());
      t.primary('tenant_id');
      t
        .foreign('tenant_id', 'fk_tenant_ticket_settings_tenant_id')
        .references('id')
        .inTable('tenants')
        .onDelete('CASCADE');
    });
    return;
  }
  for (const col of TKEYS) {
    if (!(await knex.schema.hasColumn(TTICK, col))) {
      await knex.schema.alterTable(TTICK, (t) => {
        t.specificType(col, 'longtext');
      });
    }
  }
};

export const up = async function up(knex) {
  if (!(await knex.schema.hasTable(SS))) {
    return;
  }
  await ensureTableAndColumns(knex);
  if (!(await knex.schema.hasColumn(SS, 'ticket_automation_enabled'))) {
    return;
  }

  const rows = await knex(SS).select('tenant_id', ...TKEYS);

  for (const row of rows) {
    const tid = row.tenant_id;
    const hasAny = TKEYS.some((k) => row[k] != null && String(row[k]).trim() !== '');
    if (!hasAny) continue;

    const patch = {};
    for (const k of TKEYS) {
      const raw = row[k];
      if (raw == null || String(raw).trim() === '') continue;
      patch[k] = String(raw);
    }
    if (Object.keys(patch).length === 0) continue;
    const existing = await knex(TTICK).where({ tenant_id: tid }).first();
    if (existing) {
      await knex(TTICK).where({ tenant_id: tid }).update({ ...patch, updated_at: knex.fn.now() });
    } else {
      await knex(TTICK).insert({ tenant_id: tid, ...patch, created_at: knex.fn.now(), updated_at: knex.fn.now() });
    }
  }

  for (const col of TKEYS) {
    if (await knex.schema.hasColumn(SS, col)) {
      await knex.schema.alterTable(SS, (t) => {
        t.dropColumn(col);
      });
    }
  }
};

export const down = async function down(knex) {
  if (!(await knex.schema.hasTable(SS)) || !(await knex.schema.hasTable(TTICK))) {
    return;
  }
  for (const col of TKEYS) {
    if (!(await knex.schema.hasColumn(SS, col))) {
      await knex.schema.alterTable(SS, (t) => {
        t.specificType(col, 'longtext');
      });
    }
  }
  const trows = await knex(TTICK).select('tenant_id', ...TKEYS);
  for (const row of trows) {
    const tid = row.tenant_id;
    const out = { tenant_id: tid };
    for (const k of TKEYS) {
      const v = row[k];
      if (v == null || String(v).trim() === '') continue;
      out[k] = String(v);
    }
    if (Object.keys(out).length <= 1) continue;
    const { ...update } = out;
    const existing = await knex(SS).where({ tenant_id: tid }).first();
    if (existing) {
      await knex(SS).where({ tenant_id: tid }).update(update);
    } else {
      await knex(SS).insert({ ...out, created_at: knex.fn.now(), updated_at: knex.fn.now() });
    }
  }
};
