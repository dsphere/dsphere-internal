import express from 'express';
import clientPackageController from './clientPackage.controller.js';

const router = express.Router();

router.get('/', clientPackageController.getAll);
router.get('/:id', clientPackageController.getById);
router.post('/', clientPackageController.create);
router.put('/:id', clientPackageController.update);
router.delete('/:id', clientPackageController.delete);

export default router;
