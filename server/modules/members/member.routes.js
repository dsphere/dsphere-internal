import express from 'express';
import * as memberController from './member.controller.js';

const router = express.Router();

router.get('/okr-directory', memberController.getOkrDirectoryMembers);
router.get('/simple-directory', memberController.getSimpleDirectoryMembers);
router.get('/customer-directory', memberController.getCustomerDirectoryMembers);
router.get('/paginated', memberController.getMembersPaginated);
router.get('/', memberController.getAllMembers);
router.post('/', memberController.createMember);
router.put('/:id', memberController.updateMember);
router.delete('/:id', memberController.deleteMember);

export default router;
