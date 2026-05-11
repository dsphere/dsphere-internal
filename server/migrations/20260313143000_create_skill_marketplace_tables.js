/**
 * Migration: create skill marketplace tables
 * Date: 2026-03-13 14:30:00
 * Description: Persist skill marketplace metadata and user install state in MySQL.
 */

export const up = async function (knex) {
    const hasSkills = await knex.schema.hasTable('skill_marketplace_skills');
    if (!hasSkills) {
        await knex.schema.createTable('skill_marketplace_skills', (table) => {
            table.string('id', 36).primary();
            table.string('name', 255).notNullable();
            table.text('description').nullable();
            table.string('version', 64).notNullable().defaultTo('1.0.0');
            table.json('tags_json').nullable();
            table.json('runtime_skill_ids_json').notNullable();
            table.json('manifest_json').nullable();
            table.string('package_file_name', 255).notNullable();
            table.string('package_path', 1024).notNullable();
            table.string('package_url', 2048).notNullable();
            table.string('storage_type', 16).notNullable().defaultTo('oss');
            table.integer('created_by').notNullable();
            table.integer('updated_by').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.index(['name'], 'idx_skill_marketplace_skills_name');
            table.index(['created_by'], 'idx_skill_marketplace_skills_created_by');
            table.index(['updated_at'], 'idx_skill_marketplace_skills_updated_at');
            table.foreign('created_by').references('users.id').onDelete('CASCADE');
            table.foreign('updated_by').references('users.id').onDelete('SET NULL');
        });
    }

    const hasInstalls = await knex.schema.hasTable('skill_marketplace_user_installs');
    if (!hasInstalls) {
        await knex.schema.createTable('skill_marketplace_user_installs', (table) => {
            table.bigIncrements('id').primary();
            table.integer('user_id').notNullable();
            table.string('skill_id', 36).notNullable();
            table.timestamp('installed_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.unique(['user_id', 'skill_id'], 'uq_skill_marketplace_user_install');
            table.index(['skill_id'], 'idx_skill_marketplace_user_installs_skill_id');
            table.index(['updated_at'], 'idx_skill_marketplace_user_installs_updated_at');
            table.foreign('user_id').references('users.id').onDelete('CASCADE');
            table.foreign('skill_id').references('skill_marketplace_skills.id').onDelete('CASCADE');
        });
    }
};

export const down = async function (knex) {
    await knex.schema.dropTableIfExists('skill_marketplace_user_installs');
    await knex.schema.dropTableIfExists('skill_marketplace_skills');
};
