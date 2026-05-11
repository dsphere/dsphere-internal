/**
 * 数影容量评估：配置表 + 评估模板种子（见 document-prd/modules/capacity-assessment/architecture.md）。
 * 三向同步：本文件 + init_v5.sql + prisma/schema.prisma
 */

export const up = async function (knex) {
  if (!(await knex.schema.hasTable('cap_resource_specs'))) {
    await knex.schema.createTable('cap_resource_specs', (table) => {
      table.bigIncrements('id').primary();
      table.string('code', 64).notNullable().unique();
      table.string('name', 255).notNullable();
      table.decimal('cpu_cores', 10, 2).nullable();
      table.decimal('memory_gb', 10, 2).nullable();
      table.decimal('storage_gb', 12, 2).nullable();
      table.boolean('is_default').notNullable().defaultTo(false);
      table.text('description').nullable();
      table.boolean('is_enabled').notNullable().defaultTo(true);
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
    });
  }

  if (!(await knex.schema.hasTable('cap_app_services'))) {
    await knex.schema.createTable('cap_app_services', (table) => {
      table.bigIncrements('id').primary();
      table.string('code', 128).notNullable().unique();
      table.string('display_name', 255).notNullable();
      table.string('category', 64).nullable();
      table.boolean('is_required').notNullable().defaultTo(true);
      table.boolean('allow_colocation').notNullable().defaultTo(false);
      table.integer('max_instances_per_host').notNullable().defaultTo(2);
      table.decimal('base_cpu', 10, 2).nullable();
      table.decimal('base_memory', 10, 2).nullable();
      table.decimal('base_storage', 12, 2).nullable();
      table.decimal('step_cpu', 10, 2).nullable();
      table.decimal('step_memory', 10, 2).nullable();
      table.decimal('step_storage', 12, 2).nullable();
      table.integer('step_per_users').notNullable().defaultTo(1000);
      table.decimal('instance_increment_per_step', 10, 4).notNullable().defaultTo(0);
      table.boolean('round_up').notNullable().defaultTo(true);
      table.boolean('is_enabled').notNullable().defaultTo(true);
      table.json('extra_config').nullable();
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
    });
  }

  if (!(await knex.schema.hasTable('cap_component_types'))) {
    await knex.schema.createTable('cap_component_types', (table) => {
      table.bigIncrements('id').primary();
      table.string('code', 64).notNullable().unique();
      table.string('name', 255).notNullable();
      table.string('category', 64).nullable();
      table.string('calc_mode', 16).notNullable();
      table.decimal('min_cpu', 10, 2).nullable();
      table.decimal('min_memory', 10, 2).nullable();
      table.decimal('min_storage', 12, 2).nullable();
      table.decimal('min_count', 10, 2).nullable();
      table.decimal('step_cpu', 10, 2).nullable();
      table.decimal('step_memory', 10, 2).nullable();
      table.decimal('step_storage', 12, 2).nullable();
      table.decimal('step_count', 10, 2).nullable();
      table.integer('step_per_users').nullable();
      table.boolean('round_up').notNullable().defaultTo(true);
      table.boolean('is_enabled').notNullable().defaultTo(true);
      table.json('extra_config').nullable();
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
    });
  }

  if (!(await knex.schema.hasTable('cap_condition_branches'))) {
    await knex.schema.createTable('cap_condition_branches', (table) => {
      table.bigIncrements('id').primary();
      table.string('code', 64).notNullable().unique();
      table.string('name', 255).notNullable();
      table.json('options').notNullable();
      table.string('default_option_key', 64).nullable();
      table.boolean('is_required').notNullable().defaultTo(true);
      table.boolean('is_enabled').notNullable().defaultTo(true);
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
    });
  }

  if (!(await knex.schema.hasTable('cap_calculation_rules'))) {
    await knex.schema.createTable('cap_calculation_rules', (table) => {
      table.bigIncrements('id').primary();
      table.string('name', 255).notNullable();
      table.bigInteger('condition_branch_id').unsigned().notNullable();
      table.string('branch_option_key', 64).notNullable();
      table.json('included_app_service_ids').nullable();
      table.json('included_component_ids').nullable();
      table.json('overrides').nullable();
      table.boolean('is_enabled').notNullable().defaultTo(true);
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
      table
        .foreign('condition_branch_id')
        .references('id')
        .inTable('cap_condition_branches')
        .onDelete('CASCADE');
      table.index(['condition_branch_id', 'branch_option_key'], 'idx_cap_calc_rules_branch');
    });
  }

  if (!(await knex.schema.hasTable('cap_evaluation_templates'))) {
    await knex.schema.createTable('cap_evaluation_templates', (table) => {
      table.bigIncrements('id').primary();
      table.string('code', 64).notNullable().unique();
      table.string('name', 255).notNullable();
      table.text('description').nullable();
      table.json('condition_order').notNullable();
      table.json('default_app_service_ids').nullable();
      table.json('default_component_ids').nullable();
      table.boolean('is_default').notNullable().defaultTo(false);
      table.boolean('is_enabled').notNullable().defaultTo(true);
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
    });
  }

  if (!(await knex.schema.hasTable('cap_config_versions'))) {
    await knex.schema.createTable('cap_config_versions', (table) => {
      table.bigIncrements('id').primary();
      table.integer('version_no').notNullable();
      table.json('snapshot').nullable();
      table.string('summary', 512).nullable();
      table.integer('created_by').nullable();
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.index('version_no');
      table.foreign('created_by').references('id').inTable('users').onDelete('SET NULL');
    });
  }

  const hasSeed = await knex('cap_evaluation_templates').where({ code: 'private_standard' }).first();
  if (!hasSeed) {
    await knex.raw(
      `INSERT INTO cap_evaluation_templates
        (code, name, description, condition_order, default_app_service_ids, default_component_ids, is_default, is_enabled, created_at, updated_at)
       VALUES (?, ?, ?, JSON_ARRAY(), JSON_ARRAY(), JSON_ARRAY(), ?, ?, NOW(), NOW())`,
      ['private_standard', '私有化部署标准模板', '初始种子：后续由配置管理与规则引擎扩展（PRD §4）。', 1, 1]
    );
  }
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists('cap_config_versions');
  await knex.schema.dropTableIfExists('cap_calculation_rules');
  await knex.schema.dropTableIfExists('cap_evaluation_templates');
  await knex.schema.dropTableIfExists('cap_condition_branches');
  await knex.schema.dropTableIfExists('cap_app_services');
  await knex.schema.dropTableIfExists('cap_component_types');
  await knex.schema.dropTableIfExists('cap_resource_specs');
};
