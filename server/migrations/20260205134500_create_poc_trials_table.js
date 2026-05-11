/**
 * Migration: Create POC Trials Table
 * Date: 2026-02-05 13:45:00
 * Description: Creates poc_trials table to track proof-of-concept trial records for sales projects
 */

export async function up(knex) {
    if (!(await knex.schema.hasTable('poc_trials'))) {
        return knex.schema.createTable('poc_trials', function (table) {
            table.increments('id').primary();
            table.integer('project_id').notNullable();
            table.enum('stage', [
                'Product Introduction',
                'User Onboarding',
                'Deployment',
                'Evaluation Review',
                'Commercial Discussion'
            ]).notNullable();
            table.date('date').nullable();
            table.json('members').nullable().comment('Array of user IDs assigned to this POC trial stage');
            table.text('comments', 'longtext').nullable().comment('Rich text editor content for detailed notes');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            // Foreign key to projects table
            table.foreign('project_id').references('id').inTable('projects').onDelete('CASCADE');

            // Indexes
            table.index('project_id', 'idx_poc_trials_project_id');
            table.index('stage', 'idx_poc_trials_stage');
            table.index('date', 'idx_poc_trials_date');
        });
    }
};

export async function down(knex) {
    return knex.schema.dropTableIfExists('poc_trials');
};
