/**
 * Migration: create deployment checklist tables (product-line scoped)
 * - deployment_resource_types: product-line-level resource type master
 * - deployment_checklists: multiple checklists per product line (name, internal_remark, rich text blocks)
 * - deployment_checklist_resources: resources per checklist per type (richtext, required/optional, sort)
 * Three-way sync: migrations + init_v5.sql + Prisma.
 */
export const up = async function (knex) {
  if (!(await knex.schema.hasTable('deployment_resource_types'))) {
    await knex.schema.createTable('deployment_resource_types', (table) => {
      table.increments('id').primary();
      table.string('product_line_id', 36).notNullable();
      table.integer('sort_order').notNullable().defaultTo(0);
      table.string('name', 255).notNullable();
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
      table.foreign('product_line_id').references('id').inTable('product_lines').onDelete('CASCADE');
      table.index('product_line_id');
    });
  }

  if (!(await knex.schema.hasTable('deployment_checklists'))) {
    await knex.schema.createTable('deployment_checklists', (table) => {
      table.increments('id').primary();
      table.string('product_line_id', 36).notNullable();
      table.string('name', 255).notNullable();
      table.text('internal_remark');
      table.text('topology_richtext');
      table.string('topology_image_url', 500);
      table.text('server_os_richtext');
      table.text('desktop_os_richtext');
      table.text('deployment_methods_richtext');
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
      table.foreign('product_line_id').references('id').inTable('product_lines').onDelete('CASCADE');
      table.index('product_line_id');
    });
  }

  if (!(await knex.schema.hasTable('deployment_checklist_resources'))) {
    await knex.schema.createTable('deployment_checklist_resources', (table) => {
      table.increments('id').primary();
      table.integer('checklist_id').unsigned().notNullable();
      table.integer('resource_type_id').unsigned().notNullable();
      table.integer('sort_order').notNullable().defaultTo(0);
      table.text('content_richtext');
      table.string('required_type', 20).notNullable().defaultTo('Required');
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
      table.foreign('checklist_id').references('id').inTable('deployment_checklists').onDelete('CASCADE');
      table.foreign('resource_type_id').references('id').inTable('deployment_resource_types').onDelete('RESTRICT');
      table.index('checklist_id');
      table.index('resource_type_id');
      table.index(['checklist_id', 'resource_type_id', 'sort_order'], 'dcl_res_checklist_type_sort');
    });
  }
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists('deployment_checklist_resources');
  await knex.schema.dropTableIfExists('deployment_checklists');
  await knex.schema.dropTableIfExists('deployment_resource_types');
};
