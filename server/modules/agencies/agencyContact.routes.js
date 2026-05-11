import express from 'express';
import { 
  updateAgencyContact, 
  deleteAgencyContact 
} from './agency.controller.js';

const router = express.Router();

// Routes for /api/agency-contacts
router.put('/:id', updateAgencyContact);
router.delete('/:id', deleteAgencyContact);

export default router;
