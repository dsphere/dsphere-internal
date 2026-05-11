/**
 * Plan-based product menu access (ds-internal main nav / UI_NAV_* keys).
 *
 * Stored in tenant_plan_features:
 *   - nav_ui:<UI_KEY> — JSON boolean; base plan menus when plan has any nav_ui:* row (enforcement on).
 *   - trial_nav_ui:<UI_KEY> — JSON boolean; merged only while subscription.trial_ends_at > NOW().
 *
 * Backward compatibility: plan with zero nav_ui:* rows → not restricted (no subscription menu gating).
 */

import {
    UI_NAV_MODULE_KEYS,
    getUiPermissionCatalogDescription,
} from '../../config/permissions.js';

export const PLAN_NAV_UI_PREFIX = 'nav_ui:';
export const PLAN_TRIAL_NAV_UI_PREFIX = 'trial_nav_ui:';

/**
 * When a plan is menu-restricted but has no `nav_ui:<UI_KEY>` row for a key, the default is `false`
 * except for keys listed here. Those default to `true` so new catalog keys do not vanish from the
 * product menu, role editor, and routes until the plan explicitly adds `nav_ui:` (set `false` to turn off).
 * @type {ReadonlySet<string>}
 */
const NAV_UI_DEFAULT_TRUE_WHEN_UNSET = new Set();

/** @param {unknown} raw */
export function parseFeatureJsonBoolean(raw) {
    let v = raw;
    if (typeof v === 'string') {
        try {
            v = JSON.parse(v);
        } catch {
            return false;
        }
    }
    if (v === true || v === 1) return true;
    if (v === false || v === 0 || v == null) return false;
    return false;
}

/**
 * @returns {{ key: string, label: string }[]}
 */
export function getPlanProductMenuCatalog() {
    return UI_NAV_MODULE_KEYS.map((key) => ({
        key,
        label: getUiPermissionCatalogDescription(key),
    }));
}

/**
 * @param {Array<{ feature_key: string, value: unknown }>} rows
 * @returns {{ navBase: Map<string, boolean>, trialOnly: Map<string, boolean> }}
 */
export function splitPlanMenuFeatureRows(rows) {
    const navBase = new Map();
    const trialOnly = new Map();
    for (const row of rows || []) {
        const fk = String(row?.feature_key || '');
        if (fk.startsWith(PLAN_NAV_UI_PREFIX)) {
            const uiKey = fk.slice(PLAN_NAV_UI_PREFIX.length);
            navBase.set(uiKey, parseFeatureJsonBoolean(row?.value));
        } else if (fk.startsWith(PLAN_TRIAL_NAV_UI_PREFIX)) {
            const uiKey = fk.slice(PLAN_TRIAL_NAV_UI_PREFIX.length);
            trialOnly.set(uiKey, parseFeatureJsonBoolean(row?.value));
        }
    }
    return { navBase, trialOnly };
}

/**
 * @param {Date|string|null|undefined} trialEndsAt
 */
export function isTrialMenusWindowOpen(trialEndsAt) {
    if (trialEndsAt == null) return false;
    const end = trialEndsAt instanceof Date ? trialEndsAt : new Date(trialEndsAt);
    if (Number.isNaN(end.getTime())) return false;
    return end.getTime() > Date.now();
}

/**
 * Effective trial end for merging `trial_nav_ui:*` rows.
 * Prefers `subscription.trial_ends_at` when present; otherwise derives `created_at + planTrialPeriodDays`
 * when the plan grants a trial window and the window is still open (covers missing DB column / legacy rows).
 * For `status === 'active'`, still derives from subscription start so trial menus work when `trial_ends_at` was never set.
 *
 * @param {{ trial_ends_at?: unknown, trialEndsAt?: unknown, status?: string, created_at?: unknown, createdAt?: unknown, current_period_start?: unknown, currentPeriodStart?: unknown }|null|undefined} subscription
 * @param {number|null|undefined} planTrialPeriodDays
 * @returns {Date|null}
 */
export function resolveTrialEndsAtForPlanNav(subscription, planTrialPeriodDays) {
    if (!subscription) return null;
    const raw = subscription.trial_ends_at ?? subscription.trialEndsAt;
    if (raw != null && raw !== '') {
        const end = raw instanceof Date ? raw : new Date(raw);
        if (!Number.isNaN(end.getTime())) return end;
    }
    const days = Number(planTrialPeriodDays);
    if (!Number.isFinite(days) || days <= 0) return null;
    const startRaw = subscription.created_at ?? subscription.createdAt
        ?? subscription.current_period_start ?? subscription.currentPeriodStart;
    if (startRaw == null || startRaw === '') return null;
    const start = startRaw instanceof Date ? startRaw : new Date(startRaw);
    if (Number.isNaN(start.getTime())) return null;
    const derivedEnd = new Date(start.getTime() + days * 86400000);
    if (derivedEnd.getTime() <= Date.now()) return null;
    const status = String(subscription.status || '').toLowerCase();
    if (status === 'trial' || status === 'active') return derivedEnd;
    return null;
}

