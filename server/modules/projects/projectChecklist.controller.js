import * as projectChecklistService from './projectChecklist.service.js';
import { requireSalesProjectAccessOr404 } from './projectAccess.js';
import PDFDocument from 'pdfkit';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createAsyncJob, runAsyncJob } from '../../utils/asyncJobStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null; // tenantId filter helper

export const getProjectChecklist = async (req, res) => {
    try {
        const { projectId } = req.params;
        if (!projectId) {
            return res.status(400).json({ error: 'projectId is required' });
        }
        if (!req.auth?.userId && !req.headers['x-user-id']) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        const tenantId = tenantIdFromReq(req);
        const checklist = await projectChecklistService.getProjectChecklist(projectId, tenantId);
        res.json(checklist);
    } catch (error) {
        console.error('Error fetching project checklist:', error);
        res.status(500).json({ error: 'Failed to fetch project checklist' });
    }
};

export const upsertProjectChecklist = async (req, res) => {
    try {
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const tenantId = tenantIdFromReq(req);
        if (!req.body || Object.keys(req.body).length === 0) {
            return res.status(400).json({ error: 'Request body is required' });
        }
        const checklist = await projectChecklistService.upsertProjectChecklist(projectId, req.body || {}, tenantId);
        res.json(checklist);
    } catch (error) {
        console.error('Error saving project checklist:', error);
        res.status(500).json({ error: 'Failed to save project checklist' });
    }
};

const ensureSpace = (doc, needed = 40) => {
    if (doc.y + needed > doc.page.height - 60) {
        doc.addPage();
    }
};

const drawSignatureField = (doc, title) => {
    ensureSpace(doc, 70);
    doc.moveDown(0.6);
    doc.fontSize(12).text(title, { underline: true });
    doc.moveDown(0.6);
    doc.fontSize(10).text('Signature: ____________________________      Date: ____________________');
    doc.moveDown(0.4);
};

const drawFeatureTableHeader = (doc, startX, colWidths) => {
    const headerY = doc.y;
    doc.rect(startX, headerY, 500, 22).fill('#eef2ff');
    doc.fillColor('#1f2937').fontSize(9);
    doc.text('状态', startX + 8, headerY + 6, { width: colWidths[0] - 10 });
    doc.text('产品线', startX + colWidths[0] + 8, headerY + 6, { width: colWidths[1] - 10 });
    doc.text('功能', startX + colWidths[0] + colWidths[1] + 8, headerY + 6, { width: colWidths[2] - 10 });
    doc.text('页面', startX + colWidths[0] + colWidths[1] + colWidths[2] + 8, headerY + 6, { width: colWidths[3] - 10 });
    doc.fillColor('#111827');
    doc.y = headerY + 24;
};

const drawProductFeaturesTable = (doc, items) => {
    const startX = 50;
    const colWidths = [52, 126, 210, 112];
    const rowHeight = 22;

    drawFeatureTableHeader(doc, startX, colWidths);
    items.forEach((item, index) => {
        ensureSpace(doc, rowHeight + 8);
        if (doc.y + rowHeight > doc.page.height - 60) {
            doc.addPage();
            drawFeatureTableHeader(doc, startX, colWidths);
        }
        const rowY = doc.y;
        if (index % 2 === 0) {
            doc.rect(startX, rowY, 500, rowHeight).fill('#fafafa');
        }
        doc.fillColor('#111827').fontSize(9);
        doc.text(item.checked ? '[✓]' : '[ ]', startX + 10, rowY + 6, { width: colWidths[0] - 12 });
        doc.text(item.productLineName || '-', startX + colWidths[0] + 8, rowY + 6, { width: colWidths[1] - 10, ellipsis: true });
        doc.text(item.featureName || '-', startX + colWidths[0] + colWidths[1] + 8, rowY + 6, { width: colWidths[2] - 10, ellipsis: true });
        doc.text(item.pageMenu || '-', startX + colWidths[0] + colWidths[1] + colWidths[2] + 8, rowY + 6, {
            width: colWidths[3] - 10,
            ellipsis: true
        });
        doc.y = rowY + rowHeight;
    });
    doc.moveDown(0.4);
};

