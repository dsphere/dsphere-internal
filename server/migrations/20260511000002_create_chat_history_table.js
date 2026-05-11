/**
 * 补建 chat_history 表（生产数据库缺失，导致 AI 对话历史无法写入）
 * 表结构同 init_v5.sql 第 474-491 行
 * 幂等：已存在则跳过
 */
export async function up(knex) {
  const exists = await knex.schema.hasTable('chat_history');
  if (exists) {
    return;
  }
  await knex.schema.createTable('chat_history', (table) => {
    table.increments('id').primary();
    table.string('tenant_id', 36).notNullable().collate('utf8mb4_unicode_ci');
    table.string('session_id', 50).nullable().collate('utf8mb4_unicode_ci');
    table.integer('user_id').nullable();
    table.string('user_name', 255).nullable().collate('utf8mb4_unicode_ci');
    table.enum('role', ['user', 'assistant', 'system']).notNullable().collate('utf8mb4_unicode_ci');
    table.text('content').nullable().collate('utf8mb4_unicode_ci');
    table.json('content_json').nullable();
    table.string('provider', 50).nullable().collate('utf8mb4_unicode_ci');
    table.timestamp('created_at').nullable().defaultTo(knex.fn.now());
    table.index('tenant_id', 'idx_chat_history_tenant_id');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('chat_history');
}