/**
 * Merge plan menu maps with optional per-tenant overrides (same feature_key prefixes).
 *
 * @param {{
 *   planNavRestricted: boolean,
 *   navBase: Map<string, boolean>,
 *   trialOnly: Map<string, boolean>,
 *   trialMenusActive: boolean,
 *   overrideNavBase: Map<string, boolean>,
 *   overrideTrialOnly: Map<string, boolean>,
 *   catalogKeys: readonly string[],
 * }} p
 * @returns {{ planNavAccess: Record<string, boolean>, trialMenuKeys: string[] }}
 */
export function mergeEffectivePlanNavAccess(p) {
    const {
        planNavRestricted,
        navBase,
        trialOnly,
        trialMenusActive,
        overrideNavBase,
        overrideTrialOnly,
        catalogKeys,
    } = p;

    if (!planNavRestricted) {
        const allTrue = {};
        for (const k of catalogKeys) allTrue[k] = true;
        return { planNavAccess: allTrue, trialMenuKeys: [] };
    }

    const trialMenuKeys = [];
    for (const [k, enabled] of trialOnly.entries()) {
        if (enabled) trialMenuKeys.push(k);
    }

    /** @type {Record<string, boolean>} */
    const planNavAccess = {};
    for (const uiKey of catalogKeys) {
        let v;
        if (navBase.has(uiKey)) {
            v = Boolean(navBase.get(uiKey));
        } else if (NAV_UI_DEFAULT_TRUE_WHEN_UNSET.has(uiKey)) {
            v = true;
        } else {
            v = false;
        }
        if (trialMenusActive && trialOnly.get(uiKey)) {
            v = true;
        }
        if (overrideNavBase.has(uiKey)) {
            v = Boolean(overrideNavBase.get(uiKey));
        }
        if (trialMenusActive && overrideTrialOnly.has(uiKey)) {
            v = Boolean(overrideTrialOnly.get(uiKey));
        }
        planNavAccess[uiKey] = v;
    }

    return { planNavAccess, trialMenuKeys };
}

/**
 * Load plan feature rows for menu policy.
 * @param {import('mysql2/promise').Pool} connOrPool
 * @param {number} planId
 */
export async function loadPlanMenuFeatureRows(connOrPool, planId) {
    const pid = Number(planId);
    if (!Number.isInteger(pid) || pid <= 0) return [];
    const [rows] = await connOrPool.execute(
        `SELECT feature_key, value FROM tenant_plan_features
         WHERE plan_id = ?
           AND (feature_key LIKE ? OR feature_key LIKE ?)
         ORDER BY id ASC`,
        [pid, `${PLAN_NAV_UI_PREFIX}%`, `${PLAN_TRIAL_NAV_UI_PREFIX}%`]
    );
    return rows;
}

/**
 * @param {import('mysql2/promise').Pool} connOrPool
 * @param {number[]} planIds
 * @returns {Promise<Map<number, Array<{ feature_key: string, value: unknown }>>>}
 */
