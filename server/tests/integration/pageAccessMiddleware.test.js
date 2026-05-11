import express from 'express';
import request from 'supertest';
import {
  requireApiPermission,
  requireAnyPageAccess,
  requireAuthenticatedActor,
  allowAutomationSecretOrApiPermission,
} from '../../middleware/pageAccess.js';

// jest.mock('../../middleware/pageAccess.js') // Edge case: mock middleware

describe('Page Access Middleware Integration', () => {
  test('returns 403 when x-user-page-access lacks required permission', async () => {
    const app = express();
    app.get('/api/protected-dashboard', requireAnyPageAccess('DASHBOARD'), (_req, res) => {
      res.status(200).json({ ok: true });
    });

    const response = await request(app)
      .get('/api/protected-dashboard')
      .set('x-user-role', encodeURIComponent('Sales'))
      .set('x-user-page-access', JSON.stringify(['LIST', 'PROJECTS']));

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: 'Forbidden: insufficient page access permission',
      errorCode: 'INSUFFICIENT_PAGE_ACCESS',
    });
  });

  test('allows API_HR_READ when route requires HR', async () => {
    const app = express();
    app.get('/api/protected-hr', requireAnyPageAccess('HR'), (_req, res) => {
      res.status(200).json({ ok: true });
    });

    const response = await request(app)
      .get('/api/protected-hr')
      .set('x-user-role', encodeURIComponent('LoggedInUser'))
      .set('x-user-page-access', JSON.stringify(['API_HR_READ']));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
  });

  test('returns 403 when unauthenticated gate has empty x-user-page-access (no attachActorAuth)', async () => {
    const app = express();
    app.get('/api/protected', requireApiPermission('TICKETS'), (_req, res) => {
      res.status(200).json({ ok: true });
    });

    const response = await request(app)
      .get('/api/protected')
      .set('x-user-id', '1')
      .set('x-user-role', encodeURIComponent('Admin'))
      .set('x-user-page-access', JSON.stringify([]));

    expect(response.status).toBe(403);
  });

  test('when req.auth.pageAccess is set, forged x-user-page-access is ignored', async () => {
    const app = express();
    app.use((req, res, next) => {
      req.auth = { userId: 42, pageAccess: ['LIST'] };
      next();
    });
    app.get('/api/protected', requireApiPermission('TICKETS'), (_req, res) => {
      res.status(200).json({ ok: true });
    });

    const response = await request(app)
      .get('/api/protected')
      .set('x-user-id', '42')
      .set('x-user-page-access', JSON.stringify(['TICKETS']));

    expect(response.status).toBe(403);
  });

  test('requireAuthenticatedActor returns 401 without req.auth.userId', async () => {
    const app = express();
    app.post('/api/logs', requireAuthenticatedActor, (_req, res) => {
      res.status(200).json({ ok: true });
    });

    const response = await request(app).post('/api/logs').send({ logs: [] });

    expect(response.status).toBe(401);
  });

  test('requireAuthenticatedActor allows when req.auth.userId set', async () => {
    const app = express();
    app.use((req, res, next) => {
      req.auth = { userId: 7 };
      next();
    });
    app.post('/api/logs', requireAuthenticatedActor, (_req, res) => {
      res.status(200).json({ ok: true });
    });

    const response = await request(app).post('/api/logs').set('x-user-id', '7').send({ logs: [] });

    expect(response.status).toBe(200);
  });

  test('requireApiPermission MEMBERS denies when pageAccess lacks API_MEMBERS_READ', async () => {
    const app = express();
    app.use((req, res, next) => {
      req.auth = { userId: 1, pageAccess: ['API_TICKETS_READ'] };
      next();
    });
    app.get('/api/members', requireApiPermission('MEMBERS'), (_req, res) => {
      res.status(200).json({ ok: true });
    });

    const response = await request(app).get('/api/members').set('x-user-id', '1');

    expect(response.status).toBe(403);
  });

  test('allows GET when user has API_* READ key only', async () => {
    const app = express();
    app.get('/api/x', requireApiPermission('TICKETS'), (_req, res) => {
      res.status(200).json({ ok: true });
    });

    const response = await request(app)
      .get('/api/x')
      .set('x-user-page-access', JSON.stringify(['API_TICKETS_READ']));

    expect(response.status).toBe(200);
  });

  test('requireAnyPageAccess is an alias of requireApiPermission', () => {
    expect(requireAnyPageAccess).toBe(requireApiPermission);
  });

  describe('allowAutomationSecretOrApiPermission', () => {
    const SECRET = 'dsphere-automation-secret';

    test('403 MISSING_PAGE_ACCESS when no automation header and no page access', async () => {
      const app = express();
      app.post(
        '/api/automation/t',
        allowAutomationSecretOrApiPermission,
        (_req, res) => res.status(200).json({ ok: true })
      );

      const response = await request(app).post('/api/automation/t').send({});

      expect(response.status).toBe(403);
      expect(response.body.errorCode).toBe('MISSING_PAGE_ACCESS');
    });

    test('allows POST when x-automation-secret matches built-in value', async () => {
      const app = express();
      app.post(
        '/api/automation/t',
        allowAutomationSecretOrApiPermission,
        (_req, res) => res.status(200).json({ ok: true })
      );

      const response = await request(app)
        .post('/api/automation/t')
        .set('x-automation-secret', SECRET)
        .send({});

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ ok: true });
    });

    test('allows POST when Authorization Bearer matches built-in value', async () => {
      const app = express();
      app.post(
        '/api/automation/t',
        allowAutomationSecretOrApiPermission,
        (_req, res) => res.status(200).json({ ok: true })
      );

      const response = await request(app)
        .post('/api/automation/t')
        .set('Authorization', `Bearer ${SECRET}`)
        .send({});

      expect(response.status).toBe(200);
    });

    test('allows POST when x-automation-secret has surrounding whitespace (trim)', async () => {
      const app = express();
      app.post(
        '/api/automation/t',
        allowAutomationSecretOrApiPermission,
        (_req, res) => res.status(200).json({ ok: true })
      );

      const response = await request(app)
        .post('/api/automation/t')
        .set('x-automation-secret', `  ${SECRET}  `)
        .send({});

      expect(response.status).toBe(200);
    });

    test('403 when automation header wrong and no page access', async () => {
      const app = express();
      app.post(
        '/api/automation/t',
        allowAutomationSecretOrApiPermission,
        (_req, res) => res.status(200).json({ ok: true })
      );

      const response = await request(app)
        .post('/api/automation/t')
        .set('x-automation-secret', 'wrong')
        .send({});

      expect(response.status).toBe(403);
    });
  });
});

