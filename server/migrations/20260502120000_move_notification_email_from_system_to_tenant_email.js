/**
 * Move notification mail columns from `system_settings` (wide) into `tenant_email_settings`.
 * Idempotent: skips when `system_settings` has no notification columns (fresh init_v5 or EAV
 * path handled in 20260501120000). Password fields re-encrypted with tenant v1 key when present.
 */
import {
  NOTIFICATION_EMAIL_FIELD_KEYS,
  TENANT_EMAIL_SETTINGS_SECRET_KEYS,
} from '../modules/settings/tenantEmailSettingsColumns.js';
import { migratePlainCredential } from '../modules/settings/migrateSystemSettingSecret.js';

const SS = 'system_settings';
const TEMAIL = 'tenant_email_settings';
const NOTIF = NOTIFICATION_EMAIL_FIELD_KEYS;

const ensureNotificationColumns = async (knex) => {
  if (!(await knex.schema.hasTable(TEMAIL))) return;
  for (const col of NOTIF) {
    if (!(await knex.schema.hasColumn(TEMAIL, col))) {
      await knex.schema.alterTable(TEMAIL, (t) => {
        t.specificType(col, 'longtext');
      });
    }
  }
};

export const up = async function up(knex) {
  if (!(await knex.schema.hasTable(SS)) || !(await knex.schema.hasTable(TEMAIL))) {
    return;
  }
  if (!(await knex.schema.hasColumn(SS, 'email_from'))) {
    return;
  }

  await ensureNotificationColumns(knex);
  const { encrypt, decrypt } = await import('../encryption.js');
  const rows = await knex(SS).select('tenant_id', ...NOTIF);

  for (const row of rows) {
    const tid = row.tenant_id;
    const hasAny = NOTIF.some((k) => row[k] != null && String(row[k]).trim() !== '');
    if (!hasAny) continue;

    const existing = await knex(TEMAIL).where({ tenant_id: tid }).first();
    const patch = {};
    for (const k of NOTIF) {
      const raw = row[k];
      if (raw == null || String(raw).trim() === '') continue;
      if (TENANT_EMAIL_SETTINGS_SECRET_KEYS.has(k)) {
        const plain = await migratePlainCredential(String(raw), tid, decrypt);
        patch[k] = plain ? await encrypt(plain, tid) : null;
      } else {
        patch[k] = String(raw);
      }
    }
    if (Object.keys(patch).length === 0) continue;
    if (existing) {
      await knex(TEMAIL).where({ tenant_id: tid }).update({ ...patch, updated_at: knex.fn.now() });
    } else {
      await knex(TEMAIL).insert({ tenant_id: tid, ...patch, created_at: knex.fn.now(), updated_at: knex.fn.now() });
    }
  }

  for (const col of NOTIF) {
    if (await knex.schema.hasColumn(SS, col)) {
      await knex.schema.alterTable(SS, (t) => {
        t.dropColumn(col);
      });
    }
  }
};

export const down = async function down(knex) {
  if (!(await knex.schema.hasTable(SS)) || !(await knex.schema.hasTable(TEMAIL))) {
    return;
  }
  for (const col of NOTIF) {
    if (!(await knex.schema.hasColumn(SS, col))) {
      await knex.schema.alterTable(SS, (t) => {
        t.specificType(col, 'longtext');
      });
    }
  }
  const { decrypt } = await import('../encryption.js');
  const trows = await knex(TEMAIL).select('tenant_id', ...NOTIF);
  for (const row of trows) {
    const tid = row.tenant_id;
    const out = { tenant_id: tid };
    for (const k of NOTIF) {
      const v = row[k];
      if (v == null || String(v).trim() === '') continue;
      if (TENANT_EMAIL_SETTINGS_SECRET_KEYS.has(k)) {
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
  for (const col of NOTIF) {
    if (await knex.schema.hasColumn(TEMAIL, col)) {
      await knex.schema.alterTable(TEMAIL, (t) => {
        t.dropColumn(col);
      });
    }
  }
};
