/**
 * Add qa_module_name and qa_module_path as snapshot columns to qa_test_case_archive_items.
 * These store module information at archive time so it doesn't change when modules are modified.
 */

export const up = async function (knex) {
    await knex.schema.alterTable('qa_test_case_archive_items', (table) => {
        table.string('qa_module_name', 255).nullable();
        table.string('qa_module_path', 1000).nullable();
    });

    const rows = await knex.raw(
        `SELECT ai.id AS item_id, ai.qa_module_id
         FROM qa_test_case_archive_items ai
         WHERE ai.qa_module_id IS NOT NULL`
    );
    const items = rows[0] || rows;
    if (items.length > 0) {
        const moduleIds = [...new Set(items.map(r => r.qa_module_id))];
        const placehodlers = moduleIds.map(() => '?').join(',');
        const [allMods] = await knex.raw(
            `SELECT id, name, parent_id, product_line_id FROM qa_modules
             WHERE product_line_id IN (
                 SELECT DISTINCT product_line_id FROM qa_modules WHERE id IN (${placehodlers})
             )`,
            moduleIds
        );
        const modMap = new Map((allMods || []).map(m => [m.id, m]));
        const buildPath = (modId) => {
            const parts = [];
            let cur = modMap.get(modId);
            while (cur) { parts.unshift(cur.name); cur = cur.parent_id ? modMap.get(cur.parent_id) : null; }
            return parts.join(' / ');
        };
        for (const item of items) {
            const mod = modMap.get(item.qa_module_id);
            if (mod) {
                await knex.raw(
                    'UPDATE qa_test_case_archive_items SET qa_module_name = ?, qa_module_path = ? WHERE id = ?',
                    [mod.name, buildPath(item.qa_module_id), item.item_id]
                );
            }
        }
    }
};

export const down = async function (knex) {
    await knex.schema.alterTable('qa_test_case_archive_items', (table) => {
        table.dropColumn('qa_module_name');
        table.dropColumn('qa_module_path');
    });
};
