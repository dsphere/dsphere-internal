import express from 'express';
import serviceImageController from './serviceImage.controller.js';

const router = express.Router();

router.get('/', serviceImageController.getAll);
router.get('/:id', serviceImageController.getById);
router.post('/', serviceImageController.create);
router.put('/:id', serviceImageController.update);
router.delete('/:id', serviceImageController.delete);

export default router;
