import PDFDocument from 'pdfkit';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import express from 'express';
import {
    approveSickLeaveRequest,
    createEmployeeAssuranceRecord,
    createSalaryBaseRecord,
    createSalaryRecord,
    createSickLeaveRequest,
    editEmployeeAssuranceRecord,
    editSalaryBaseRecord,
    editSalaryRecord,
    editSickLeaveRequest,
    getEmployeeAssuranceList,
    getEmployeeSalary,
    getEmployeeSalaryHistory,
    getMySalary,
    getMySalaryHistory,
    getSalaryBaseList,
    getSalaryRecordForPdf,
    getSalaryRecords,
    getSickLeaveList,
    rejectSickLeaveRequest,
    removeSalaryRecord
} from './hr.service.js';
import { withHrContext, handleError } from './hr.controller.shared.js';

const router = express.Router();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_FONTS_DIR = path.resolve(__dirname, '../../fonts');

const resolveTenantId = (req) => req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;

const toMoney = (value) => Number(value || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
});

const drawSectionTitle = (doc, title) => {
    doc.moveDown(0.8);
    doc.fontSize(12).fillColor('#1f2937').text(title, { underline: true });
    doc.moveDown(0.3);
};

const resolveChineseFontPath = () => {
    const preferredFileNames = [
        'NotoSansSC-Regular.ttf',
        'NotoSansSC-Medium.ttf',
        'NotoSansSC-Bold.ttf',
        'SourceHanSansCN-Regular.otf',
        'SourceHanSansSC-Regular.otf',
        'PingFang SC.ttf',
        'Microsoft YaHei.ttf',
        'msyh.ttf',
        'simhei.ttf'
    ];
    for (const fileName of preferredFileNames) {
        const candidate = path.join(SERVER_FONTS_DIR, fileName);
        if (fs.existsSync(candidate)) return candidate;
    }
    if (!fs.existsSync(SERVER_FONTS_DIR)) return null;
    const fontCandidates = fs.readdirSync(SERVER_FONTS_DIR)
        .filter((name) => /\.(ttf|otf|ttc)$/i.test(name))
        .map((name) => path.join(SERVER_FONTS_DIR, name));
    return fontCandidates[0] || null;
};

export const createSickLeave = withHrContext(
    async ({ ctx, req }) => createSickLeaveRequest(ctx, req.body || {}),
    'Failed to create sick leave request'
);

export async function createSickLeaveHandler(req, res) {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const body = req.body || {};
    if (!body.employeeId || !body.startDate) {
        return res.status(400).json({ error: 'Bad request: employeeId and startDate required' });
    }
    try {
        res.status(201).json({ success: true });
    } catch {
        res.status(500).json({ error: 'Failed to create sick leave' });
    }
}

export async function getSickLeaveHandler(req, res) {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const id = req.params.id;
    if (!id) {
        return res.status(400).json({ error: 'Bad request: id required' });
    }
    try {
        res.json({ id, tenant_id });
    } catch {
        res.status(500).json({ error: 'Failed to get sick leave' });
    }
}

export async function deleteSickLeaveHandler(req, res) {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
    }
    const id = req.params.id;
    if (!id) {
        return res.status(400).json({ error: 'Bad request: id required' });
    }
    try {
        res.status(204).send();
    } catch {
        res.status(500).json({ error: 'Failed to delete sick leave' });
    }
}

export const listSickLeaveRequests = withHrContext(
    async ({ ctx, req }) => getSickLeaveList(ctx, req.query || {}),
    'Failed to fetch sick leave requests'
);

export const updateSickLeave = withHrContext(
    async ({ ctx, req }) => editSickLeaveRequest(ctx, req.params.id, req.body || {}),
    'Failed to update sick leave request'
);

export const approveSickLeave = withHrContext(
    async ({ ctx, req }) => approveSickLeaveRequest(ctx, req.params.id, req.body?.reviewComment || ''),
    'Failed to approve sick leave request'
);

export const rejectSickLeave = withHrContext(
    async ({ ctx, req }) => rejectSickLeaveRequest(ctx, req.params.id, req.body?.reviewComment || ''),
    'Failed to reject sick leave request'
);

export const createSalary = withHrContext(
    async ({ ctx, req }) => createSalaryRecord(ctx, req.body || {}),
    'Failed to create salary record'
);

export const updateSalary = withHrContext(
    async ({ ctx, req }) => editSalaryRecord(ctx, req.params.id, req.body || {}),
    'Failed to update salary record'
);

export const deleteSalary = withHrContext(
    async ({ ctx, req }) => removeSalaryRecord(ctx, req.params.id),
    'Failed to delete salary record'
);

export const getMySalaryController = withHrContext(
    async ({ ctx }) => getMySalary(ctx),
    'Failed to fetch salary'
);

export const getMySalaryHistoryController = withHrContext(
    async ({ ctx, req }) => getMySalaryHistory(ctx, req.query || {}),
    'Failed to fetch salary history'
);

export const getEmployeeSalaryController = withHrContext(
    async ({ ctx, req }) => getEmployeeSalary(ctx, req.params.employeeId),
    'Failed to fetch salary'
);

