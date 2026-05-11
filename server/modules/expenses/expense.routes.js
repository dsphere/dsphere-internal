import express from 'express';
import * as expenseController from './expense.controller.js';

const router = express.Router();

// Claims
router.get('/', expenseController.getClaims);
router.post('/', expenseController.createClaim);
router.put('/:id', expenseController.updateClaim);
router.delete('/:id', expenseController.deleteClaim);

// Categories
router.get('/categories', expenseController.getCategories);
router.post('/categories', expenseController.createCategory);
router.put('/categories/:id', expenseController.updateCategory);
router.post('/categories/:id/generate-icons', expenseController.generateCategoryIcons);
router.delete('/categories/:id', expenseController.deleteCategory);

// Limits
router.get('/limits', expenseController.getLimits);
router.post('/limits', expenseController.saveLimit);

export default router;
