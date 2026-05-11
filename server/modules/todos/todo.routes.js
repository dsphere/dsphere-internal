import express from 'express';
import * as todoController from './todo.controller.js';

const router = express.Router();

router.get('/count', todoController.getTodoCount);
router.get('/summary', todoController.getTodoSummary);
router.put('/follow-ups/:followUpId', todoController.updateTodoFollowUp);
router.delete('/follow-ups/:followUpId', todoController.deleteTodoFollowUp);
router.get('/:todoId/follow-ups', todoController.getTodoFollowUps);
router.post('/:todoId/follow-ups', todoController.createTodoFollowUp);
router.get('/', todoController.getTodos);
router.get('/:id/followups', todoController.getTodoFollowUps);
router.post('/:id/followups', todoController.createTodoFollowUp);
router.post('/', todoController.createTodo);
router.put('/:id', todoController.updateTodo);
router.delete('/:id', todoController.deleteTodo);

export default router;