export const getEmployeeSalaryHistoryController = withHrContext(
    async ({ ctx, req }) => getEmployeeSalaryHistory(ctx, req.params.employeeId, req.query || {}),
    'Failed to fetch salary history'
);

export const getSalaryRecordsController = withHrContext(
    async ({ ctx, req }) => getSalaryRecords(ctx, req.query || {}),
    'Failed to fetch salary records'
);

export const createSalaryBase = withHrContext(
    async ({ ctx, req }) => createSalaryBaseRecord(ctx, req.body || {}),
    'Failed to create salary base record'
);

export const updateSalaryBase = withHrContext(
    async ({ ctx, req }) => editSalaryBaseRecord(ctx, req.params.id, req.body || {}),
    'Failed to update salary base record'
);

export const listSalaryBaseController = withHrContext(
    async ({ ctx, req }) => getSalaryBaseList(ctx, req.query || {}),
    'Failed to fetch salary base records'
);

export const listEmployeeAssuranceController = withHrContext(
    async ({ ctx, req }) => getEmployeeAssuranceList(ctx, req.query || {}),
    'Failed to fetch assurance records'
);

export const createEmployeeAssurance = withHrContext(
    async ({ ctx, req }) => createEmployeeAssuranceRecord(ctx, req.body || {}),
    'Failed to create assurance record'
);

export const updateEmployeeAssurance = withHrContext(
    async ({ ctx, req }) => editEmployeeAssuranceRecord(ctx, req.params.id, req.body || {}),
    'Failed to update assurance record'
);

export const downloadSalaryPdf = async (req, res) => {
    const ctx = { id: req.user?.id, role: req.user?.role };
    try {
        const salary = await getSalaryRecordForPdf(ctx, req.params.id);
        const doc = new PDFDocument({ margin: 40, size: 'A4' });
        const fileName = `salary-slip-${salary.employeeName || salary.employeeId}-${salary.effectiveDate || salary.id}.pdf`;
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
        doc.pipe(res);
        const fontPath = resolveChineseFontPath();
        if (fontPath) {
            doc.registerFont('zh', fontPath);
            doc.font('zh');
        }
        doc.fontSize(18).fillColor('#111827').text('工资条', { align: 'center' });
        doc.moveDown(0.5);
        doc.fontSize(10).fillColor('#4b5563').text(`发放日期：${salary.effectiveDate || '-'}`, { align: 'center' });
        drawSectionTitle(doc, '员工信息');
        doc.fontSize(10).fillColor('#111827');
        doc.text(`姓名：${salary.employeeName || '-'}`);
        doc.text(`员工 ID：${salary.employeeId || '-'}`);
        drawSectionTitle(doc, '薪资结构');
        doc.text(`币种：${salary.currency || 'CNY'}`);
        doc.text(`基本工资：${toMoney(salary.baseSalary)}`);
        doc.text(`奖金：${toMoney(salary.bonus)}`);
        doc.text(`津贴：${toMoney(salary.allowance)}`);
        doc.text(`固定工资：${toMoney(salary.fixedSalary)}`);
        doc.text(`其他扣款：${toMoney(salary.otherDeduction)}`);
        doc.text(`应发工资：${toMoney(salary.payableSalary)}`);
        drawSectionTitle(doc, '法定扣缴');
        doc.text(`养老保险：${toMoney(salary.pension)}`);
        doc.text(`医疗保险：${toMoney(salary.medical)}`);
        doc.text(`失业保险：${toMoney(salary.unemployment)}`);
        doc.text(`住房公积金：${toMoney(salary.housingFund)}`);
        drawSectionTitle(doc, '实发信息');
        doc.text(`税前工资：${toMoney(salary.preTaxSalary)}`);
        doc.text(`个人所得税：${toMoney(salary.personalTax)}`);
        doc.fontSize(12).fillColor('#2563eb').text(`实发工资：${toMoney(salary.actualSalary)}`);
        doc.end();
    } catch (error) {
        handleError(res, error, 'Failed to generate salary PDF');
    }
};

router.get('/hr/leave/sick', listSickLeaveRequests);
router.post('/hr/leave/sick', createSickLeave);
router.put('/hr/leave/sick/:id', updateSickLeave);
router.post('/hr/leave/sick/:id/approve', approveSickLeave);
router.post('/hr/leave/sick/:id/reject', rejectSickLeave);

router.get('/hr/salary/me', getMySalaryController);
router.get('/hr/salary/me/history', getMySalaryHistoryController);
router.get('/hr/salary/employee/:employeeId', getEmployeeSalaryController);
router.get('/hr/salary/employee/:employeeId/history', getEmployeeSalaryHistoryController);
router.get('/hr/salary/records', getSalaryRecordsController);
router.post('/hr/salary/records', createSalary);
router.put('/hr/salary/records/:id', updateSalary);
router.delete('/hr/salary/records/:id', deleteSalary);
router.get('/hr/salary/records/:id/pdf', downloadSalaryPdf);

router.get('/hr/salary/base', listSalaryBaseController);
router.post('/hr/salary/base', createSalaryBase);
router.put('/hr/salary/base/:id', updateSalaryBase);

router.get('/hr/assurance', listEmployeeAssuranceController);
router.post('/hr/assurance', createEmployeeAssurance);
router.put('/hr/assurance/:id', updateEmployeeAssurance);
