import express from 'express';
import { licenseController } from './license.controller.js';

const router = express.Router();

// Authorization: `app.use('/api/license', requireApiPermission('LICENSE'), licenseRoutes)` in index.js (see document-prd/modules/access-control/inventory.md).

router.post('/resource/import', licenseController.importResourceVersion);
router.get('/resource/list', licenseController.listResourceVersions);
router.get('/resource/:id', licenseController.getResourceVersion);
router.put('/resource/:id', licenseController.updateResourceVersion);
router.delete('/resource/:id', licenseController.deleteResourceVersion);
router.get('/license/presets', licenseController.listLicensePresets);
router.post('/license/presets', licenseController.createLicensePreset);
router.put('/license/presets/:id', licenseController.updateLicensePreset);
router.delete('/license/presets/:id', licenseController.deleteLicensePreset);
router.post('/license/import-txt', licenseController.importLicenseFromTxt);
router.get('/license', licenseController.listLicenseRecords);
router.post('/license', licenseController.createLicenseRecord);
router.put('/license/:id', licenseController.updateLicenseRecord);
router.delete('/license/:id', licenseController.deleteLicenseRecord);
router.get('/license/:id/download', licenseController.downloadLicenseRecord);

export default router;