export async function loadPlanMenuFeaturesForPlans(connOrPool, planIds) {
    const map = new Map();
    const numeric = [...new Set(planIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
    if (!numeric.length) return map;
    const placeholders = numeric.map(() => '?').join(', ');
    const [rows] = await connOrPool.execute(
        `SELECT plan_id, feature_key, value FROM tenant_plan_features
         WHERE plan_id IN (${placeholders})
           AND (feature_key LIKE ? OR feature_key LIKE ?)
         ORDER BY plan_id ASC, id ASC`,
        [...numeric, `${PLAN_NAV_UI_PREFIX}%`, `${PLAN_TRIAL_NAV_UI_PREFIX}%`]
    );
    for (const row of rows) {
        const pid = Number(row?.plan_id || 0);
        if (!map.has(pid)) map.set(pid, []);
        map.get(pid).push({ feature_key: row.feature_key, value: row.value });
    }
    return map;
}

/**
 * @param {Array<{ feature_key: string, value: unknown }>} rows
 */
export function buildNavMenuPolicySummary(rows) {
    const { navBase, trialOnly } = splitPlanMenuFeatureRows(rows);
    const includedNavKeysEnabled = [];
    const includedNavKeysDisabled = [];
    for (const [k, v] of navBase.entries()) {
        if (v) includedNavKeysEnabled.push(k);
        else includedNavKeysDisabled.push(k);
    }
    const trialNavKeysEnabled = [];
    const trialNavKeysDisabled = [];
    for (const [k, v] of trialOnly.entries()) {
        if (v) trialNavKeysEnabled.push(k);
        else trialNavKeysDisabled.push(k);
    }
    const planNavRestricted = rows.some((r) => String(r.feature_key || '').startsWith(PLAN_NAV_UI_PREFIX));
    return {
        planNavRestricted,
        includedNavKeysEnabled,
        includedNavKeysDisabled,
        trialNavKeysEnabled,
        trialNavKeysDisabled,
    };
}

/**
 * @param {import('mysql2/promise').Pool} connOrPool
 * @param {string} tenantId
 */
export async function loadTenantMenuOverrideRows(connOrPool, tenantId) {
    const [rows] = await connOrPool.execute(
        `SELECT feature_key, value FROM tenant_feature_overrides
         WHERE tenant_id = ?
           AND (feature_key LIKE ? OR feature_key LIKE ?)`,
        [tenantId, `${PLAN_NAV_UI_PREFIX}%`, `${PLAN_TRIAL_NAV_UI_PREFIX}%`]
    );
    return rows;
}

/**
 * @param {Array<{ feature_key: string, value: unknown }>} overrideRows
 */
export function splitOverrideMenuRows(overrideRows) {
    const overrideNavBase = new Map();
    const overrideTrialOnly = new Map();
    for (const row of overrideRows || []) {
        const fk = String(row?.feature_key || '');
        const val = parseFeatureJsonBoolean(row?.value);
        if (fk.startsWith(PLAN_NAV_UI_PREFIX)) {
            overrideNavBase.set(fk.slice(PLAN_NAV_UI_PREFIX.length), val);
        } else if (fk.startsWith(PLAN_TRIAL_NAV_UI_PREFIX)) {
            overrideTrialOnly.set(fk.slice(PLAN_TRIAL_NAV_UI_PREFIX.length), val);
        }
    }
    return { overrideNavBase, overrideTrialOnly };
}

/**
 * Full resolution for GET /api/subscription (and tests).
 *
 * @param {{
 *   planId: number|null,
 *   planMenuRows: Array<{ feature_key: string, value: unknown }>,
 *   planTrialDescription: string|null,
 *   planTrialPeriodDays: number|null|undefined,
 *   subscription: { trial_ends_at?: Date|string|null, status?: string, created_at?: Date|string|null }|null,
 *   overrideRows: Array<{ feature_key: string, value: unknown }>,
 * }} input
 */
export function resolveSubscriptionPlanNav(input) {
    const catalogKeys = UI_NAV_MODULE_KEYS;
    const { navBase, trialOnly } = splitPlanMenuFeatureRows(input.planMenuRows);
    const planNavRestricted = input.planMenuRows.some((r) =>
        String(r.feature_key || '').startsWith(PLAN_NAV_UI_PREFIX)
    );

    const trialEndsAt = resolveTrialEndsAtForPlanNav(
        input.subscription,
        input.planTrialPeriodDays
    );
    const trialMenusWindowOpen = isTrialMenusWindowOpen(trialEndsAt);
    /** Trial overlays / promo UI apply only when the plan actually gates menus (nav_ui:* rows). */
    const trialMenusActiveForNav = trialMenusWindowOpen && planNavRestricted;
    const { overrideNavBase, overrideTrialOnly } = splitOverrideMenuRows(input.overrideRows);

    const { planNavAccess, trialMenuKeys } = mergeEffectivePlanNavAccess({
        planNavRestricted,
        navBase,
        trialOnly,
        trialMenusActive: trialMenusWindowOpen,
        overrideNavBase,
        overrideTrialOnly,
        catalogKeys,
    });

    const trialMenuKeysConfigured = [];
    for (const [k, en] of trialOnly.entries()) {
        if (en) trialMenuKeysConfigured.push(k);
    }

    return {
        planNavRestricted,
        planNavAccess,
        trial: {
            endsAt: trialEndsAt
                ? (trialEndsAt instanceof Date ? trialEndsAt.toISOString() : trialEndsAt)
                : null,
            description: input.planTrialDescription || null,
            isTrialMenusActive: trialMenusActiveForNav,
            trialMenuKeys: trialMenuKeysConfigured,
            activeTrialMenuKeys: trialMenusActiveForNav ? trialMenuKeys : [],
        },
    };
}
