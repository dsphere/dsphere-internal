/**
 * Add Gmail-style metadata storage for labels/categories/threads.
 * This enables provider-synced label mappings and conversation grouping.
 */

const EMAIL_CATEGORY_VALUES = ['primary', 'social', 'promotions', 'updates', 'forums', 'other'];
const EMAIL_LABEL_TYPE_VALUES = ['system', 'user'];

export const up = async function up(knex) {
  const hasEmailThreads = await knex.schema.hasTable('email_threads');
  if (!hasEmailThreads) {
    await knex.schema.createTable('email_threads', (table) => {
      table.increments('id').primary();
      table.integer('user_id').notNullable();
      table.string('provider_thread_id', 255).notNullable();
      table.string('subject', 1000).nullable();
      table.string('snippet', 1000).nullable();
      table.timestamp('last_email_date').nullable();
      table.integer('unread_count').notNullable().defaultTo(0);
      table.integer('message_count').notNullable().defaultTo(0);
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
      table.unique(['user_id', 'provider_thread_id'], 'uniq_email_threads_user_provider_thread');
      table.index(['user_id', 'last_email_date'], 'idx_email_threads_user_last_email_date');
      table
        .foreign('user_id')
        .references('users.id')
        .onDelete('CASCADE')
        .onUpdate('NO ACTION');
    });
  }

  // Keep id signed INT to match project baseline and FK child columns.
  try {
    await knex.raw('ALTER TABLE `email_threads` MODIFY COLUMN `id` INT NOT NULL AUTO_INCREMENT');
  } catch {
    // Ignore if already signed or unsupported by current engine state.
  }

  const hasEmailProviderLabels = await knex.schema.hasTable('email_provider_labels');
  if (!hasEmailProviderLabels) {
    await knex.schema.createTable('email_provider_labels', (table) => {
      table.increments('id').primary();
      table.integer('user_id').notNullable();
      table.string('provider_label_id', 255).notNullable();
      table.string('display_name', 255).notNullable();
      table.enu('label_type', EMAIL_LABEL_TYPE_VALUES).notNullable().defaultTo('system');
      table.enu('category_key', EMAIL_CATEGORY_VALUES).nullable();
      table.string('color_hex', 32).nullable();
      table.boolean('is_visible').notNullable().defaultTo(true);
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
      table.unique(['user_id', 'provider_label_id'], 'uniq_email_provider_labels_user_provider_label');
      table.index(['user_id', 'category_key'], 'idx_email_provider_labels_user_category');
      table.index(['user_id', 'display_name'], 'idx_email_provider_labels_user_display_name');
      table
        .foreign('user_id')
        .references('users.id')
        .onDelete('CASCADE')
        .onUpdate('NO ACTION');
    });
  }

  // Keep id signed INT to match project baseline (`init_v5.sql`/Prisma) and FK child columns.
  try {
    await knex.raw('ALTER TABLE `email_provider_labels` MODIFY COLUMN `id` INT NOT NULL AUTO_INCREMENT');
  } catch {
    // Ignore if already signed or unsupported by current engine state.
  }

  const hasEmailMessageLabels = await knex.schema.hasTable('email_message_labels');
  if (!hasEmailMessageLabels) {
    await knex.schema.createTable('email_message_labels', (table) => {
      table.increments('id').primary();
      table.integer('email_id').notNullable();
      table.integer('label_id').notNullable();
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.unique(['email_id', 'label_id'], 'uniq_email_message_label');
      table.index(['label_id'], 'idx_email_message_labels_label_id');
      table
        .foreign('email_id')
        .references('emails.id')
        .onDelete('CASCADE')
        .onUpdate('NO ACTION');
      table
        .foreign('label_id')
        .references('email_provider_labels.id')
        .onDelete('CASCADE')
        .onUpdate('NO ACTION');
    });
  }

  const hasSnippet = await knex.schema.hasColumn('emails', 'snippet');
  if (!hasSnippet) {
    await knex.schema.alterTable('emails', (table) => {
      table.string('snippet', 1000).nullable();
    });
  }

  const hasProviderThreadId = await knex.schema.hasColumn('emails', 'provider_thread_id');
  if (!hasProviderThreadId) {
    await knex.schema.alterTable('emails', (table) => {
      table.string('provider_thread_id', 255).nullable();
    });
  }

  const hasCategoryKey = await knex.schema.hasColumn('emails', 'category_key');
  if (!hasCategoryKey) {
    await knex.schema.alterTable('emails', (table) => {
      table.enu('category_key', EMAIL_CATEGORY_VALUES).notNullable().defaultTo('primary');
    });
  }

  const hasThreadId = await knex.schema.hasColumn('emails', 'thread_id');
  if (!hasThreadId) {
    await knex.schema.alterTable('emails', (table) => {
      table.integer('thread_id').nullable();
      table.index(['thread_id'], 'idx_emails_thread_id');
      table
        .foreign('thread_id')
        .references('email_threads.id')
        .onDelete('SET NULL')
        .onUpdate('NO ACTION');
    });
  }

  const hasProviderThreadIdx = await knex.schema.hasColumn('emails', 'provider_thread_id');
  if (hasProviderThreadIdx) {
    try {
      await knex.raw('CREATE INDEX `idx_emails_provider_thread_id` ON `emails` (`provider_thread_id`)');
    } catch {
      // Index may already exist in environments with preloaded schema snapshots.
    }
  }

  const hasCategoryIdx = await knex.schema.hasColumn('emails', 'category_key');
  if (hasCategoryIdx) {
    try {
      await knex.raw('CREATE INDEX `idx_emails_user_category` ON `emails` (`user_id`, `category_key`)');
    } catch {
      // Index may already exist in environments with preloaded schema snapshots.
    }
  }
};

export const down = async function down(knex) {
  if (await knex.schema.hasTable('email_message_labels')) {
    await knex.schema.dropTable('email_message_labels');
  }

  const hasThreadId = await knex.schema.hasColumn('emails', 'thread_id');
  if (hasThreadId) {
    await knex.schema.alterTable('emails', (table) => {
      table.dropForeign(['thread_id']);
      table.dropIndex(['thread_id'], 'idx_emails_thread_id');
      table.dropColumn('thread_id');
    });
  }

  if (await knex.schema.hasColumn('emails', 'category_key')) {
    await knex.schema.alterTable('emails', (table) => {
      table.dropColumn('category_key');
    });
  }

  if (await knex.schema.hasColumn('emails', 'provider_thread_id')) {
    await knex.schema.alterTable('emails', (table) => {
      table.dropColumn('provider_thread_id');
    });
  }

  if (await knex.schema.hasColumn('emails', 'snippet')) {
    await knex.schema.alterTable('emails', (table) => {
      table.dropColumn('snippet');
    });
  }

  if (await knex.schema.hasTable('email_provider_labels')) {
    await knex.schema.dropTable('email_provider_labels');
  }

  if (await knex.schema.hasTable('email_threads')) {
    await knex.schema.dropTable('email_threads');
  }
};
