import express from 'express';
import { updateContact, batchCreateContacts, deleteContact } from './contact.controller.js';

const router = express.Router();

router.put('/:id', updateContact);
router.post('/batch', batchCreateContacts);
router.delete('/:id', deleteContact);

export default router;
