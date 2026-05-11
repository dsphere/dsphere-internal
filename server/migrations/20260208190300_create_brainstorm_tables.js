/**
 * Migration: Create Brainstorm Tables
 * Date: 2026-02-08 19:03:00
 * Description: Creates tables for brainstorm ideas and votes.
 */

export const up = async function (knex) {
    const hasIdeasTable = await knex.schema.hasTable('brainstorm_ideas');
    if (!hasIdeasTable) {
        await knex.schema.createTable('brainstorm_ideas', function (table) {
            table.string('id', 36).primary();
            table.string('title', 255).notNullable();
            table.text('description');
            table.integer('author_id').references('id').inTable('users').onDelete('SET NULL');
            table.string('author_name', 100);
            table.json('tags');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.index('author_id');
            table.index('created_at');
        });
    }

    const hasVotesTable = await knex.schema.hasTable('brainstorm_votes');
    if (!hasVotesTable) {
        await knex.schema.createTable('brainstorm_votes', function (table) {
            table.string('id', 36).primary();
            table.string('idea_id', 36).notNullable().references('id').inTable('brainstorm_ideas').onDelete('CASCADE');
            table.integer('voter_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
            table.timestamp('created_at').defaultTo(knex.fn.now());

            table.unique(['idea_id', 'voter_id']);
            table.index('idea_id');
            table.index('voter_id');
        });
    }
};

export const down = function (knex) {
    return knex.schema
        .dropTableIfExists('brainstorm_votes')
        .dropTableIfExists('brainstorm_ideas');
};
