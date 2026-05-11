/**
 * Remove notification mail columns from tenant_email_settings.
 * Notification mail is platform-level and stored in operation_platform_config.
 *
 * Safety:
 * - Before dropping columns, best-effort copy the earliest non-empty tenant notification
 *   SMTP config into operation_platform_config if target keys are currently empty.
 */
const TEMAIL = 'tenant_email_settings';
const OPCONFIG = 'operation_platform_config';

const TENANT_NOTIFICATION_COLUMNS = [
  'email_from',
  'smtp_host',
  'smtp_port',
  'smtp_user',
  'imap_host',
  'imap_port',
  'email_pass',
  'smtp_pass',
  'imap_pass',
  'from_name',
];

const PLATFORM_KEY_MAP = {
  email_from: 'notification_mail_email_from',
  smtp_host: 'notification_mail_smtp_host',
  smtp_port: 'notification_mail_smtp_port',
  smtp_user: 'notification_mail_smtp_user',
  from_name: 'notification_mail_from_name',
  smtp_pass_ciphertext: 'notification_mail_smtp_pass_ciphertext',
};

const normalizeText = (value) => String(value || '').trim();

const hasAnyValue = (row, columns) =>
  columns.some((column) => row && row[column] != null && String(row[column]).trim() !== '');

const upsertPlatformConfig = async (knex, keyName, value) => {
  await knex(OPCONFIG)
    .insert({ key_name: keyName, value: String(value || '') })
    .onConflict('key_name')
    .merge({ value: String(value || ''), updated_at: knex.fn.now() });
};

const maybeBackfillPlatformNotificationMail = async (knex) => {
  if (!(await knex.schema.hasTable(TEMAIL))) return;
  if (!(await knex.schema.hasTable(OPCONFIG))) return;

  const existingRows = await knex(OPCONFIG)
    .select('key_name', 'value')
    .whereIn('key_name', Object.values(PLATFORM_KEY_MAP));
  const valueByKey = new Map(existingRows.map((row) => [String(row.key_name), normalizeText(row.value)]));

  const alreadyConfigured =
    normalizeText(valueByKey.get(PLATFORM_KEY_MAP.smtp_host)) &&
    normalizeText(valueByKey.get(PLATFORM_KEY_MAP.smtp_user)) &&
    normalizeText(valueByKey.get(PLATFORM_KEY_MAP.smtp_pass_ciphertext));
  if (alreadyConfigured) return;

  const presentColumns = [];
  for (const col of TENANT_NOTIFICATION_COLUMNS) {
     
    if (await knex.schema.hasColumn(TEMAIL, col)) presentColumns.push(col);
  }
  if (!presentColumns.length) return;

  const rows = await knex(TEMAIL)
    .select('tenant_id', ...presentColumns)
    .orderBy('tenant_id', 'asc');
  const source = rows.find((row) => hasAnyValue(row, presentColumns));
  if (!source) return;

  const smtpHost = normalizeText(source.smtp_host);
  const smtpPort = normalizeText(source.smtp_port) || '587';
  const smtpUser = normalizeText(source.smtp_user);
  const fromName = normalizeText(source.from_name);
  const fromEmail = normalizeText(source.email_from);

  const encryptedPassRaw =
    normalizeText(source.smtp_pass) ||
    normalizeText(source.email_pass) ||
    normalizeText(source.imap_pass);

  if (smtpHost && smtpUser && encryptedPassRaw) {
    const { decrypt, encrypt } = await import('../encryption.js');
    const tenantId = String(source.tenant_id || '').trim() || null;
    const plainPass = normalizeText(await decrypt(encryptedPassRaw, tenantId));
    if (plainPass) {
      const platformCipher = await encrypt(plainPass, null);
      await upsertPlatformConfig(knex, PLATFORM_KEY_MAP.smtp_host, smtpHost);
      await upsertPlatformConfig(knex, PLATFORM_KEY_MAP.smtp_port, smtpPort);
      await upsertPlatformConfig(knex, PLATFORM_KEY_MAP.smtp_user, smtpUser);
      await upsertPlatformConfig(knex, PLATFORM_KEY_MAP.smtp_pass_ciphertext, platformCipher);
      if (fromName) await upsertPlatformConfig(knex, PLATFORM_KEY_MAP.from_name, fromName);
      if (fromEmail) await upsertPlatformConfig(knex, PLATFORM_KEY_MAP.email_from, fromEmail);
    }
  }
};

export const up = async function up(knex) {
  if (!(await knex.schema.hasTable(TEMAIL))) return;

  await maybeBackfillPlatformNotificationMail(knex);

  for (const col of TENANT_NOTIFICATION_COLUMNS) {
     
    if (await knex.schema.hasColumn(TEMAIL, col)) {
       
      await knex.schema.alterTable(TEMAIL, (table) => {
        table.dropColumn(col);
      });
    }
  }
};

export const down = async function down(knex) {
  if (!(await knex.schema.hasTable(TEMAIL))) return;

  for (const col of TENANT_NOTIFICATION_COLUMNS) {
     
    if (!(await knex.schema.hasColumn(TEMAIL, col))) {
       
      await knex.schema.alterTable(TEMAIL, (table) => {
        table.specificType(col, 'longtext');
      });
    }
  }
};
