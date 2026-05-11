export async function up(knex) {
    await knex.raw(`
        ALTER TABLE project_delivery_phase
        ADD COLUMN \`maintenance_entered_at\` datetime DEFAULT NULL AFTER \`prod_updated_at\`,
        ADD COLUMN \`maintenance_updated_at\` datetime DEFAULT NULL AFTER \`maintenance_entered_at\`
    `);
}

export async function down(knex) {
    await knex.raw(`
        ALTER TABLE project_delivery_phase
        DROP COLUMN \`maintenance_entered_at\`,
        DROP COLUMN \`maintenance_updated_at\`
    `);
}
