export async function up(knex) {
    const hasObjectives = await knex.schema.hasTable('hr_okr_objectives');
    if (!hasObjectives) {
        await knex.schema.createTable('hr_okr_objectives', function (table) {
            table.string('id', 36).primary();
            table.string('title', 255).notNullable();
            table.text('description').nullable();
            table.enum('level', ['COMPANY', 'TEAM', 'MEMBER']).notNullable();
            table.string('parent_objective_id', 36).nullable()
                .references('id')
                .inTable('hr_okr_objectives')
                .onDelete('SET NULL');
            table.integer('owner_user_id').notNullable().references('id').inTable('users');
            table.string('team_id', 64).nullable();
            table.date('period_start').notNullable();
            table.date('period_end').notNullable();
            table.enum('status', ['Draft', 'Active', 'At Risk', 'Completed', 'Archived']).defaultTo('Draft');
            table.decimal('progress', 5, 2).notNullable().defaultTo(0);
            table.integer('created_by').nullable().references('id').inTable('users');
            table.timestamp('archived_at').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index(['level', 'status', 'period_start', 'period_end'], 'idx_hr_okr_obj_level_status_period');
            table.index(['owner_user_id', 'team_id'], 'idx_hr_okr_obj_owner_team');
            table.index(['parent_objective_id'], 'idx_hr_okr_obj_parent');
        });
    }

    const hasKeyResults = await knex.schema.hasTable('hr_okr_key_results');
    if (!hasKeyResults) {
        await knex.schema.createTable('hr_okr_key_results', function (table) {
            table.string('id', 36).primary();
            table.string('objective_id', 36).notNullable()
                .references('id')
                .inTable('hr_okr_objectives')
                .onDelete('CASCADE');
            table.string('title', 255).notNullable();
            table.text('description').nullable();
            table.string('unit', 32).notNullable().defaultTo('%');
            table.decimal('start_value', 14, 4).notNullable().defaultTo(0);
            table.decimal('current_value', 14, 4).notNullable().defaultTo(0);
            table.decimal('target_value', 14, 4).notNullable();
            table.decimal('weight', 8, 4).notNullable().defaultTo(1);
            table.enum('status', ['Not Started', 'On Track', 'At Risk', 'Completed']).defaultTo('Not Started');
            table.integer('confidence').nullable();
            table.integer('created_by').nullable().references('id').inTable('users');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index(['objective_id', 'status'], 'idx_hr_okr_kr_objective_status');
        });
    }
}

export async function down(knex) {
    await knex.schema.dropTableIfExists('hr_okr_key_results');
    await knex.schema.dropTableIfExists('hr_okr_objectives');
}
