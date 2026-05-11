/**
 * skill_marketplace.marketSync integration tests (Task 7 tester, Part B)
 *
 * Covers (V3.1):
 *   1. syncSkillFromUrl success path — success log written to skill_sync_logs
 *      with errors_json = null. Requires mocking the __internal helpers from
 *      skillMarketplace.service.js so we don't spawn `npx skills add`.
 *   2. syncSkillFromUrl failure path — parse error propagates AND a sync log
 *      row is written with non-null errors_json.
 *   3. startPeriodicSync returns a handle; stopPeriodicSync clears it.
 *   4. startPeriodicSync is idempotent (double-start returns the same handle).
 *
 * ESM mocking note: jest.unstable_mockModule must be called BEFORE the
 * dynamic `await import(...)`. Mock targets skillMarketplace.service.js so
 * marketSync.service.js (which consumes __internal) gets the stubs.
 *
 * Targets DB at $DB_HOST:$DB_PORT; gracefully skips when DB is unavailable.
 */

import { jest } from '@jest/globals';

// ---------------------------------------------------------------------------
// Mock skillMarketplace.service.js __internal helpers BEFORE importing
// marketSync.service.js. marketSync imports { __internal } from that file.
// ---------------------------------------------------------------------------

const parseSkillsShUrlMock = jest.fn();
const runSkillsAddCommandMock = jest.fn();
const findSkillFolderFromWorkspaceMock = jest.fn();
const parseManifestFromFolderMock = jest.fn();

jest.unstable_mockModule(
    '../../modules/skill_marketplace/skillMarketplace.service.js',
    () => ({
        __internal: {
            parseSkillsShUrl: (...args) => parseSkillsShUrlMock(...args),
            runSkillsAddCommand: (...args) => runSkillsAddCommandMock(...args),
            findSkillFolderFromWorkspace: (...args) => findSkillFolderFromWorkspaceMock(...args),
            parseManifestFromFolder: (...args) => parseManifestFromFolderMock(...args),
        },
    })
);

// After-mock dynamic imports.
const { default: pool } = await import('../../db.js');
const {
    syncSkillFromUrl,
    startPeriodicSync,
    stopPeriodicSync,
    __peekPeriodicHandle,
} = await import('../../modules/skill_marketplace/marketSync.service.js');

const SHORT_TAG = String(Date.now()).slice(-10);
const SKILL_ID = `skSync-${SHORT_TAG}`.slice(0, 36);     // <=36
const SKILL_NAME = `skSync-${SHORT_TAG}`;
const SKILL_URL = `https://skills.sh/acme/repo/${SKILL_NAME}`;

let dbAvailable = false;
let testUserId = null;

const cleanupLogs = async () => {
    try {
        await pool.execute(
            'DELETE FROM skill_sync_logs WHERE repo_url LIKE ? OR repo_url LIKE ?',
            [`%${SHORT_TAG}%`, `%invalid-url-${SHORT_TAG}%`]
        );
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
         
        console.warn('[skillMarketSync.test] DB unavailable, suite will be skipped:', err.message);
        return;
    }
    await cleanupLogs();

    const [existingUsers] = await pool.execute('SELECT id FROM users ORDER BY id ASC LIMIT 1');
    if (existingUsers?.[0]?.id != null) {
        testUserId = existingUsers[0].id;
    } else {
        const [insert] = await pool.execute(
            'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
            [`sync-test-${SHORT_TAG}`, `sync-${SHORT_TAG}@test.local`, 'x', '[]']
        );
        testUserId = insert.insertId;
    }
});

afterAll(async () => {
    stopPeriodicSync();
    if (dbAvailable) {
        await cleanupLogs();
        await pool.end();
    }
});

beforeEach(() => {
    parseSkillsShUrlMock.mockReset();
    runSkillsAddCommandMock.mockReset();
    findSkillFolderFromWorkspaceMock.mockReset();
    parseManifestFromFolderMock.mockReset();
});

const skipIfNoDb = () => {
    if (!dbAvailable) {
         
        console.warn('Skipping: no DB');
        return true;
    }
    return false;
};

