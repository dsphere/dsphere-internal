/**
 * Migration: create cli memory tables
 * Date: 2026-03-13 10:30:00
 * Description: Add global DSphere CLI interaction memory storage and sync state.
 */

export const up = async function (knex) {
    const hasItems = await knex.schema.hasTable('cli_memory_items');
    if (!hasItems) {
        await knex.schema.createTable('cli_memory_items', (table) => {
            table.bigIncrements('id').primary();
            table.string('interaction_id', 64).notNullable().unique('uq_cli_memory_interaction');
            table.string('workspace_id', 128).notNullable();
            table.integer('user_id').nullable();
            table.string('caller_type', 32).notNullable().defaultTo('human_cli');
            table.string('caller_id', 128).nullable();
            table.string('source_channel', 32).notNullable().defaultTo('terminal');
            table.string('command_name', 128).notNullable();
            table.string('category', 64).notNullable();
            table.string('session_id', 64).nullable();
            table.string('task_id', 64).nullable();
            table.string('job_id', 64).nullable();
            table.string('goal_key', 191).nullable();
            table.string('intent_key', 191).nullable();
            table.string('host', 255).nullable();
            table.string('capability', 64).nullable();
            table.string('status', 32).notNullable().defaultTo('started');
            table.integer('latency_ms').nullable();
            table.string('request_hash', 64).nullable();
            table.string('response_hash', 64).nullable();
            table.string('error_code', 64).nullable();
            table.string('privacy_class', 32).notNullable().defaultTo('internal');
            table.string('redaction_version', 32).notNullable().defaultTo('v1');
            table.decimal('quality_score', 5, 2).nullable();
            table.decimal('importance_score', 5, 2).nullable();
            table.integer('token_in').nullable();
            table.integer('token_out').nullable();
            table.integer('schema_version').notNullable().defaultTo(1);
            table.json('payload_json').notNullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.timestamp('expires_at').nullable();

            table.index(['workspace_id', 'command_name', 'created_at'], 'idx_workspace_command_time');
            table.index(['workspace_id', 'category', 'created_at'], 'idx_workspace_category_time');
            table.index(['session_id', 'created_at'], 'idx_session_time');
            table.index(['task_id', 'created_at'], 'idx_task_time');
            table.index(['job_id', 'created_at'], 'idx_job_time');
            table.index(['goal_key', 'status', 'created_at'], 'idx_goal_status_time');
            table.index(['caller_type', 'created_at'], 'idx_caller_time');
            table.index(['source_channel', 'status', 'created_at'], 'idx_source_result_time');
            table.index(['expires_at'], 'idx_expiry');
            table.foreign('user_id').references('users.id').onDelete('SET NULL');
        });
    }

    const hasDetails = await knex.schema.hasTable('cli_memory_category_details');
    if (!hasDetails) {
        await knex.schema.createTable('cli_memory_category_details', (table) => {
            table.bigIncrements('id').primary();
            table.bigInteger('memory_item_id').unsigned().notNullable().unique('uq_memory_item_detail');
            table.string('model_provider', 64).nullable();
            table.string('model_name', 128).nullable();
            table.string('conversation_thread_id', 64).nullable();
            table.integer('step_count').nullable();
            table.string('completion_reason', 128).nullable();
            table.string('state_transition', 64).nullable();
            table.string('config_domain', 64).nullable();
            table.string('config_key', 128).nullable();
            table.string('event_type', 64).nullable();
            table.string('feedback_type', 64).nullable();
            table.decimal('score_delta', 5, 2).nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());

            table.index(['conversation_thread_id', 'created_at'], 'idx_thread_time');
            table.index(['config_domain', 'config_key', 'created_at'], 'idx_config_key_time');
            table.index(['event_type', 'created_at'], 'idx_event_type_time');
            table.foreign('memory_item_id').references('cli_memory_items.id').onDelete('CASCADE');
        });
    }

    const hasEmbeddings = await knex.schema.hasTable('cli_memory_embeddings');
    if (!hasEmbeddings) {
        await knex.schema.createTable('cli_memory_embeddings', (table) => {
            table.bigIncrements('id').primary();
            table.bigInteger('memory_item_id').unsigned().notNullable();
            table.string('workspace_id', 128).notNullable();
            table.string('embedding_model', 128).notNullable();
            table.string('embedding_version', 64).notNullable();
            table.string('vector_ref', 255).notNullable();
            table.string('indexed_text_hash', 64).notNullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());

            table.unique(['memory_item_id', 'embedding_model', 'embedding_version'], 'uq_memory_embedding');
            table.index(['workspace_id', 'embedding_model'], 'idx_workspace_model');
            table.index(['vector_ref'], 'idx_vector_ref');
            table.foreign('memory_item_id').references('cli_memory_items.id').onDelete('CASCADE');
        });
    }

    const hasLinks = await knex.schema.hasTable('cli_memory_links');
    if (!hasLinks) {
        await knex.schema.createTable('cli_memory_links', (table) => {
            table.bigIncrements('id').primary();
            table.bigInteger('src_memory_item_id').unsigned().notNullable();
            table.bigInteger('dst_memory_item_id').unsigned().notNullable();
            table.string('link_type', 32).notNullable();
            table.decimal('weight', 5, 2).notNullable().defaultTo(1.0);
            table.timestamp('created_at').defaultTo(knex.fn.now());

            table.unique(['src_memory_item_id', 'dst_memory_item_id', 'link_type'], 'uq_memory_link');
            table.index(['dst_memory_item_id', 'link_type'], 'idx_dst_link');
            table.foreign('src_memory_item_id').references('cli_memory_items.id').onDelete('CASCADE');
            table.foreign('dst_memory_item_id').references('cli_memory_items.id').onDelete('CASCADE');
        });
    }

    const hasSyncState = await knex.schema.hasTable('cli_memory_sync_state');
    if (!hasSyncState) {
        await knex.schema.createTable('cli_memory_sync_state', (table) => {
            table.bigIncrements('id').primary();
            table.string('workspace_id', 128).notNullable();
            table.string('caller_id', 128).nullable();
            table.string('sync_scope', 64).notNullable().defaultTo('global');
            table.bigInteger('last_ack_sequence').notNullable().defaultTo(0);
            table.string('last_ack_interaction_id', 64).nullable();
            table.timestamp('last_sync_at').nullable();
            table.string('status', 32).notNullable().defaultTo('idle');
            table.string('error_message', 512).nullable();
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.unique(['workspace_id', 'caller_id', 'sync_scope'], 'uq_workspace_caller_scope');
            table.index(['status', 'updated_at'], 'idx_status_updated');
        });
    }
};

export const down = async function (knex) {
    await knex.schema.dropTableIfExists('cli_memory_sync_state');
    await knex.schema.dropTableIfExists('cli_memory_links');
    await knex.schema.dropTableIfExists('cli_memory_embeddings');
    await knex.schema.dropTableIfExists('cli_memory_category_details');
    await knex.schema.dropTableIfExists('cli_memory_items');
};
