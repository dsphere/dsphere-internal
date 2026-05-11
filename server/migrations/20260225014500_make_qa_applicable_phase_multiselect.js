export const up = async (knex) => {
    const hasTable = await knex.schema.hasTable('qa_test_cases');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('qa_test_cases', 'applicable_phase');
    if (!hasColumn) return;

    // Drop index on old VARCHAR column before converting to TEXT payload.
    try {
        await knex.raw('ALTER TABLE qa_test_cases DROP INDEX idx_qa_test_cases_applicable_phase');
    } catch {}

    const [rows] = await knex.raw('SELECT id, applicable_phase FROM qa_test_cases WHERE applicable_phase IS NOT NULL');
    for (const row of rows || []) {
        const raw = String(row.applicable_phase || '').trim();
        if (!raw) continue;
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) continue;
        } catch {}
        await knex('qa_test_cases')
            .where({ id: row.id })
            .update({ applicable_phase: JSON.stringify([raw]) });
    }

    await knex.raw('ALTER TABLE qa_test_cases MODIFY COLUMN applicable_phase TEXT NULL');
};

export const down = async (knex) => {
    const hasTable = await knex.schema.hasTable('qa_test_cases');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('qa_test_cases', 'applicable_phase');
    if (!hasColumn) return;

    const [rows] = await knex.raw('SELECT id, applicable_phase FROM qa_test_cases WHERE applicable_phase IS NOT NULL');
    for (const row of rows || []) {
        const raw = String(row.applicable_phase || '').trim();
        if (!raw) continue;
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                await knex('qa_test_cases')
                    .where({ id: row.id })
                    .update({ applicable_phase: String(parsed[0] || '') || null });
            }
        } catch {}
    }

    await knex.raw('ALTER TABLE qa_test_cases MODIFY COLUMN applicable_phase VARCHAR(50) NULL DEFAULT NULL');
    try {
        await knex.raw('ALTER TABLE qa_test_cases ADD INDEX idx_qa_test_cases_applicable_phase (applicable_phase)');
    } catch {}
};
