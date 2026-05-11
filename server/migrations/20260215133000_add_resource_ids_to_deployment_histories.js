/**
 * Migration: add resource_ids to deployment_histories
 * Date: 2026-02-15 13:30:00
 * Description: Store selected deployment resources as JSON array IDs
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('deployment_histories');
    if (!hasTable) return;

    const hasResourceIds = await knex.schema.hasColumn('deployment_histories', 'resource_ids');
    if (!hasResourceIds) {
        await knex.schema.alterTable('deployment_histories', (table) => {
            table.json('resource_ids').nullable();
        });
    }

    // Backfill from legacy resources text when it contains JSON arrays.
    // Use direct assignment instead of CAST(... AS JSON) for MariaDB compatibility.
    await knex.raw(`
        UPDATE deployment_histories
        SET resource_ids = resources
        WHERE resource_ids IS NULL
          AND resources IS NOT NULL
          AND resources <> ''
          AND JSON_VALID(resources)
    `);
};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('deployment_histories');
    if (!hasTable) return;

    const hasResourceIds = await knex.schema.hasColumn('deployment_histories', 'resource_ids');
    if (hasResourceIds) {
        await knex.schema.alterTable('deployment_histories', (table) => {
            table.dropColumn('resource_ids');
        });
    }
};