const CHECKLIST_CJK_FONT_PATH = path.resolve(__dirname, '../../fonts/NotoSansSC-Regular.ttf');

export const exportProjectChecklistPdf = async (req, res) => {
    try {
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const tenantId = tenantIdFromReq(req);
        const data = await projectChecklistService.getProjectChecklistExportData(projectId, tenantId);

        const doc = new PDFDocument({ margin: 50, size: 'A4' });
        const safeProjectName = (data.project.name || `Project-${projectId}`).replace(/[\\/:*?"<>|]/g, '_');
        const fileName = `核对清单-${safeProjectName}.pdf`;
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
        doc.pipe(res);

        if (!fs.existsSync(CHECKLIST_CJK_FONT_PATH)) {
            throw new Error(`Checklist export font not found: ${CHECKLIST_CJK_FONT_PATH}`);
        }
        doc.registerFont('ChecklistCJK', CHECKLIST_CJK_FONT_PATH);
        doc.font('ChecklistCJK');

        doc.fontSize(18).text('客户项目全局核对清单', { align: 'center' });
        doc.moveDown(0.8);
        doc.fontSize(11).text(`项目名称：${data.project.name || '-'}`);
        doc.text(`客户名称：${data.project.customerName || data.project.customerShortName || '-'}`);
        doc.text(`导出时间：${new Date().toLocaleString()}`);
        doc.moveDown(0.6);

        doc.fontSize(12).text('核对项概览', { underline: true });
        doc.moveDown(0.4);
        doc.fontSize(10).text(`部署模式：${data.checklist.deploymentMode || '-'}`);
        doc.text(`用户数量：${data.checklist.userQuantity ?? '-'}`);
        doc.text(`期望交付日期：${data.checklist.expectedDeliveryDate || '-'}`);
        doc.text(`产品线：${data.productLines.length ? data.productLines.map((line) => line.name).join('，') : '-'}`);
        doc.moveDown(0.8);

        ensureSpace(doc, 120);
        doc.fontSize(12).text('客户需求描述', { underline: true });
        doc.moveDown(0.4);
        doc.fontSize(10).text(data.checklist.requirementsDescriptionText || '-', {
            width: 500,
            align: 'left'
        });
        doc.moveDown(0.8);

        ensureSpace(doc, 120);
        doc.fontSize(12).text('产品功能核对清单', { underline: true });
        doc.moveDown(0.4);
        if (!data.productFeaturesExpanded.length) {
            doc.fontSize(10).text('-');
        } else {
            drawProductFeaturesTable(doc, data.productFeaturesExpanded);
        }

        doc.moveDown(1);
        drawSignatureField(doc, '客户签字');
        drawSignatureField(doc, 'Dsphere 成员签字');

        doc.end();
    } catch (error) {
        console.error('Error exporting project checklist PDF:', error);
        res.status(500).json({ error: 'Failed to export project checklist PDF' });
    }
};

export const exportProjectChecklistPdfAsync = async (req, res) => {
    try {
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const tenantId = tenantIdFromReq(req);
        const job = createAsyncJob('project_checklist_pdf_export', {
            projectId,
            tenantId
        }, {
            traceId: req.requestId || null
        });
        setTimeout(async () => {
            await runAsyncJob(job.id, async ({ setProgress }) => {
                setProgress(30);
                await projectChecklistService.getProjectChecklistExportData(projectId, tenantId);
                setProgress(85);
                return {
                    downloadUrl: `/api/projects/${projectId}/checklist/export-pdf`
                };
            });
        }, 0);
        res.status(202).json(job);
    } catch (error) {
        console.error('Error starting project checklist PDF async export:', error);
        res.status(500).json({ error: 'Failed to start project checklist PDF export' });
    }
};
