/**
 * Integration tests for roles/role.routes.js
 *
 * Real HTTP integration tests: actual Express app, real middleware, real controller,
 * real service → real database via Prisma.
 *
 * Run with:
 *   npm run test:infra:up
 *   npm run test:migrate
 *   npm test -- modules/roles/role.routes.integration.test.js
 */

import { randomUUID } from 'crypto';
import express from 'express';
import request from 'supertest';
import roleRoutes from './role.routes.js';
import prisma from '../../utils/prisma.js';

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('roles/role.routes.js — real HTTP integration', () => {
  let app;
  let tenantId;
  let userId;
  let userName;
  const createdRoleIds = [];

  // ── Auth helper ─────────────────────────────────────────────────────────────

  const authHeaders = () => ({
    'x-user-id': String(userId),
    'x-user-name': userName,
    'Content-Type': 'application/json',
  });

  // ── Fixtures ─────────────────────────────────────────────────────────────────

  beforeAll(async () => {
    tenantId = randomUUID();

    // Create tenant
    await prisma.tenants.create({
      data: {
        id: tenantId,
        name: 'Role Routes Test Tenant',
        slug: `role-test-${Date.now()}`,
        key_shard_1: '0'.repeat(64),
      },
    });

    // Create team
    const team = await prisma.teams.create({
      data: {
        name: 'Role Test Team',
        tenant_id: tenantId,
      },
    });

    // Create user
    const user = await prisma.users.create({
      data: {
        tenant_id: tenantId,
        name: 'Role Test User',
        email: `role-user-${Date.now()}@test.com`,
        team_id: team.id,
        employee_no: 'ROLE001',
      },
    });
    userId = user.id;
    userName = 'Role Test User';
  });

  afterAll(async () => {
    await prisma.roles.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.users.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.teams.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {});
    await prisma.tenants.delete({ where: { id: tenantId } }).catch(() => {});
    await prisma.$disconnect();
  });

  // ── Setup ─────────────────────────────────────────────────────────────────────

  beforeEach(() => {
    app = express();
    app.use(express.json());
    // Inject tenant and user context directly on req
    app.use((req, _res, next) => {
      req.resolvedTenant = { id: tenantId };
      req.auth = {
        tenantId,
        pageAccess: [],
      };
      req.headers['x-user-id'] = String(userId);
      req.headers['x-user-name'] = userName;
      next();
    });
    app.use('/api/roles', roleRoutes);
  });

  // ── Roles CRUD ────────────────────────────────────────────────────────────────

  describe('Roles CRUD', () => {
    it('GET /api/roles returns roles array', async () => {
      const res = await request(app).get('/api/roles').set(authHeaders());
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('POST /api/roles creates a role and returns 201', async () => {
      const res = await request(app)
        .post('/api/roles')
        .set(authHeaders())
        .send({
          name: 'TestRole',
          description: 'Created by integration test',
          permissions: ['VIEW_DASHBOARD'],
        });

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      expect(res.body.name).toBe('TestRole');
      createdRoleIds.push(res.body.id);

      const role = await prisma.roles.findUnique({ where: { id: res.body.id } });
      expect(role).not.toBeNull();
      expect(role.name).toBe('TestRole');
    });

    it('POST /api/roles returns 400 when name is missing', async () => {
      const res = await request(app)
        .post('/api/roles')
        .set(authHeaders())
        .send({ description: 'No name provided' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Role name is required');
    });

    it('POST /api/roles returns 400 for reserved role name', async () => {
      const res = await request(app)
        .post('/api/roles')
        .set(authHeaders())
        .send({ name: 'LoggedInUser' });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/reserved/i);
    });

    it('PUT /api/roles/:id updates a role', async () => {
      // Create a role first
      const role = await prisma.roles.create({
        data: {
          tenant_id: tenantId,
          name: `UpdateRole_${Date.now()}`,
          description: 'Original description',
          permissions: [],
          page_access: [],
        },
      });
      createdRoleIds.push(role.id);

      const res = await request(app)
        .put(`/api/roles/${role.id}`)
        .set(authHeaders())
        .send({ name: role.name, description: 'Updated description' });

      expect(res.status).toBe(200);
      expect(res.body.description).toBe('Updated description');
    });

    it('PUT /api/roles/:id returns 404 for non-existent role', async () => {
      const fakeId = 999999;
      const res = await request(app)
        .put(`/api/roles/${fakeId}`)
        .set(authHeaders())
        .send({ name: 'SomeName' });

      expect(res.status).toBe(404);
    });

    it('PUT /api/roles/:id returns 400 when name is missing', async () => {
      const role = await prisma.roles.create({
        data: {
          tenant_id: tenantId,
          name: `MissingName_${Date.now()}`,
          permissions: [],
          page_access: [],
        },
      });
      createdRoleIds.push(role.id);

      const res = await request(app)
        .put(`/api/roles/${role.id}`)
        .set(authHeaders())
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Role name is required');
    });

    it('DELETE /api/roles/:id deletes a role', async () => {
      const role = await prisma.roles.create({
        data: {
          tenant_id: tenantId,
          name: `DeleteRole_${Date.now()}`,
          permissions: [],
          page_access: [],
        },
      });
      // Don't push to createdRoleIds since we're deleting it

      const res = await request(app).delete(`/api/roles/${role.id}`).set(authHeaders());
      expect(res.status).toBe(200);

      const deleted = await prisma.roles.findUnique({ where: { id: role.id } });
      expect(deleted).toBeNull();
    });

    it('DELETE /api/roles/:id returns 404 for non-existent role', async () => {
      const fakeId = 999999;
      const res = await request(app).delete(`/api/roles/${fakeId}`).set(authHeaders());
      expect(res.status).toBe(404);
    });

    it('DELETE /api/roles/:id returns 403 for protected role', async () => {
      // Create a protected role (from ROLES_PROTECTED_FROM_DELETE)
      const role = await prisma.roles.create({
        data: {
          tenant_id: tenantId,
          name: 'Admin',
          permissions: [],
          page_access: [],
        },
      });
      // Don't delete it, just test the endpoint
      createdRoleIds.push(role.id);

      const res = await request(app)
        .delete(`/api/roles/${role.id}`)
        .set(authHeaders())
        .send({ protected: true });

      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/protected/i);
    });
  });

  // ── Permission Catalog ────────────────────────────────────────────────────────

  describe('Permission Catalog', () => {
    it('GET /api/roles/permission-catalog returns permission catalog', async () => {
      const res = await request(app).get('/api/roles/permission-catalog').set(authHeaders());
      expect(res.status).toBe(200);
      // The catalog should have a structure with permissions
      expect(res.body).toBeDefined();
      expect(typeof res.body).toBe('object');
    });
  });

  // ── Export / Import Snapshot ──────────────────────────────────────────────────

  describe('Export / Import Snapshot', () => {
    it('GET /api/roles/export/snapshot returns snapshot', async () => {
      const res = await request(app).get('/api/roles/export/snapshot').set(authHeaders());
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('version');
      expect(res.body).toHaveProperty('exportedAt');
      expect(res.body).toHaveProperty('roles');
      expect(Array.isArray(res.body.roles)).toBe(true);
    });

    it('POST /api/roles/import/snapshot imports roles', async () => {
      const snapshot = {
        version: 1,
        roles: [
          {
            name: `ImportRole_${Date.now()}`,
            description: 'Imported role',
            permissions: ['VIEW_REPORTS'],
            page_access: ['VIEW_REPORTS'],
          },
        ],
      };

      const res = await request(app)
        .post('/api/roles/import/snapshot')
        .set(authHeaders())
        .send(snapshot);

      expect(res.status).toBe(200);
      expect(res.body.applied).toBe(1);
      expect(res.body.message).toContain('imported');
    });

    it('POST /api/roles/import/snapshot returns 400 for invalid version', async () => {
      const res = await request(app)
        .post('/api/roles/import/snapshot')
        .set(authHeaders())
        .send({ version: 99, roles: [{ name: 'Test' }] });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Invalid snapshot version');
    });

    it('POST /api/roles/import/snapshot returns 400 for empty roles array', async () => {
      const res = await request(app)
        .post('/api/roles/import/snapshot')
        .set(authHeaders())
        .send({ version: 1, roles: [] });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('non-empty');
    });
  });
});
