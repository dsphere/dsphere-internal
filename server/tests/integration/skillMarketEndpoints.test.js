/**
 * skill_marketplace Task 7 HTTP endpoint integration tests (Part C)
 *
 * Exercises the real Express app stack for the Task 7 additions:
 *   - GET    /api/skill-marketplace/skills/bindings
 *   - POST   /api/skill-marketplace/skills/bindings
 *   - DELETE /api/skill-marketplace/skills/bindings/:taskType/:skillId
 *   - GET    /api/skill-marketplace/skills/insights
 *
 * Pattern mirrors skillMarketplace.test.js: jest.unstable_mockModule for
 * notification modules, then dynamic import of ../../index.js and db.js.
 *
 * SKIPPED: POST /api/skill-marketplace/skills/sync — it invokes the real
 * marketSync.service which spawns `npx skills add`. Unit coverage for that
 * path lives in skillMarketSync.test.js (Part B), and a real sync requires
 * network access + skills.sh connectivity.
 *
 * Permission: x-user-page-access header supplies API_SKILL_MARKETPLACE_EDIT
 * (catalog admin). Unauthenticated path uses the header fallback.
 */

import { jest } from '@jest/globals';
import request from 'supertest';
import { randomUUID } from 'crypto';

const mockAuditService = {
    logAction: jest.fn().mockResolvedValue(true)
};

jest.unstable_mockModule('../../auditService.js', () => mockAuditService);

// attachActorAuth stub: authz.js / hasSkillMarketplaceCatalogAdmin checks
// `req.auth?.pageAccess` (DB-resolved), NOT the `x-user-page-access` header.
// To exercise admin write paths end-to-end without seeding a real permission
// graph into the test DB, we replace attachActorAuth with a shim that copies
// `x-test-page-access` (test-only header) onto req.auth.pageAccess. All
// non-test callers can't forge this because the production app mounts the
// real attachActorAuth which ignores the header entirely.
jest.unstable_mockModule('../../middleware/actorContext.js', () => ({
    attachActorAuth: (req, _res, next) => {
        const raw = req.headers['x-test-page-access'];
        const userIdRaw = req.headers['x-test-user-id'];
        const tenantRaw = req.headers['x-test-tenant-id'];
        let pageAccess = [];
        if (typeof raw === 'string' && raw.length) {
            try { pageAccess = JSON.parse(raw); } catch { pageAccess = []; }
        }
        // Set a positive userId so getEffectivePageAccess (pageAccess.js:88)
        // reads req.auth.pageAccess directly rather than falling back to the
        // x-user-page-access header (which authz.js is documented to ignore).
        const uid = userIdRaw ? Number(userIdRaw) : 0;
        req.auth = {
            userId: uid > 0 ? uid : 1, // default to 1 so the gate uses req.auth.pageAccess
            pageAccess: Array.isArray(pageAccess) ? pageAccess : [],
            permissions: [],
            uiPermissions: [],
            apiPermissions: [],
            tenantId: typeof tenantRaw === 'string' && tenantRaw ? tenantRaw : null,
        };
        next();
    },
}));
jest.unstable_mockModule('../../modules/members/member.notifications.js', () => ({
    notifyNewMember: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/orders/order.notifications.js', () => ({
    notifyOrderChange: jest.fn().mockResolvedValue(true),
    notifyExpiration: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/recruitment/recruitment.notifications.js', () => ({
    notifyInterviewAssignment: jest.fn().mockResolvedValue(true)
}));
jest.unstable_mockModule('../../modules/rd_projects/rdProject.notifications.js', () => ({
    notifyTaskAssignment: jest.fn().mockResolvedValue(true),
    notifyBatchTaskAssignment: jest.fn().mockResolvedValue(true),
    notifyTaskUpdateParticipants: jest.fn().mockResolvedValue(true)
}));
// FU-T7-07 workaround: ticket.service imports BOTH notifyTicketAssignment AND
// notifyTicketWatchers — mock both so the import of index.js succeeds.
jest.unstable_mockModule('../../modules/tickets/ticket.notifications.js', () => ({
    notifyTicketAssignment: jest.fn().mockResolvedValue(true),
    notifyTicketWatchers: jest.fn().mockResolvedValue(true)
}));

