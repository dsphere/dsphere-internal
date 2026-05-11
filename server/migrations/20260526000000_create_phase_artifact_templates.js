// server/migrations/20260526000000_create_phase_artifact_templates.js

export const up = async function (knex) {
  // 1.1 富文本模板表
  await knex.schema.createTable('project_delivery_phase_rich_text_templates', (table) => {
    table.increments('id').primary();
    table.string('tenant_id', 36).nullable();
    table.string('stage', 20).notNullable();
    table.integer('sort_order').notNullable().defaultTo(0);
    table.string('title', 512).notNullable();
    table.boolean('is_required').notNullable().defaultTo(true);
    table.text('placeholder').nullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.unique(['tenant_id', 'stage', 'title'], 'uq_rich_text_template_tenant_stage_title');
    table.unique(['tenant_id', 'stage', 'sort_order'], 'uq_rich_text_template_tenant_stage_sort');
    table.index(['stage', 'sort_order'], 'idx_rich_text_template_stage_order');
    table.index(['tenant_id'], 'idx_rich_text_template_tenant');
  });

  // 1.2 文档模板表
  await knex.schema.createTable('project_delivery_phase_document_templates', (table) => {
    table.increments('id').primary();
    table.string('tenant_id', 36).nullable();
    table.string('stage', 20).notNullable();
    table.integer('sort_order').notNullable().defaultTo(0);
    table.string('title', 512).notNullable();
    table.boolean('is_required').notNullable().defaultTo(true);
    table.string('allowed_extensions', 256).notNullable().defaultTo('pdf,docx,xlsx,md');
    table.integer('max_file_count').notNullable().defaultTo(10);
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.unique(['tenant_id', 'stage', 'title'], 'uq_doc_template_tenant_stage_title');
    table.unique(['tenant_id', 'stage', 'sort_order'], 'uq_doc_template_tenant_stage_sort');
    table.index(['stage', 'sort_order'], 'idx_doc_template_stage_order');
    table.index(['tenant_id'], 'idx_doc_template_tenant');
  });

  // 1.3 扩展 project_delivery_phase_outputs
  const hasOutputsTemplateId = await knex.schema.hasColumn('project_delivery_phase_outputs', 'template_id');
  if (!hasOutputsTemplateId) {
    await knex.schema.alterTable('project_delivery_phase_outputs', (table) => {
      table.integer('template_id').unsigned().nullable().after('output_key');
      table.boolean('is_from_template').notNullable().defaultTo(false).after('template_id');
      table.boolean('is_system').notNullable().defaultTo(false).after('is_from_template');
    });
  }

  // 1.4 扩展 project_delivery_phase_attachments
  const hasAttachmentsTemplateId = await knex.schema.hasColumn('project_delivery_phase_attachments', 'template_id');
  if (!hasAttachmentsTemplateId) {
    await knex.schema.alterTable('project_delivery_phase_attachments', (table) => {
      table.integer('template_id').unsigned().nullable().after('stage');
      table.boolean('is_from_template').notNullable().defaultTo(false).after('template_id');
    });
  }
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists('project_delivery_phase_rich_text_templates');
  await knex.schema.dropTableIfExists('project_delivery_phase_document_templates');

  if (await knex.schema.hasColumn('project_delivery_phase_outputs', 'is_system')) {
    await knex.schema.alterTable('project_delivery_phase_outputs', (table) => {
      table.dropColumn('is_system');
      table.dropColumn('is_from_template');
      table.dropColumn('template_id');
    });
  }

  if (await knex.schema.hasColumn('project_delivery_phase_attachments', 'is_from_template')) {
    await knex.schema.alterTable('project_delivery_phase_attachments', (table) => {
      table.dropColumn('is_from_template');
      table.dropColumn('template_id');
    });
  }
};
