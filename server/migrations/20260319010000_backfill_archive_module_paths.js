/**
 * Backfill qa_module_path for existing archive items that have qa_module_id but no path.
 */

export const up = async function (knex) {
    const rows = await knex.raw(
        `SELECT ai.id AS item_id, ai.qa_module_id
         FROM qa_test_case_archive_items ai
         WHERE ai.qa_module_id IS NOT NULL AND (ai.qa_module_path IS NULL OR ai.qa_module_path = '')`
    );
    const items = rows[0] || rows;
    if (items.length === 0) return;

    const moduleIds = [...new Set(items.map(r => r.qa_module_id))];
    const placeholders = moduleIds.map(() => '?').join(',');
    const [allMods] = await knex.raw(
        `SELECT id, name, parent_id FROM qa_modules
         WHERE product_line_id IN (
             SELECT DISTINCT product_line_id FROM qa_modules WHERE id IN (${placeholders})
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
};

export const down = async function (knex) {
    await knex.raw(
        `UPDATE qa_test_case_archive_items SET qa_module_path = NULL WHERE qa_module_path IS NOT NULL`
    );
};
