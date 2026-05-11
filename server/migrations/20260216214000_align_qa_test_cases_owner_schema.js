/**
 * Align qa_test_cases schema with simplified QA form:
 * - remove status, priority, target_date, executed_at, result_summary
 * - rename assigned_to -> owner_id
 */
export async function up(knex) {
    const exists = await knex.schema.hasTable('qa_test_cases');
    if (!exists) return;

    const hasAssignedTo = await knex.schema.hasColumn('qa_test_cases', 'assigned_to');
    const hasOwnerId = await knex.schema.hasColumn('qa_test_cases', 'owner_id');

    await knex.schema.alterTable('qa_test_cases', (table) => {
        if (!hasOwnerId) table.integer('owner_id').nullable();
    });

    if (hasAssignedTo) {
        await knex.raw(`
            UPDATE qa_test_cases
            SET owner_id = assigned_to
            WHERE owner_id IS NULL
        `);
    }

    const hasStatus = await knex.schema.hasColumn('qa_test_cases', 'status');
    const hasPriority = await knex.schema.hasColumn('qa_test_cases', 'priority');
    const hasTargetDate = await knex.schema.hasColumn('qa_test_cases', 'target_date');
    const hasExecutedAt = await knex.schema.hasColumn('qa_test_cases', 'executed_at');
    const hasResultSummary = await knex.schema.hasColumn('qa_test_cases', 'result_summary');

    await knex.schema.alterTable('qa_test_cases', (table) => {
        if (hasAssignedTo) table.dropColumn('assigned_to');
        if (hasStatus) table.dropColumn('status');
        if (hasPriority) table.dropColumn('priority');
        if (hasTargetDate) table.dropColumn('target_date');
        if (hasExecutedAt) table.dropColumn('executed_at');
        if (hasResultSummary) table.dropColumn('result_summary');
    });

    try {
        await knex.raw('ALTER TABLE qa_test_cases DROP INDEX idx_qa_test_cases_assigned_to');
    } catch {}
    try {
        await knex.raw('ALTER TABLE qa_test_cases DROP INDEX idx_qa_test_cases_status');
    } catch {}
    try {
        await knex.raw('ALTER TABLE qa_test_cases DROP INDEX idx_qa_test_cases_priority');
    } catch {}

    try {
        await knex.raw('ALTER TABLE qa_test_cases ADD INDEX idx_qa_test_cases_owner_id (owner_id)');
    } catch {}
    try {
        await knex.raw(`
            ALTER TABLE qa_test_cases
            ADD CONSTRAINT qa_test_cases_ibfk_2
            FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL
        `);
    } catch {}
}

export async function down(knex) {
    const exists = await knex.schema.hasTable('qa_test_cases');
    if (!exists) return;

    const hasOwnerId = await knex.schema.hasColumn('qa_test_cases', 'owner_id');
    const hasAssignedTo = await knex.schema.hasColumn('qa_test_cases', 'assigned_to');

    await knex.schema.alterTable('qa_test_cases', (table) => {
        if (!hasAssignedTo) table.integer('assigned_to').nullable();
        if (!(knex.client.config.client || '').includes('sqlite')) {
            table.string('status', 50).defaultTo('Draft');
            table.string('priority', 20).defaultTo('Medium');
        }
        table.date('target_date').nullable();
        table.timestamp('executed_at').nullable();
        table.text('result_summary').nullable();
    });

    if (hasOwnerId) {
        await knex.raw(`
            UPDATE qa_test_cases
            SET assigned_to = owner_id
            WHERE assigned_to IS NULL
        `);
    }

    await knex.schema.alterTable('qa_test_cases', (table) => {
        if (hasOwnerId) table.dropColumn('owner_id');
    });

    try {
        await knex.raw('ALTER TABLE qa_test_cases ADD INDEX idx_qa_test_cases_assigned_to (assigned_to)');
    } catch {}
    try {
        await knex.raw('ALTER TABLE qa_test_cases ADD INDEX idx_qa_test_cases_status (status)');
    } catch {}
    try {
        await knex.raw('ALTER TABLE qa_test_cases ADD INDEX idx_qa_test_cases_priority (priority)');
    } catch {}
}