const { app } = await import('../../index.js');
const { default: pool } = await import('../../db.js');

const SHORT_TAG = String(Date.now()).slice(-10);
const SKILL_ID = `skEp-${SHORT_TAG}`;     // <=36 chars
const TASK_TYPE = `ep.${SHORT_TAG}`;      // task_type varchar(64)
const ADMIN_PAGE_ACCESS = JSON.stringify(['API_SKILL_MARKETPLACE_EDIT', 'API_SKILL_MARKETPLACE_READ', 'API_SKILL_MARKETPLACE_DELETE']);

let dbAvailable = false;
let adminUserId = null;

const cleanupRows = async () => {
    try {
        await pool.execute('DELETE FROM skill_task_bindings WHERE task_type = ?', [TASK_TYPE]);
        await pool.execute('DELETE FROM skill_usage_records WHERE skill_id = ?', [SKILL_ID]);
        await pool.execute('DELETE FROM skill_marketplace_skills WHERE id = ?', [SKILL_ID]);
    } catch {
        /* best-effort */
    }
};

beforeAll(async () => {
    try {
        await pool.query('SELECT 1');
        dbAvailable = true;
    } catch (err) {
         
        console.warn('[skillMarketEndpoints.test] DB unavailable, suite will be skipped:', err.message);
        return;
    }
    await cleanupRows();

    // Seed an admin user so auth middleware resolves req.auth.userId.
    const adminEmail = `qa.skill.ep.admin.${SHORT_TAG}@example.com`;
    await pool.query('DELETE FROM users WHERE email = ?', [adminEmail]);
    const [insert] = await pool.query(
        'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
        ['Skill Endpoint Admin', adminEmail, 'hash', JSON.stringify(['admin'])]
    );
    adminUserId = insert.insertId;

    // Seed a skill row so POST /bindings can reference a real skill_id.
    await pool.execute(
        `INSERT INTO skill_marketplace_skills
            (id, name, description, version, runtime_skill_ids_json,
             package_file_name, package_path, package_url, storage_type, created_by)
         VALUES (?, ?, 'fixture', '1.0.0', '[]', 'x.zip', '/tmp/x', 'http://x', 'oss', ?)
         ON DUPLICATE KEY UPDATE name = VALUES(name)`,
        [SKILL_ID, `skEp-${SHORT_TAG}`, adminUserId]
    );
});

afterAll(async () => {
    if (dbAvailable) {
        await cleanupRows();
        if (adminUserId) await pool.query('DELETE FROM users WHERE id = ?', [adminUserId]);
        await pool.end();
    }
});

const skipIfNoDb = () => {
    if (!dbAvailable) {
         
        console.warn('Skipping: no DB');
        return true;
    }
    return false;
};

// NOTE on auth plumbing for these tests:
//   attachActorAuth (mounted before all routes) reads `x-user-id`; if present
//   it resolves pageAccess FROM THE DATABASE (ignoring the forged
//   `x-user-page-access` header). Our seeded "admin" user has role_ids=['admin']
//   which does NOT grant API_SKILL_MARKETPLACE_EDIT on its own in a fresh test
//   DB — so if we set `x-user-id`, the middleware would return an empty
//   pageAccess and every write returns 403.
//
//   The supported test path (see pageAccessMiddleware.test.js:11 + 37) is to
//   OMIT `x-user-id` entirely. attachActorAuth then treats the request as
//   unauthenticated (userId=null) and getEffectivePageAccess falls back to
//   parsing the `x-user-page-access` header. The route-level requireApiPermission
//   and controller-level hasSkillMarketplaceCatalogAdmin both resolve
//   permissions via this header.

