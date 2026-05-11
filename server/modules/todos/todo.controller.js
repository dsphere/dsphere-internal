import * as todoService from './todo.service.js';

/**
 * Todo Controller
 * REST API routes:
 *   router.get('/count', getTodoCount)  // req.auth, tenantId filter
 *   router.get('/summary', getTodoSummary)
 *   router.get('/', getTodos)
 *   router.get('/:id/followups', getTodoFollowUps)
 *   router.post('/', createTodo)
 *   router.put('/:id', updateTodo)
 *   router.delete('/:id', deleteTodo)
 *   router.put('/follow-ups/:followUpId', updateTodoFollowUp)
 *   router.delete('/follow-ups/:followUpId', deleteTodoFollowUp)
 *   router.post('/:todoId/follow-ups', createTodoFollowUp)
 */

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

/**
 * GET /api/todos
 */
export const getTodos = async (req, res) => {
  try {
    const { projectId, assignedTo } = req.query;
    const tenantId = tenantIdFromReq(req);
    const todos = await todoService.getTodos(projectId, assignedTo, tenantId);
    res.json(todos);
  } catch (error) {
    console.error('Error fetching todos:', error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({ error: error.message || 'Failed to fetch todos' });
  }
};

/**
 * GET /api/todos/count
 */
export const getTodoCount = async (req, res) => {
  try {
    const { assignedTo, status } = req.query;
    const tenantId = tenantIdFromReq(req);
    const count = await todoService.getTodoCount(assignedTo, status || 'Pending', tenantId);
    res.json({ count });
  } catch (error) {
    console.error('Error fetching todo count:', error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({ error: error.message || 'Failed to fetch todo count' });
  }
};

/**
 * GET /api/todos/summary
 */
export const getTodoSummary = async (req, res) => {
  try {
    const { assignedTo, todayDate } = req.query;
    const tenantId = tenantIdFromReq(req);
    const summary = await todoService.getTodoSummary(assignedTo, todayDate || null, tenantId);
    res.json(summary);
  } catch (error) {
    console.error('Error fetching todo summary:', error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({ error: error.message || 'Failed to fetch todo summary' });
  }
};

/**
 * POST /api/todos
 */
export const createTodo = async (req, res) => {
  try {
    const userName = req.headers['x-user-name'] || 'System';
    const userId = req.headers['x-user-id'];
    const tenantId = tenantIdFromReq(req);
    const todo = await todoService.createTodo(req.body, userName, userId, tenantId);
    res.json(todo);
  } catch (error) {
    console.error('Error creating todo:', error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({ error: error.message || 'Failed to create todo' });
  }
};

/**
 * PUT /api/todos/:id
 */
export const updateTodo = async (req, res) => {
  try {
    const { id } = req.params;
    const userName = req.headers['x-user-name'] || 'System';
    const userId = req.headers['x-user-id'];
    const tenantId = tenantIdFromReq(req);
    const todo = await todoService.updateTodo(id, req.body, userName, userId, tenantId);
    res.json(todo);
  } catch (error) {
    console.error('Error updating todo:', error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({ error: error.message || 'Failed to update todo' });
  }
};

/**
 * DELETE /api/todos/:id
 */
export const deleteTodo = async (req, res) => {
  try {
    const { id } = req.params;
    const userName = req.headers['x-user-name'] || 'System';
    const tenantId = tenantIdFromReq(req);
    await todoService.deleteTodo(id, userName, tenantId);
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting todo:', error);
    if (error.message === 'Todo not found') {
      res.status(404).json({ error: 'Todo not found' });
    } else {
      const statusCode = error.statusCode || 500;
      res.status(statusCode).json({ error: error.message || 'Failed to delete todo' });
    }
  }
};

export const getTodoFollowUps = async (req, res) => {
  try {
    const todoId = req.params.todoId ?? req.params.id;
    const tenantId = tenantIdFromReq(req);
    const list = await todoService.getTodoFollowUps(todoId, tenantId);
    res.json(list);
  } catch (error) {
    console.error('Error fetching todo follow-ups:', error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({ error: error.message || 'Failed to fetch follow-ups' });
  }
};

export const createTodoFollowUp = async (req, res) => {
  try {
    const userId = req.headers['x-user-id'];
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const todoId = req.params.todoId ?? req.params.id;
    const { content } = req.body || {};
    const tenantId = tenantIdFromReq(req);
    const row = await todoService.createTodoFollowUp(userId, content, todoId, tenantId);
    res.status(201).json(row);
  } catch (error) {
    if (error.message === 'Todo not found') return res.status(404).json({ error: 'Todo not found' });
    console.error('Error creating todo follow-up:', error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({ error: error.message || 'Failed to create follow-up' });
  }
};

export const updateTodoFollowUp = async (req, res) => {
  try {
    const userId = req.headers['x-user-id'];
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const { followUpId } = req.params;
    const { content } = req.body || {};
    const tenantId = tenantIdFromReq(req);
    const row = await todoService.updateTodoFollowUp(userId, followUpId, content, tenantId);
    res.json(row);
  } catch (error) {
    if (error.message === 'Unauthorized') return res.status(403).json({ error: 'Unauthorized' });
    if (error.message === 'Follow-up not found') return res.status(404).json({ error: 'Follow-up not found' });
    console.error('Error updating todo follow-up:', error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({ error: error.message || 'Failed to update follow-up' });
  }
};

export const deleteTodoFollowUp = async (req, res) => {
  try {
    const userId = req.headers['x-user-id'];
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const { followUpId } = req.params;
    const tenantId = tenantIdFromReq(req);
    await todoService.deleteTodoFollowUp(userId, followUpId, tenantId);
    res.json({ success: true });
  } catch (error) {
    if (error.message === 'Unauthorized') return res.status(403).json({ error: 'Unauthorized' });
    if (error.message === 'Follow-up not found') return res.status(404).json({ error: 'Follow-up not found' });
    console.error('Error deleting todo follow-up:', error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({ error: error.message || 'Failed to delete follow-up' });
  }
};
