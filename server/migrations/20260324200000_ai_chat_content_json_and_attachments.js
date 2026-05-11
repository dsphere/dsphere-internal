/**
 * AI chat: structured message payload + file/image attachments in DB.
 */

export const up = async function (knex) {
  const hasCol = async (table, col) => {
    const [rows] = await knex.raw(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, [col]);
    return Array.isArray(rows) && rows.length > 0;
  };
  const hasTable = async (name) => {
    const [rows] = await knex.raw('SHOW TABLES LIKE ?', [name]);
    return Array.isArray(rows) && rows.length > 0;
  };

  if (!(await hasCol('chat_history', 'content_json'))) {
    await knex.raw(
      'ALTER TABLE `chat_history` ADD COLUMN `content_json` JSON NULL DEFAULT NULL AFTER `content`'
    );
  }

  if (!(await hasTable('ai_chat_attachments'))) {
    await knex.raw(`
      CREATE TABLE \`ai_chat_attachments\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`user_id\` int NOT NULL,
        \`session_id\` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
        \`chat_history_id\` int DEFAULT NULL,
        \`oss_object_key\` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL,
        \`original_file_name\` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
        \`mime_type\` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
        \`file_size\` int NOT NULL,
        \`created_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        KEY \`idx_ai_chat_attach_session\` (\`session_id\`),
        KEY \`idx_ai_chat_attach_user\` (\`user_id\`),
        KEY \`idx_ai_chat_attach_history\` (\`chat_history_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }
};

export const down = async function (knex) {
  const hasTable = async (name) => {
    const [rows] = await knex.raw('SHOW TABLES LIKE ?', [name]);
    return Array.isArray(rows) && rows.length > 0;
  };
  const hasCol = async (table, col) => {
    const [rows] = await knex.raw(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, [col]);
    return Array.isArray(rows) && rows.length > 0;
  };

  if (await hasTable('ai_chat_attachments')) {
    await knex.raw('DROP TABLE IF EXISTS `ai_chat_attachments`');
  }
  if (await hasCol('chat_history', 'content_json')) {
    await knex.raw('ALTER TABLE `chat_history` DROP COLUMN `content_json`');
  }
};
