/**
 * 病假审批动作：仅需登录，由 `applyTaskAction` + `canAuthorizePendingStep` 鉴权（与年假审批一致）。
 * 挂载在 `/api/hr/sick-leave` 且先于 `requireApiPermission('HR')` 的全局 `/api/hr`，以便主管链等非 HR 模块权限用户可审批。
 */
import express from 'express';
import * as controller from './hr.controller.js';

const router = express.Router();

router.post('/:id/approve', controller.approveSickLeave);
router.post('/:id/reject', controller.rejectSickLeave);

export default router;
