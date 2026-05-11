import express from 'express';
import { 
  getAgencies, 
  createAgency, 
  updateAgency, 
  deleteAgency, 
  createAgencyContact 
} from './agency.controller.js';

const router = express.Router();

router.get('/', getAgencies);
router.post('/', createAgency);
router.put('/:id', updateAgency);
router.delete('/:id', deleteAgency);

// Nested contact creation route: /api/agencies/:id/contacts
router.post('/:id/contacts', createAgencyContact);

export default router;