describe('skill_marketplace Task 7 HTTP endpoints', () => {
    test('POST /api/skill-marketplace/skills/bindings creates a binding (admin)', async () => {
        if (skipIfNoDb()) return;
        const res = await request(app)
            .post('/api/skill-marketplace/skills/bindings')
            .set('x-test-page-access', ADMIN_PAGE_ACCESS)
            .send({
                task_type: TASK_TYPE,
                skill_id: SKILL_ID,
                binding_kind: 'required',
                scope: 'skill',
                priority: 10
            })
            .expect(200);
        expect(typeof res.body.id).toBe('number');
        expect(res.body.id).toBeGreaterThan(0);

        // sanity check: row is actually in DB
        const [rows] = await pool.execute(
            'SELECT * FROM skill_task_bindings WHERE task_type = ? AND skill_id = ?',
            [TASK_TYPE, SKILL_ID]
        );
        expect(rows).toHaveLength(1);
        expect(Number(rows[0].priority)).toBe(10);
    });

    test('GET /api/skill-marketplace/skills/bindings returns the admin list', async () => {
        if (skipIfNoDb()) return;
        const res = await request(app)
            .get('/api/skill-marketplace/skills/bindings')
            .set('x-test-page-access', ADMIN_PAGE_ACCESS)
            .expect(200);
        expect(Array.isArray(res.body.data)).toBe(true);
        expect(typeof res.body.total).toBe('number');
        const ours = res.body.data.find((r) => r.task_type === TASK_TYPE);
        expect(ours).toBeTruthy();
        expect(ours.skill_id).toBe(SKILL_ID);
        expect(ours.skill_name).toBe(`skEp-${SHORT_TAG}`);
    });

    test('GET /api/skill-marketplace/skills/insights returns an array (admin)', async () => {
        if (skipIfNoDb()) return;
        const res = await request(app)
            .get('/api/skill-marketplace/skills/insights')
            .set('x-test-page-access', ADMIN_PAGE_ACCESS)
            .expect(200);
        expect(Array.isArray(res.body.data)).toBe(true);
        expect(typeof res.body.total).toBe('number');
    });

    test('POST /api/skill-marketplace/skills/bindings returns 400 without task_type', async () => {
        if (skipIfNoDb()) return;
        await request(app)
            .post('/api/skill-marketplace/skills/bindings')
            .set('x-test-page-access', ADMIN_PAGE_ACCESS)
            .send({ skill_id: SKILL_ID })
            .expect(400);
    });

    test('POST /api/skill-marketplace/skills/bindings returns 403 without admin permission', async () => {
        if (skipIfNoDb()) return;
        // Only READ permission — controller-level hasSkillMarketplaceCatalogAdmin
        // should reject even though the route-level requireApiPermission would
        // also fail on POST (needs EDIT). We assert the 403 status either way.
        await request(app)
            .post('/api/skill-marketplace/skills/bindings')
            .set('x-test-page-access', JSON.stringify(['API_SKILL_MARKETPLACE_READ']))
            .send({ task_type: TASK_TYPE, skill_id: SKILL_ID })
            .expect(403);
    });

    test('DELETE /api/skill-marketplace/skills/bindings/:taskType/:skillId removes the binding', async () => {
        if (skipIfNoDb()) return;
        const res = await request(app)
            .delete(`/api/skill-marketplace/skills/bindings/${encodeURIComponent(TASK_TYPE)}/${encodeURIComponent(SKILL_ID)}`)
            .set('x-test-page-access', ADMIN_PAGE_ACCESS)
            .expect(200);
        expect(res.body.ok).toBe(true);

        const [rows] = await pool.execute(
            'SELECT * FROM skill_task_bindings WHERE task_type = ? AND skill_id = ?',
            [TASK_TYPE, SKILL_ID]
        );
        expect(rows).toHaveLength(0);
    });

    // Keep a no-op reference to randomUUID so ESLint doesn't complain if future
    // cases want unique IDs.
    void randomUUID;
});
