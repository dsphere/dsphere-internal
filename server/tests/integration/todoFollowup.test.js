import { jest } from '@jest/globals';
import request from 'supertest';
import { app } from '../../index.js';
import pool from '../../db.js';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Todo Followup Integration Tests', () => {
  let actorId;
  let watcherId;
  let customerId;
  let projectId;
  let todoId;

  beforeAll(async () => {
    await pool.query('DELETE FROM notifications WHERE title = ?', ['项目待办最新跟进']);
    await pool.query('DELETE FROM todo_followups');
    await pool.query('DELETE FROM todos');
    await pool.query("DELETE FROM sales_project WHERE name LIKE 'TodoFollowupInteg-%'");
    await pool.query("DELETE FROM customers WHERE company_name LIKE 'TodoFollowupInteg-%'");
    await pool.query("DELETE FROM users WHERE email IN ('todo-followup-actor@example.com','todo-followup-watcher@example.com')");

    const [userActor] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
      ['Todo Followup Actor', 'todo-followup-actor@example.com', 'hash', '[]']
    );
    actorId = userActor.insertId;

    const [userWatcher] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role_ids) VALUES (?, ?, ?, ?)',
      ['Todo Followup Watcher', 'todo-followup-watcher@example.com', 'hash', '[]']
    );
    watcherId = userWatcher.insertId;

    const [customer] = await pool.query(
      'INSERT INTO customers (company_name, short_name, status, sales_channel) VALUES (?, ?, ?, ?)',
      ['TodoFollowupInteg-Customer', 'TFI', 'New', 'Direct Selling']
    );
    customerId = customer.insertId;

    const [project] = await pool.query(
      'INSERT INTO sales_project (customer_id, name, status, sales_phase, delivery_status) VALUES (?, ?, ?, ?, ?)',
      [customerId, 'TodoFollowupInteg-Project', 'Planning', 'Initiating', 'Not Started']
    );
    projectId = project.insertId;
  });

  afterAll(async () => {
    await pool.query('DELETE FROM notifications WHERE title = ?', ['项目待办最新跟进']);
    await pool.query('DELETE FROM todo_followups');
    await pool.query('DELETE FROM todos');
    await pool.query('DELETE FROM sales_project WHERE id = ?', [projectId]);
    await pool.query('DELETE FROM customers WHERE id = ?', [customerId]);
    await pool.query('DELETE FROM users WHERE id IN (?, ?)', [actorId, watcherId]);
  });

  test('supports followerIds and followup notification to watchers', async () => {
    const createRes = await request(app)
      .post('/api/todos')
      .set('x-user-id', String(actorId))
      .set('x-user-name', 'Todo Followup Actor')
      .set('x-user-role', 'Admin')
      .send({
        title: 'Todo Followup Integ Item',
        projectId: String(projectId),
        assignedTo: String(actorId),
        followerIds: [String(actorId), String(watcherId)],
        status: 'Pending'
      });

    expect(createRes.status).toBe(200);
    expect(Array.isArray(createRes.body.followerIds)).toBe(true);
    expect(createRes.body.followerIds).toEqual(expect.arrayContaining([String(actorId), String(watcherId)]));
    todoId = String(createRes.body.id);

    const listRes = await request(app)
      .get(`/api/todos?projectId=${projectId}`)
      .set('x-user-id', String(actorId))
      .set('x-user-name', 'Todo Followup Actor')
      .set('x-user-role', 'Admin');

    expect(listRes.status).toBe(200);
    const listed = listRes.body.find((t) => String(t.id) === String(todoId));
    expect(listed).toBeTruthy();
    expect(listed.followerIds).toEqual(expect.arrayContaining([String(actorId), String(watcherId)]));

    const followupContent = '这是一条新的待办跟进';
    const createFollowupRes = await request(app)
      .post(`/api/todos/${todoId}/followups`)
      .set('x-user-id', String(actorId))
      .set('x-user-name', 'Todo Followup Actor')
      .set('x-user-role', 'Admin')
      .send({ content: followupContent });

    expect(createFollowupRes.status).toBe(201);
    expect(createFollowupRes.body.content).toBe(followupContent);

    const followupsRes = await request(app)
      .get(`/api/todos/${todoId}/followups`)
      .set('x-user-id', String(actorId))
      .set('x-user-name', 'Todo Followup Actor')
      .set('x-user-role', 'Admin');

    expect(followupsRes.status).toBe(200);
    expect(Array.isArray(followupsRes.body)).toBe(true);
    expect(followupsRes.body.some((f) => f.content === followupContent)).toBe(true);

    const [notificationRows] = await pool.query(
      'SELECT user_id, title, message FROM notifications WHERE title = ? AND JSON_EXTRACT(metadata, "$.todo_id") = ?',
      ['项目待办最新跟进', Number(todoId)]
    );
    expect(notificationRows.some((n) => Number(n.user_id) === Number(watcherId))).toBe(true);
    expect(notificationRows.some((n) => Number(n.user_id) === Number(actorId))).toBe(false);
    const watcherNotification = notificationRows.find((n) => Number(n.user_id) === Number(watcherId));
    expect(String(watcherNotification.message || '')).toContain('项目名称：TodoFollowupInteg-Project');
    expect(String(watcherNotification.message || '')).toContain('待办事项标题：Todo Followup Integ Item');
    expect(String(watcherNotification.message || '')).toContain(`最新跟进内容：${followupContent}`);
  });

  test('handles empty followup content gracefully', async () => {
    const res = await request(app)
      .post(`/api/todos/${todoId}/followups`)
      .set('x-user-id', String(actorId))
      .set('x-user-name', 'Todo Followup Actor')
      .set('x-user-role', 'Admin')
      .send({ content: '' });
    expect([201, 400]).toContain(res.status);
  });

  test('handles nonexistent todo for followups', async () => {
    const res = await request(app)
      .get('/api/todos/999999/followups')
      .set('x-user-id', String(actorId))
      .set('x-user-name', 'Todo Followup Actor')
      .set('x-user-role', 'Admin');
    expect([200, 404]).toContain(res.status);
  });
});
