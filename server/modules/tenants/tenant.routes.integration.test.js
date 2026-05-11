/**
 * Integration tests for tenant.routes.js
 *
 * Real HTTP integration tests: actual Express app, real middleware, real controller,
 * real service → real database via mysql2 pool.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   npm test -- modules/tenants/tenant.routes.integration.test.js
 */

import express from 'express';
import request from 'supertest';
import tenantRouter from './tenant.routes.js';
import pool from '../../db.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('tenant.routes.js — real HTTP integration', () => {
  let app;

  beforeEach(() => {
    app = express();
    app.use(express.json());
    app.use('/api/public/tenants', tenantRouter);
  });

  // ── POST /api/public/tenants/signup ─────────────────────────────────────────

  describe('POST /api/public/tenants/signup', () => {
    const uniqueEmail = `integration-test-${Date.now()}@test.com`;
    const uniqueSlug = `int-test-${Date.now()}`;

    afterAll(async () => {
      // Clean up created tenants and users
      try {
        await pool.execute('DELETE FROM users WHERE email = ?', [uniqueEmail]);
        await pool.execute('DELETE FROM tenants WHERE slug = ?', [uniqueSlug]);
      } catch (e) { console.error('cleanup failed:', e); }
    });

    test('rejects signup when required fields are missing', async () => {
      const res = await request(app)
        .post('/api/public/tenants/signup')
        .send({ orgName: '' });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/required/);
    });

    test('rejects signup with invalid email', async () => {
      const res = await request(app)
        .post('/api/public/tenants/signup')
        .send({ orgName: 'Test Org', adminEmail: 'not-an-email' });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/email/i);
    });

    test('rejects signup when email is already registered', async () => {
      // First create a user with this email
      await pool.execute(
        'INSERT INTO users (name, email, created_at) VALUES (?, ?, NOW())',
        ['Existing User', uniqueEmail]
      );

      const res = await request(app)
        .post('/api/public/tenants/signup')
        .send({ orgName: 'Test Org', adminEmail: uniqueEmail, adminName: 'Admin' });

      expect(res.status).toBe(409);
      expect(res.body.error).toMatch(/already registered/i);

      // Cleanup
      await pool.execute('DELETE FROM users WHERE email = ?', [uniqueEmail]);
    });

    test('creates workspace when signup email is globally unused', async () => {
      const res = await request(app)
        .post('/api/public/tenants/signup')
        .send({
          orgName: 'Integration Test Org',
          slug: uniqueSlug,
          adminEmail: uniqueEmail,
          adminName: 'Integration Test Admin'
        });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        slug: uniqueSlug,
        name: 'Integration Test Org',
        status: 'trial',
        userId: expect.any(String),
        message: 'Workspace created successfully'
      });
      expect(res.body.tenantId).toBeTruthy();
    });
  });

  // ── GET /api/public/tenants/check-slug ──────────────────────────────────────

  describe('GET /api/public/tenants/check-slug', () => {
    afterAll(async () => {
      try {
        await pool.execute('DELETE FROM tenants WHERE slug = ?', [`check-slug-test-${Date.now()}`]);
      } catch (e) { console.error('cleanup failed:', e); }
    });

    test('returns available=true for a new unique slug', async () => {
      const slug = `check-slug-test-${Date.now()}`;
      const res = await request(app)
        .get('/api/public/tenants/check-slug')
        .query({ slug });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ available: true, slug });
    });

    test('returns available=false for an already-used slug', async () => {
      // First create a tenant with a known slug
      const knownSlug = `check-slug-used-${Date.now()}`;
      await pool.execute(
        `INSERT INTO tenants (id, name, slug, status, key_shard_1, created_at, updated_at)
         VALUES (UUID(), ?, ?, 'trial', ?, NOW(), NOW())`,
        [`Used Tenant ${Date.now()}`, knownSlug, '0'.repeat(64)]
      );

      const res = await request(app)
        .get('/api/public/tenants/check-slug')
        .query({ slug: knownSlug });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ available: false, slug: knownSlug });

      // Cleanup
      await pool.execute('DELETE FROM tenants WHERE slug = ?', [knownSlug]);
    });

    test('returns available=false for invalid slug format', async () => {
      const res = await request(app)
        .get('/api/public/tenants/check-slug')
        .query({ slug: 'INVALID UPPERCASE' });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ available: false, reason: 'invalid_format' });
    });
  });
});
