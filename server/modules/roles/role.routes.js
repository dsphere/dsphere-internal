import express from 'express';
import * as roleController from './role.controller.js';

const router = express.Router();

router.get('/', roleController.getAllRoles);
router.get('/permission-catalog', roleController.getPermissionCatalog);
router.get('/export/snapshot', roleController.exportRolesSnapshot);
router.post('/import/snapshot', roleController.importRolesSnapshot);
router.post('/', roleController.createRole);
router.put('/:id', roleController.updateRole);
router.delete('/:id', roleController.deleteRole);

export default router;
