import express from 'express';
import * as c from './counterpartyEntities.controller.js';

const router = express.Router();

router.get('/for-expense', c.listForExpense);
router.get('/export', c.exportSnapshot);
router.post('/import', c.importSnapshot);
router.get('/', c.list);
router.put('/accounts/:accountId', c.updateAccount);
router.get('/:id/accounts', c.listAccounts);
router.post('/:id/accounts', c.createAccount);
router.post('/', c.create);
router.put('/:id', c.update);
router.delete('/:id', c.remove);
router.get('/:id', c.getById);

export default router;
