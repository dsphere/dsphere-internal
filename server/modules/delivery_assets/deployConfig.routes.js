import express from 'express';
import deployConfigController from './deployConfig.controller.js';

const router = express.Router();

router.get('/active', deployConfigController.getActive);
router.get('/', deployConfigController.getAll);
router.get('/:id', deployConfigController.getById);
router.post('/', deployConfigController.create);
router.put('/:id', deployConfigController.update);
router.delete('/:id', deployConfigController.delete);

export default router;
