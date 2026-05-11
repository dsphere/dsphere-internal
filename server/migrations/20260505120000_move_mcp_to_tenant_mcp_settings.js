/**
 * Move `mcp_*` columns from wide `system_settings` into `tenant_mcp_settings`.
 * `mcp_token` is re-encrypted with the tenant v1 key when present (legacy may be plaintext).
 * Idempotent: no-op when `system_settings` has no `mcp_enabled` (e.g. fresh init_v5).
 */
import {
  TENANT_MCP_SETTINGS_FIELD_KEYS,
  TENANT_MCP_SETTINGS_SECRET_KEYS,
} from '../modules/settings/tenantMcpSettingsColumns.js';
import { migratePlainCredential } from '../modules/settings/migrateSystemSettingSecret.js';

const SS = 'system_settings';
const TMCP = 'tenant_mcp_settings';
const COLS = TENANT_MCP_SETTINGS_FIELD_KEYS;

const ensureTableAndColumns = async (knex) => {
  if (!(await knex.schema.hasTable(TMCP))) {
    await knex.schema.createTable(TMCP, (t) => {
      t.string('tenant_id', 36).notNullable();
      for (const col of COLS) {
        t.specificType(col, 'longtext');
      }
      t.timestamp('created_at').defaultTo(knex.fn.now());
      t.timestamp('updated_at').defaultTo(knex.fn.now());
      t.primary('tenant_id');
      t
        .foreign('tenant_id', 'fk_tenant_mcp_settings_tenant_id')
        .references('id')
        .inTable('tenants')
        .onDelete('CASCADE');
    });
    return;
  }
  for (const col of COLS) {
    if (!(await knex.schema.hasColumn(TMCP, col))) {
      await knex.schema.alterTable(TMCP, (t) => {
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
  if (!(await knex.schema.hasColumn(SS, 'mcp_enabled'))) {
    return;
  }

  const { encrypt, decrypt } = await import('../encryption.js');
  const rows = await knex(SS).select('tenant_id', ...COLS);

  for (const row of rows) {
    const tid = row.tenant_id;
    const hasAny = COLS.some((k) => row[k] != null && String(row[k]).trim() !== '');
    if (!hasAny) continue;

    const patch = {};
    for (const k of COLS) {
      const raw = row[k];
      if (raw == null || String(raw).trim() === '') continue;
      if (TENANT_MCP_SETTINGS_SECRET_KEYS.has(k)) {
        const plain = await migratePlainCredential(String(raw), tid, decrypt);
        patch[k] = plain ? await encrypt(plain, tid) : null;
      } else {
        patch[k] = String(raw);
      }
    }
    if (Object.keys(patch).length === 0) continue;
    const existing = await knex(TMCP).where({ tenant_id: tid }).first();
    if (existing) {
      await knex(TMCP).where({ tenant_id: tid }).update({ ...patch, updated_at: knex.fn.now() });
    } else {
      await knex(TMCP).insert({ tenant_id: tid, ...patch, created_at: knex.fn.now(), updated_at: knex.fn.now() });
    }
  }

  for (const col of COLS) {
    if (await knex.schema.hasColumn(SS, col)) {
      await knex.schema.alterTable(SS, (t) => {
        t.dropColumn(col);
      });
    }
  }
};

export const down = async function down(knex) {
  if (!(await knex.schema.hasTable(SS)) || !(await knex.schema.hasTable(TMCP))) {
    return;
  }
  for (const col of COLS) {
    if (!(await knex.schema.hasColumn(SS, col))) {
      await knex.schema.alterTable(SS, (t) => {
        t.specificType(col, 'longtext');
      });
    }
  }
  const { decrypt } = await import('../encryption.js');
  const trows = await knex(TMCP).select('tenant_id', ...COLS);
  for (const row of trows) {
    const tid = row.tenant_id;
    const out = { tenant_id: tid };
    for (const k of COLS) {
      const v = row[k];
      if (v == null || String(v).trim() === '') continue;
      if (TENANT_MCP_SETTINGS_SECRET_KEYS.has(k)) {
        out[k] = (await decrypt(String(v), tid)) ?? null;
      } else {
        out[k] = String(v);
      }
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
