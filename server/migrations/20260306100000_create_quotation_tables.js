/**
 * Create quotation management tables: delivery modes, selling units, function items,
 * amount rules, tier rules, templates, quotations, lines, function selections.
 * Three-way sync: migrations + init_v5.sql + Prisma.
 * Idempotent: creates each table only if it does not exist (safe re-run after partial failure).
 */
export const up = async function (knex) {
    if (!(await knex.schema.hasTable('quotation_delivery_modes'))) {
    await knex.schema.createTable('quotation_delivery_modes', (table) => {
        table.increments('id').primary();
        table.string('code', 50).notNullable().unique();
        table.string('name', 255).notNullable();
        table.integer('sort_order').defaultTo(0);
        table.boolean('is_active').defaultTo(true);
        table.text('remark');
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());
        table.index('is_active');
    });
    }

    if (!(await knex.schema.hasTable('quotation_selling_units'))) {
    await knex.schema.createTable('quotation_selling_units', (table) => {
        table.increments('id').primary();
        table.string('name', 255).notNullable();
        table.string('unit_symbol', 50);
        table.boolean('is_active').defaultTo(true);
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());
        table.index('is_active');
    });
    }

    if (!(await knex.schema.hasTable('quotation_amount_rules'))) {
    await knex.schema.createTable('quotation_amount_rules', (table) => {
        table.increments('id').primary();
        table.string('code', 50).notNullable().unique();
        table.string('name', 255).notNullable();
        table.string('rule_type', 30).notNullable();
        table.json('config');
        table.boolean('is_builtin').defaultTo(false);
        table.integer('sort_order').defaultTo(0);
        table.boolean('is_active').defaultTo(true);
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());
        table.index('rule_type');
    });
    }

    if (!(await knex.schema.hasTable('quotation_function_items'))) {
    await knex.schema.createTable('quotation_function_items', (table) => {
        table.increments('id').primary();
        table.integer('delivery_mode_id').unsigned().notNullable();
        table.string('resource_version_id', 36).notNullable();
        table.string('product_line_id', 36);
        table.string('name', 255).notNullable();
        table.text('description');
        table.integer('sort_order').defaultTo(0);
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());
        table.foreign('delivery_mode_id').references('id').inTable('quotation_delivery_modes').onDelete('CASCADE');
        table.foreign('resource_version_id').references('id').inTable('license_resource_versions').onDelete('RESTRICT');
        table.index('delivery_mode_id');
        table.index('resource_version_id');
    });
    }

    if (!(await knex.schema.hasTable('quotation_function_item_resources'))) {
    await knex.schema.createTable('quotation_function_item_resources', (table) => {
        table.increments('id').primary();
        table.integer('function_item_id').unsigned().notNullable();
        table.string('resource_type', 20).notNullable();
        table.string('resource_id', 255).notNullable();
        table.integer('sort_order').defaultTo(0);
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.foreign('function_item_id').references('id').inTable('quotation_function_items').onDelete('CASCADE');
        table.unique(['function_item_id', 'resource_type', 'resource_id'], 'qotn_fi_res_uniq');
        table.index('function_item_id');
    });
    }

    if (!(await knex.schema.hasTable('quotation_tier_rules'))) {
    await knex.schema.createTable('quotation_tier_rules', (table) => {
        table.increments('id').primary();
        table.integer('rule_id').unsigned().notNullable();
        table.integer('min_count').notNullable();
        table.integer('max_count');
        table.decimal('unit_price', 15, 4);
        table.decimal('discount_rate', 5, 4);
        table.integer('sort_order').defaultTo(0);
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());
        table.foreign('rule_id').references('id').inTable('quotation_amount_rules').onDelete('CASCADE');
        table.index('rule_id');
    });
    }

    if (!(await knex.schema.hasTable('quotation_templates'))) {
    await knex.schema.createTable('quotation_templates', (table) => {
        table.increments('id').primary();
        table.string('name', 255).notNullable();
        table.integer('delivery_mode_id').unsigned().notNullable();
        table.integer('tiered_rule_id').unsigned();
        table.text('remark');
        table.integer('sort_order').defaultTo(0);
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());
        table.foreign('delivery_mode_id').references('id').inTable('quotation_delivery_modes').onDelete('CASCADE');
        table.foreign('tiered_rule_id').references('id').inTable('quotation_amount_rules').onDelete('SET NULL');
        table.index('delivery_mode_id');
    });
    }

    if (!(await knex.schema.hasTable('quotation_template_lines'))) {
    await knex.schema.createTable('quotation_template_lines', (table) => {
        table.increments('id').primary();
        table.integer('template_id').unsigned().notNullable();
        table.integer('function_item_id').unsigned().notNullable();
        table.integer('selling_unit_id').unsigned().notNullable();
        table.decimal('default_quantity', 15, 4).defaultTo(0);
        table.decimal('unit_price', 15, 4).notNullable();
        table.integer('sort_order').defaultTo(0);
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());
        table.foreign('template_id').references('id').inTable('quotation_templates').onDelete('CASCADE');
        table.foreign('function_item_id').references('id').inTable('quotation_function_items').onDelete('RESTRICT');
        table.foreign('selling_unit_id').references('id').inTable('quotation_selling_units').onDelete('RESTRICT');
        table.index('template_id');
    });
    }

    if (!(await knex.schema.hasTable('quotations'))) {
    await knex.schema.createTable('quotations', (table) => {
        table.increments('id').primary();
        table.integer('customer_id').notNullable(); // signed to match customers.id (legacy schema)
        table.integer('delivery_mode_id').unsigned().notNullable();
        table.integer('template_id').unsigned().notNullable();
        table.string('status', 20).notNullable().defaultTo('draft');
        table.integer('head_count');
        table.decimal('total_before_discount', 15, 2);
        table.decimal('total_discount_rate', 5, 4);
        table.decimal('total_amount', 15, 2);
        table.integer('created_by').unsigned();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());
        table.foreign('customer_id').references('id').inTable('customers').onDelete('RESTRICT');
        table.foreign('delivery_mode_id').references('id').inTable('quotation_delivery_modes').onDelete('RESTRICT');
        table.foreign('template_id').references('id').inTable('quotation_templates').onDelete('RESTRICT');
        table.index('customer_id');
        table.index('delivery_mode_id');
        table.index('status');
        table.index('created_at');
    });
    } else {
        // Fix existing table: customers.id is signed INT, ensure customer_id matches
        await knex.schema.alterTable('quotations', (table) => {
            table.integer('customer_id').notNullable().alter();
        });
        try {
            await knex.schema.alterTable('quotations', (table) => {
                table.foreign('customer_id').references('id').inTable('customers').onDelete('RESTRICT');
            });
        } catch (e) {
            if (!/Duplicate|already exists/i.test(e.message)) throw e;
        }
    }

    if (!(await knex.schema.hasTable('quotation_lines'))) {
    await knex.schema.createTable('quotation_lines', (table) => {
        table.increments('id').primary();
        table.integer('quotation_id').unsigned().notNullable();
        table.integer('function_item_id').unsigned().notNullable();
        table.integer('selling_unit_id').unsigned().notNullable();
        table.decimal('quantity', 15, 4).notNullable();
        table.decimal('unit_price', 15, 4).notNullable();
        table.decimal('line_total_before_discount', 15, 2);
        table.decimal('line_discount_rate', 5, 4);
        table.decimal('line_total', 15, 2).notNullable();
        table.integer('sort_order').defaultTo(0);
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());
        table.foreign('quotation_id').references('id').inTable('quotations').onDelete('CASCADE');
        table.foreign('function_item_id').references('id').inTable('quotation_function_items').onDelete('RESTRICT');
        table.foreign('selling_unit_id').references('id').inTable('quotation_selling_units').onDelete('RESTRICT');
        table.index('quotation_id');
    });
    }

    if (!(await knex.schema.hasTable('quotation_function_selections'))) {
    await knex.schema.createTable('quotation_function_selections', (table) => {
        table.increments('id').primary();
        table.integer('quotation_id').unsigned().notNullable();
        table.integer('function_item_id').unsigned().notNullable();
        table.boolean('selected').defaultTo(true);
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());
        table.foreign('quotation_id').references('id').inTable('quotations').onDelete('CASCADE');
        table.foreign('function_item_id').references('id').inTable('quotation_function_items').onDelete('CASCADE');
        table.unique(['quotation_id', 'function_item_id'], 'qotn_func_sel_uniq');
        table.index('quotation_id');
    });
    }

    // Seed built-in amount rules (idempotent; only if table exists)
    if (await knex.schema.hasTable('quotation_amount_rules')) {
        const existing = await knex('quotation_amount_rules').whereIn('code', ['tiered', 'line_discount', 'total_discount']).select('code');
        const existingCodes = new Set((existing || []).map((r) => r.code));
        const toInsert = [
            { code: 'tiered', name: '阶梯价格', rule_type: 'tiered', config: JSON.stringify({}), is_builtin: true, sort_order: 0 },
            { code: 'line_discount', name: '条目折扣', rule_type: 'line_discount', config: JSON.stringify({ defaultRate: 1 }), is_builtin: true, sort_order: 1 },
            { code: 'total_discount', name: '总价折扣', rule_type: 'total_discount', config: JSON.stringify({ defaultRate: 1 }), is_builtin: true, sort_order: 2 }
        ].filter((r) => !existingCodes.has(r.code));
        if (toInsert.length) {
            await knex('quotation_amount_rules').insert(toInsert);
        }
    }
};

export const down = async function (knex) {
    await knex.schema.dropTableIfExists('quotation_function_selections');
    await knex.schema.dropTableIfExists('quotation_lines');
    await knex.schema.dropTableIfExists('quotations');
    await knex.schema.dropTableIfExists('quotation_template_lines');
    await knex.schema.dropTableIfExists('quotation_templates');
    await knex.schema.dropTableIfExists('quotation_tier_rules');
    await knex.schema.dropTableIfExists('quotation_function_item_resources');
    await knex.schema.dropTableIfExists('quotation_function_items');
    await knex.schema.dropTableIfExists('quotation_amount_rules');
    await knex.schema.dropTableIfExists('quotation_selling_units');
    await knex.schema.dropTableIfExists('quotation_delivery_modes');
};
