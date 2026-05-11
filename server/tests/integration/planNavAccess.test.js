/**
 * Plan menu access resolution + tenant_plans trial columns (integration).
 *
 * Run: npm test -- --runInBand --testPathPattern=planNavAccess
 */
// jest.mock('../../modules/tenants/planNavAccess.js') // Edge case: mock plan nav service
import knex from 'knex';
import knexConfig from '../../knexfile.js';
import {
    resolveSubscriptionPlanNav,
    PLAN_NAV_UI_PREFIX,
    PLAN_TRIAL_NAV_UI_PREFIX,
} from '../../modules/tenants/planNavAccess.js';

const db = knex(knexConfig.test);
let dbAvailable = false;

beforeAll(async () => {
    try {
        await db.raw('SELECT 1');
        dbAvailable = true;
    } catch {
        console.warn('[planNavAccess] Test DB unavailable — skipping DB checks');
    }
});

afterAll(async () => {
    await db.destroy();
});

describe('planNavAccess.resolveSubscriptionPlanNav', () => {
    test('unrestricted when plan has no nav_ui rows', () => {
        const r = resolveSubscriptionPlanNav({
            planMenuRows: [],
            planTrialDescription: null,
            subscription: null,
            overrideRows: [],
        });
        expect(r.planNavRestricted).toBe(false);
        expect(r.planNavAccess.UI_NAV_HOME).toBe(true);
        expect(r.planNavAccess.UI_NAV_TICKETS).toBe(true);
    });

    test('unrestricted plan — trial window ignored for footer / isTrialMenusActive even if subscription still in derived trial window', () => {
        const future = new Date(Date.now() + 86400000).toISOString();
        const r = resolveSubscriptionPlanNav({
            planMenuRows: [], // full access (migration removed nav_ui restrictions for open-source free)
            planTrialDescription: 'Ignore for unrestricted',
            planTrialPeriodDays: 14,
            subscription: {
                trial_ends_at: future,
                status: 'trial',
                created_at: new Date().toISOString(),
            },
            overrideRows: [],
        });
        expect(r.planNavRestricted).toBe(false);
        expect(r.planNavAccess.UI_NAV_HOME).toBe(true);
        expect(r.trial.isTrialMenusActive).toBe(false);
        expect(r.trial.activeTrialMenuKeys).toEqual([]);
    });

    test('restricted base menus without trial window', () => {
        const r = resolveSubscriptionPlanNav({
            planMenuRows: [
                { feature_key: `${PLAN_NAV_UI_PREFIX}UI_NAV_HOME`, value: true },
                { feature_key: `${PLAN_NAV_UI_PREFIX}UI_NAV_TICKETS`, value: false },
                { feature_key: `${PLAN_TRIAL_NAV_UI_PREFIX}UI_NAV_SALES`, value: true },
            ],
            planTrialDescription: 'Trial copy',
            subscription: { trial_ends_at: null, status: 'active' },
            overrideRows: [],
        });
        expect(r.planNavRestricted).toBe(true);
        expect(r.planNavAccess.UI_NAV_HOME).toBe(true);
        expect(r.planNavAccess.UI_NAV_TICKETS).toBe(false);
        expect(r.planNavAccess.UI_NAV_SALES).toBe(false);
        expect(r.trial.isTrialMenusActive).toBe(false);
        expect(r.trial.trialMenuKeys).toContain('UI_NAV_SALES');
    });

    test('trial_nav_ui merges when trial_ends_at is in the future', () => {
        const future = new Date(Date.now() + 86400000).toISOString();
        const r = resolveSubscriptionPlanNav({
            planMenuRows: [
                { feature_key: `${PLAN_NAV_UI_PREFIX}UI_NAV_HOME`, value: true },
                { feature_key: `${PLAN_TRIAL_NAV_UI_PREFIX}UI_NAV_SALES`, value: true },
            ],
            planTrialDescription: null,
            subscription: { trial_ends_at: future, status: 'trial' },
            overrideRows: [],
        });
        expect(r.planNavRestricted).toBe(true);
        expect(r.planNavAccess.UI_NAV_HOME).toBe(true);
        expect(r.planNavAccess.UI_NAV_SALES).toBe(true);
        expect(r.trial.isTrialMenusActive).toBe(true);
    });

    test('trial_nav_ui merges when trial_ends_at is missing but plan trial days + subscription created_at', () => {
        const started = new Date(Date.now() - 86400000);
        const r = resolveSubscriptionPlanNav({
            planMenuRows: [
                { feature_key: `${PLAN_NAV_UI_PREFIX}UI_NAV_HOME`, value: true },
                { feature_key: `${PLAN_TRIAL_NAV_UI_PREFIX}UI_NAV_SALES`, value: true },
            ],
            planTrialDescription: null,
            planTrialPeriodDays: 14,
            subscription: { status: 'trial', trial_ends_at: null, created_at: started.toISOString() },
            overrideRows: [],
        });
        expect(r.trial.isTrialMenusActive).toBe(true);
        expect(r.planNavAccess.UI_NAV_SALES).toBe(true);
    });

    test('trial_nav_ui merges for active subscription without trial_ends_at within plan trial window', () => {
        const started = new Date(Date.now() - 86400000);
        const r = resolveSubscriptionPlanNav({
            planMenuRows: [
                { feature_key: `${PLAN_NAV_UI_PREFIX}UI_NAV_HOME`, value: true },
                { feature_key: `${PLAN_TRIAL_NAV_UI_PREFIX}UI_NAV_SALES`, value: true },
            ],
            planTrialDescription: null,
            planTrialPeriodDays: 14,
            subscription: { status: 'active', trial_ends_at: null, created_at: started.toISOString() },
            overrideRows: [],
        });
        expect(r.trial.isTrialMenusActive).toBe(true);
        expect(r.planNavAccess.UI_NAV_SALES).toBe(true);
    });

    test('trial_nav_ui dropped after trial_ends_at', () => {
        const past = new Date(Date.now() - 86400000).toISOString();
        const r = resolveSubscriptionPlanNav({
            planMenuRows: [
                { feature_key: `${PLAN_NAV_UI_PREFIX}UI_NAV_HOME`, value: true },
                { feature_key: `${PLAN_TRIAL_NAV_UI_PREFIX}UI_NAV_SALES`, value: true },
            ],
            planTrialDescription: null,
            subscription: { trial_ends_at: past, status: 'trial' },
            overrideRows: [],
        });
        expect(r.trial.isTrialMenusActive).toBe(false);
        expect(r.planNavAccess.UI_NAV_SALES).toBe(false);
    });
});

describe('Schema — tenant_plans trial columns', () => {
    test('trial_period_days and trial_features_description exist after migrations', async () => {
        if (!dbAvailable) return;
        const hasDays = await db.schema.hasColumn('tenant_plans', 'trial_period_days');
        const hasDesc = await db.schema.hasColumn('tenant_plans', 'trial_features_description');
        expect(hasDays).toBe(true);
        expect(hasDesc).toBe(true);
    });
});
