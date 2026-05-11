/**
 * Backfill qa_test_cases.qa_resource_menu_ref from legacy qa_module_id by
 * mapping module name paths onto active product-line menu_json trees.
 *
 * Why:
 * - QA import/create has switched to product catalog menu references.
 * - Historical rows that only carry qa_module_id should get the same v1 ref
 *   to keep filtering/display behavior consistent.
 */

const normalizeText = (value) => String(value || '').trim().toLowerCase();

const parseMenuRoots = (raw) => {
    if (raw == null) return [];
    let value = raw;
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) return [];
        try {
            value = JSON.parse(trimmed);
        } catch {
            return [];
        }
    }
    if (Array.isArray(value)) return value;
    if (typeof value !== 'object') return [];
    const obj = value;
    for (const key of ['menu', 'menus', 'menuMap', 'menu_json', 'data', 'payload']) {
        if (obj[key] != null) {
            const nested = parseMenuRoots(obj[key]);
            if (nested.length > 0) return nested;
        }
    }
    if (typeof obj.name === 'string' || typeof obj.uid === 'string' || Array.isArray(obj.children)) {
        return [obj];
    }
    return Object.values(obj).filter((node) => node && typeof node === 'object');
};

const getNodeUid = (node) => String(node?.uid ?? node?.id ?? node?.code ?? '').trim();

const getNodeName = (node) => {
    const value = node?.name ?? node?.title ?? node?.label ?? node?.code ?? node?.uid;
    return String(value || '').trim();
};

const getModuleNamePath = (moduleById, moduleId) => {
    const names = [];
    const seen = new Set();
    let current = moduleById.get(moduleId);
    while (current && !seen.has(current.id)) {
        seen.add(current.id);
        names.unshift(String(current.name || '').trim());
        current = current.parent_id ? moduleById.get(current.parent_id) : null;
    }
    return names.filter(Boolean);
};

const resolveSegmentsByNamePath = (roots, namePath) => {
    if (!Array.isArray(roots) || roots.length === 0 || !Array.isArray(namePath) || namePath.length === 0) return null;
    const segments = [];
    let currentNodes = roots;
    for (const rawName of namePath) {
        const wanted = normalizeText(rawName);
        if (!wanted) return null;
        const hit = currentNodes.find((node) => normalizeText(getNodeName(node)) === wanted);
        if (!hit) return null;
        const uid = getNodeUid(hit);
        const name = getNodeName(hit);
        if (!uid || !name) return null;
        segments.push({ uid, name });
        currentNodes = Array.isArray(hit.children) ? hit.children : [];
    }
    return segments.length > 0 ? segments : null;
};

export const up = async function up(knex) {
    const hasTable = await knex.schema.hasTable('qa_test_cases');
    const hasModulesTable = await knex.schema.hasTable('qa_modules');
    const hasResourceVersions = await knex.schema.hasTable('license_resource_versions');
    if (!hasTable || !hasModulesTable || !hasResourceVersions) return;

    const [rows] = await knex.raw(
        `
        SELECT tc.id, tc.product_line_id, tc.qa_module_id
        FROM qa_test_cases tc
        WHERE tc.qa_resource_menu_ref IS NULL
          AND tc.qa_module_id IS NOT NULL
        `
    );
    const pendingCases = Array.isArray(rows) ? rows : [];
    if (pendingCases.length <= 0) return;

    const [allModulesRows] = await knex.raw(
        `
        SELECT id, product_line_id, parent_id, name
        FROM qa_modules
        `
    );
    const moduleRows = Array.isArray(allModulesRows) ? allModulesRows : [];
    const moduleById = new Map(moduleRows.map((row) => [String(row.id), row]));

    // license_resource_versions 无 updated_at，仅用 created_at 做时间序（见 schema / init_v5）
    const [resourceVersionRowsRaw] = await knex.raw(
        `
        SELECT id, product_line_id, version, menu_json, is_active, created_at
        FROM license_resource_versions
        WHERE menu_json IS NOT NULL
        ORDER BY product_line_id ASC, is_active DESC, created_at DESC, id ASC
        `
    );
    const resourceVersionRows = Array.isArray(resourceVersionRowsRaw) ? resourceVersionRowsRaw : [];
    const bestVersionByProductLine = new Map();
    for (const row of resourceVersionRows) {
        const productLineId = String(row.product_line_id || '').trim();
        if (!productLineId || bestVersionByProductLine.has(productLineId)) continue;
        bestVersionByProductLine.set(productLineId, row);
    }

    for (const row of pendingCases) {
        const caseId = String(row.id || '').trim();
        const moduleId = String(row.qa_module_id || '').trim();
        const productLineId = String(row.product_line_id || '').trim();
        if (!caseId || !moduleId || !productLineId) continue;

        const moduleNamePath = getModuleNamePath(moduleById, moduleId);
        if (moduleNamePath.length <= 0) continue;

        const rv = bestVersionByProductLine.get(productLineId);
        if (!rv) continue;

        const roots = parseMenuRoots(rv.menu_json);
        const segments = resolveSegmentsByNamePath(roots, moduleNamePath);
        if (!segments) continue;

        const refPayload = {
            v: 1,
            resourceVersionId: String(rv.id),
            domain: 'menu',
            ...(String(rv.version || '').trim() ? { versionLabel: String(rv.version).trim() } : {}),
            segments
        };

        await knex('qa_test_cases')
            .where({ id: caseId })
            .update({
                qa_resource_menu_ref: JSON.stringify(refPayload),
                updated_at: knex.fn.now()
            });
    }
};

export const down = async function down() {
    // No-op: avoid data loss by not deleting backfilled qa_resource_menu_ref values.
};