describe('skill_marketplace.marketSync', () => {
    test('syncSkillFromUrl success path writes a success row (errors_json = null)', async () => {
        if (skipIfNoDb()) return;
        // Seed an existing skill row so the UPDATE branch fires (updated = 1).
        await pool.execute(
            `INSERT INTO skill_marketplace_skills
                (id, name, description, version, runtime_skill_ids_json,
                 package_file_name, package_path, package_url, storage_type, created_by)
             VALUES (?, ?, 'fixture', '1.0.0', '[]', 'x.zip', '/tmp/x', 'http://x', 'oss', ?)
             ON DUPLICATE KEY UPDATE name = VALUES(name)`,
            [SKILL_ID, SKILL_NAME, testUserId]
        );

        parseSkillsShUrlMock.mockReturnValue({
            owner: 'acme',
            repo: 'repo',
            skillName: SKILL_NAME,
            repositoryUrl: 'https://github.com/acme/repo',
        });
        runSkillsAddCommandMock.mockResolvedValue({ stdout: '', stderr: '' });
        findSkillFolderFromWorkspaceMock.mockResolvedValue('/tmp/fake-folder');
        parseManifestFromFolderMock.mockResolvedValue({ name: SKILL_NAME, version: '1.0.1' });

        const result = await syncSkillFromUrl({
            skillUrl: SKILL_URL,
            triggeredBy: 'user',
            triggeredByUserId: testUserId,
            tenantId: null,
        });
        expect(result.ok).toBe(true);
        expect(result.skillName).toBe(SKILL_NAME);
        expect(result.updated).toBe(1);

        // Confirm log row written with errors_json = null.
        const [logRows] = await pool.execute(
            'SELECT * FROM skill_sync_logs WHERE repo_url = ? ORDER BY id DESC LIMIT 1',
            [SKILL_URL]
        );
        expect(logRows).toHaveLength(1);
        expect(logRows[0].errors_json).toBeNull();
        expect(Number(logRows[0].skills_updated)).toBe(1);
        expect(logRows[0].triggered_by).toBe('user');
    });

    test('syncSkillFromUrl failure path persists errors_json + rethrows', async () => {
        if (skipIfNoDb()) return;
        const badUrl = `https://invalid-url-${SHORT_TAG}.example/abc`;
        parseSkillsShUrlMock.mockImplementation(() => {
            throw new Error('Only skills.sh URLs are supported.');
        });

        await expect(
            syncSkillFromUrl({ skillUrl: badUrl, triggeredBy: 'user', tenantId: null })
        ).rejects.toThrow(/skills.sh/);

        const [logRows] = await pool.execute(
            'SELECT * FROM skill_sync_logs WHERE repo_url = ? ORDER BY id DESC LIMIT 1',
            [badUrl]
        );
        expect(logRows).toHaveLength(1);
        expect(logRows[0].errors_json).not.toBeNull();
        const parsed = typeof logRows[0].errors_json === 'string'
            ? JSON.parse(logRows[0].errors_json)
            : logRows[0].errors_json;
        expect(Array.isArray(parsed)).toBe(true);
        expect(parsed[0]?.message).toMatch(/skills.sh/);
        expect(Number(logRows[0].skills_added)).toBe(0);
        expect(Number(logRows[0].skills_updated)).toBe(0);
    });

    test('startPeriodicSync returns a handle; stopPeriodicSync clears it', () => {
        // No DB check — this test only exercises interval bookkeeping.
        expect(__peekPeriodicHandle()).toBeNull();
        const h = startPeriodicSync({ intervalMinutes: 60 });
        expect(h).toBeTruthy();
        expect(__peekPeriodicHandle()).toBe(h);
        stopPeriodicSync();
        expect(__peekPeriodicHandle()).toBeNull();
    });

    test('startPeriodicSync is idempotent — second call returns the SAME handle', () => {
        const h1 = startPeriodicSync({ intervalMinutes: 60 });
        const h2 = startPeriodicSync({ intervalMinutes: 30 });
        expect(h1).toBe(h2);
        stopPeriodicSync();
        expect(__peekPeriodicHandle()).toBeNull();
    });
});
