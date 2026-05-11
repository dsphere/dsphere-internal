/**
 * Migration: Backfill tenant_id for ticket_feishu_groups
 *
 * ticket_feishu_groups.tenant_id was added as nullable in a prior migration
 * but was never populated on insert (historical bug).
 * This migration restores correct tenant_id by joining with the parent tickets table.
 *
 * Safe to re-run: only updates rows where tenant_id IS NULL.
 */

const BATCH_SIZE = 500;

export const up = async function up(knex) {
    const result = await knex.raw(`
        SELECT COUNT(*) as total,
               SUM(CASE WHEN tfg.tenant_id IS NULL THEN 1 ELSE 0 END) as null_count
        FROM ticket_feishu_groups tfg
        JOIN tickets t ON t.id = tfg.ticket_id
    `);
    const { total, null_count: nullCount } = result[0][0];
    console.log(`[migrate] ticket_feishu_groups: ${total} total, ${nullCount} need backfill`);

    if (Number(nullCount) === 0) {
        console.log('[migrate] No NULL tenant_id records to backfill, skipping');
        return;
    }

    // Batch update to avoid long locks on large tables
    let totalUpdated = 0;
    while (true) {
        const updated = await knex.raw(`
            UPDATE ticket_feishu_groups
            SET tenant_id = (
                SELECT t.tenant_id FROM tickets t WHERE t.id = ticket_feishu_groups.ticket_id
            )
            WHERE tenant_id IS NULL
              AND EXISTS (
                  SELECT 1 FROM tickets t WHERE t.id = ticket_feishu_groups.ticket_id AND t.tenant_id IS NOT NULL
              )
            LIMIT ?
        `, [BATCH_SIZE]);

        const rowsUpdated = updated[0].affectedRows;
        if (rowsUpdated === 0) break;
        totalUpdated += rowsUpdated;
        console.log(`[migrate] Backfilled batch: ${rowsUpdated} rows (total: ${totalUpdated})`);
    }

    // Verify
    const remaining = await knex.raw(`
        SELECT COUNT(*) as remaining
        FROM ticket_feishu_groups
        WHERE tenant_id IS NULL
    `);
    console.log(`[migrate] Backfill complete. Remaining NULL tenant_id rows: ${remaining[0][0].remaining}`);
};

export const down = async function down(_knex) {
    // No down — backfill only restores existing data, no structural change
    console.log('[migrate] down: no-op (backfill does not alter schema)');
};
