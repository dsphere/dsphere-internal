import express from 'express';
import * as settingsController from './settings.controller.js';

const router = express.Router();

router.get('/', settingsController.getSystemSettings);
router.post('/', settingsController.saveSystemSettings);

router.get('/bank-accounts', settingsController.getCompanyBankAccounts);
router.post('/bank-accounts', settingsController.createCompanyBankAccount);
router.put('/bank-accounts/:id', settingsController.updateCompanyBankAccount);
router.delete('/bank-accounts/:id', settingsController.deleteCompanyBankAccount);

router.get('/export', settingsController.exportSystemData);
router.post('/import', settingsController.importSystemData);

export default router;
