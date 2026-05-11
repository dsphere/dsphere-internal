import express from 'express';
import codeBranchController from './codeBranch.controller.js';

const router = express.Router();

router.get('/active', codeBranchController.getActive);
router.get('/', codeBranchController.getAll);
router.get('/:id', codeBranchController.getById);
router.post('/', codeBranchController.create);
router.put('/:id', codeBranchController.update);
router.delete('/:id', codeBranchController.delete);

export default router;
