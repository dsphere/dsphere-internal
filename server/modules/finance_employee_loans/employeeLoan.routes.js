import express from 'express';
import * as c from './employeeLoan.controller.js';
import { evaluateApiPermissionForRequest, requireApiPermission } from '../../middleware/pageAccess.js';

const router = express.Router();
const EMPLOYEE_LOAN_API_MODULES = ['EXPENSE_CLAIM', 'APPROVAL_CENTER'];

/**
 * Self-service applicant actions (`submit` / `withdraw`) should be available to users
 * with read-level access; controller/service ownership checks still enforce row-level safety.
 */
function requireEmployeeLoanReadOrEdit(req, res, next) {
    const canRead = evaluateApiPermissionForRequest(req, EMPLOYEE_LOAN_API_MODULES, 'READ');
    const canEdit = evaluateApiPermissionForRequest(req, EMPLOYEE_LOAN_API_MODULES, 'EDIT');
    if (canRead || canEdit) return next();
    return res.status(403).json({
        error: 'Forbidden: insufficient page access permission',
        errorCode: 'INSUFFICIENT_PAGE_ACCESS'
    });
}

router.post('/advances/:id/submit', requireEmployeeLoanReadOrEdit, c.submitAdvance);
router.post('/advances/:id/withdraw', requireEmployeeLoanReadOrEdit, c.withdrawAdvance);
router.post('/writeoffs/:id/submit', requireEmployeeLoanReadOrEdit, c.submitWriteoff);
router.post('/writeoffs/:id/withdraw', requireEmployeeLoanReadOrEdit, c.withdrawWriteoff);

router.use(requireApiPermission(EMPLOYEE_LOAN_API_MODULES));

router.get('/advances/eligible-for-writeoff', c.eligibleForWriteoff);

router.get('/advances', c.listAdvances);
router.get('/advances/:id', c.getAdvance);
router.get('/advances/:id/pdf', c.downloadAdvancePdf);
router.post('/advances', c.createAdvance);
router.put('/advances/:id', c.updateAdvance);
router.delete('/advances/:id', c.deleteAdvance);
router.post('/advances/:id/approve', c.approveAdvance);
router.post('/advances/:id/reject', c.rejectAdvance);
router.post('/advances/:id/confirm-paid', c.confirmPaid);

router.get('/writeoffs', c.listWriteoffs);
router.get('/writeoffs/:id', c.getWriteoff);
router.get('/writeoffs/:id/pdf', c.downloadWriteoffPdf);
router.post('/writeoffs', c.createWriteoff);
router.put('/writeoffs/:id', c.updateWriteoff);
router.post('/writeoffs/:id/approve', c.approveWriteoff);
router.post('/writeoffs/:id/reject', c.rejectWriteoff);

export default router;
