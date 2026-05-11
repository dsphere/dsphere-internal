import express from 'express';
import announcementController from './announcement.controller.js';

const router = express.Router();

// GET /active is registered in index.js (before global gate) so all logged-in users can read active list.

router.get('/', announcementController.getAll);
router.get('/:id', announcementController.getById);
router.post('/', announcementController.create);
router.put('/:id', announcementController.update);
router.delete('/:id', announcementController.delete);

export default router;
