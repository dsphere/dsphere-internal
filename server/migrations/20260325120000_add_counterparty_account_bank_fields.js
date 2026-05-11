/**
 * Bank account detail: CNAPS (联行号), region (开户省市), branch (分支行).
 */

export async function up(knex) {
    const table = 'counterparty_accounts';
    if (await knex.schema.hasTable(table)) {
        const hasCnaps = await knex.schema.hasColumn(table, 'cnaps_code');
        if (!hasCnaps) {
            await knex.schema.table(table, (t) => {
                t.string('cnaps_code', 32).nullable();
                t.string('bank_region', 128).nullable();
                t.string('branch_name', 255).nullable();
            });
        }
    }
}

export async function down(knex) {
    const table = 'counterparty_accounts';
    if (await knex.schema.hasTable(table)) {
        const hasCnaps = await knex.schema.hasColumn(table, 'cnaps_code');
        if (hasCnaps) {
            await knex.schema.table(table, (t) => {
                t.dropColumn('cnaps_code');
                t.dropColumn('bank_region');
                t.dropColumn('branch_name');
            });
        }
    }
}
