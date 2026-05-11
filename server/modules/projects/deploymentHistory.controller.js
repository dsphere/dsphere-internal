import * as deploymentHistoryService from './deploymentHistory.service.js';
import {
  filterDeploymentHistoriesForRequest,
  guardDeploymentHistoryById,
  requireSalesProjectAccessOr404,
} from './projectAccess.js';
import PDFDocument from 'pdfkit';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import {
    createProjectEventEntry,
    getRequestActor,
    escapeHtml,
    truncateText
} from './projectEvent.helper.js';
import { createAsyncJob, runAsyncJob } from '../../utils/asyncJobStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CHECKLIST_CJK_FONT_PATH = path.resolve(__dirname, '../../fonts/NotoSansSC-Regular.ttf');

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export const getDeploymentHistories = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const records = await deploymentHistoryService.getDeploymentHistories();
        const filtered = await filterDeploymentHistoriesForRequest(req, records);
        res.json(filtered);
    } catch (error) {
        console.error('Error fetching deployment histories:', error);
        res.status(500).json({ error: 'Failed to fetch deployment histories' });
    }
};

export const createDeploymentHistory = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { customerId, productLineId, date, salesProjectId, sales_project_id } = req.body || {};
        if (!customerId || !productLineId || !date) {
            return res.status(400).json({ error: 'customerId, productLineId and date are required' });
        }
        const sp = salesProjectId ?? sales_project_id;
        if (sp != null && String(sp).trim() !== '') {
            if (!(await requireSalesProjectAccessOr404(req, res, sp))) return;
        }
        const record = await deploymentHistoryService.createDeploymentHistory(req.body || {});

        try {
            const projectId = record?.salesProjectId ? Number(record.salesProjectId) : null;
            if (projectId) {
                const actor = getRequestActor(req);
                const summary = [
                    '<strong>Deployment Generated</strong>',
                    `<strong>Date:</strong> ${escapeHtml(record.date || '-')}`,
                    `<strong>Environment:</strong> ${escapeHtml(record.environment === 'Dsphere_Cloud' ? 'Dsphere Cloud' : 'Customer IDC')}`,
                    `<strong>Status:</strong> ${escapeHtml(record.status || '-')}`,
                    `<strong>Product Line:</strong> ${escapeHtml(record.productLineName || record.productLineId || '-')}`,
                    `<strong>Members:</strong> ${record.memberNames?.length || 0}${record.memberNames?.length ? ` (${escapeHtml(record.memberNames.join(', '))})` : ''}`,
                    `<strong>Resources:</strong> ${record.resourceIds?.length || 0}`,
                    `<strong>Description:</strong> ${escapeHtml(truncateText(record.description || ''))}`
                ].join('<br/>');
                await createProjectEventEntry(projectId, {
                    type: 'Deployment',
                    description: summary,
                    actor
                });
            }
        } catch (eventError) {
            console.error('Failed to create project event for deployment history create:', eventError);
        }

        res.status(201).json(record);
    } catch (error) {
        console.error('Error creating deployment history:', error);
        if (error?.message === 'Sales project does not belong to selected customer') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to create deployment history' });
    }
};

export const updateDeploymentHistory = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { id } = req.params;
        if (!id) {
            return res.status(400).json({ error: 'id is required' });
        }
        if (!(await guardDeploymentHistoryById(req, res, id))) return;
        const record = await deploymentHistoryService.updateDeploymentHistory(id, req.body || {});
        res.json(record);
    } catch (error) {
        console.error('Error updating deployment history:', error);
        if (error?.message === 'Sales project does not belong to selected customer') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to update deployment history' });
    }
};

export const deleteDeploymentHistory = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { id } = req.params;
        if (!(await guardDeploymentHistoryById(req, res, id))) return;
        const result = await deploymentHistoryService.deleteDeploymentHistory(id);
        res.json(result);
    } catch (error) {
        console.error('Error deleting deployment history:', error);
        res.status(500).json({ error: 'Failed to delete deployment history' });
    }
};

export const exportDeploymentHistoryResourcesPdf = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { id } = req.params;
        if (!id) {
            return res.status(400).json({ error: 'id is required' });
        }
        if (!(await guardDeploymentHistoryById(req, res, id))) return;

        const data = await deploymentHistoryService.getDeploymentHistoryResourcesForPdf(id);
        const doc = new PDFDocument({ margin: 50, size: 'A4' });

        const safeCustomer = (data.deployment.customerName || `Customer-${data.deployment.customerId}`).replace(/[\\/:*?"<>|]/g, '_');
        const fileName = `Deployment-Resources-${safeCustomer}-${id}.pdf`;
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
        doc.pipe(res);

        doc.fontSize(18).text('Official Deployment Resources Sheet', { align: 'center' });
        doc.moveDown(0.8);
        doc.fontSize(10).text(`Customer: ${data.deployment.customerName || '-'}`);
        doc.text(`Environment: ${data.deployment.environment || '-'}`);
        doc.text(`Product Line: ${data.deployment.productLineName || data.deployment.productLineId || '-'}`);
        doc.text(`Date: ${data.deployment.date || '-'}`);
        doc.moveDown(0.8);

        doc.fontSize(12).text('Selected Resources', { underline: true });
        doc.moveDown(0.4);

        const startX = 50;
        const col1 = startX;
        const col2 = 230;
        const col3 = 380;
        const rowHeight = 24;

        doc.fontSize(10).fillColor('#111827');
        doc.text('Category', col1, doc.y);
        doc.text('Type', col2, doc.y);
        doc.text('Quantity', col3, doc.y);
        doc.moveDown(0.6);
        const headerY = doc.y;
        doc.moveTo(startX, headerY).lineTo(545, headerY).strokeColor('#d1d5db').stroke();
        doc.moveDown(0.4);

        if (!data.resourceRows.length) {
            doc.fontSize(10).fillColor('#6b7280').text('No resources selected.');
        } else {
            data.resourceRows.forEach((row) => {
                if (doc.y + rowHeight > doc.page.height - 60) {
                    doc.addPage();
                }
                const y = doc.y;
                doc.fontSize(10).fillColor('#111827');
                doc.text(row.category, col1, y, { width: 160 });
                doc.text(row.type, col2, y, { width: 130 });
                doc.text(row.quantity, col3, y, { width: 140 });
                doc.y = y + rowHeight;
                doc.moveTo(startX, doc.y - 4).lineTo(545, doc.y - 4).strokeColor('#f3f4f6').stroke();
            });
        }

        doc.end();
    } catch (error) {
        console.error('Error exporting deployment resources PDF:', error);
        if (error?.message === 'Deployment history not found') {
            return res.status(404).json({ error: 'Deployment history not found' });
        }
        res.status(500).json({ error: 'Failed to export deployment resources PDF' });
    }
};

const ensureSpace = (doc, needed = 40) => {
    if (doc.y + needed > doc.page.height - 60) {
        doc.addPage();
    }
};

const drawKeyValue = (doc, key, value) => {
    doc.fontSize(10).text(`${key}：${value || '-'}`);
};

const drawSectionHeader = (doc, title) => {
    ensureSpace(doc, 34);
    const y = doc.y;
    doc.roundedRect(50, y, 495, 24, 6).fill('#eef6ff');
    doc.fillColor('#1f4f8b').fontSize(12).text(title, 62, y + 6);
    doc.fillColor('#111827');
    doc.y = y + 30;
};

const drawSoftDivider = (doc) => {
    const y = doc.y;
    doc.moveTo(50, y).lineTo(545, y).strokeColor('#e5e7eb').stroke();
    doc.strokeColor('#000000');
    doc.moveDown(0.5);
};

const drawFeatureChecklistTable = (doc, items) => {
    const tableX = 50;
    const tableWidth = 495;
    const colWidths = [52, 126, 210, 107];
    const rowHeight = 22;

    const drawHeader = () => {
        ensureSpace(doc, 28);
        const headerY = doc.y;
        doc.rect(tableX, headerY, tableWidth, 22).fill('#eef2ff');
        doc.fillColor('#1f2937').fontSize(9);
        doc.text('状态', tableX + 8, headerY + 6, { width: colWidths[0] - 10 });
        doc.text('产品线', tableX + colWidths[0] + 8, headerY + 6, { width: colWidths[1] - 10 });
        doc.text('功能', tableX + colWidths[0] + colWidths[1] + 8, headerY + 6, { width: colWidths[2] - 10 });
        doc.text('页面', tableX + colWidths[0] + colWidths[1] + colWidths[2] + 8, headerY + 6, { width: colWidths[3] - 10 });
        doc.fillColor('#111827');
        doc.y = headerY + 24;
    };

    drawHeader();
    items.forEach((item, index) => {
        ensureSpace(doc, rowHeight + 6);
        if (doc.y + rowHeight > doc.page.height - 60) {
            doc.addPage();
            drawHeader();
        }
        const y = doc.y;
        if (index % 2 === 0) {
            doc.rect(tableX, y, tableWidth, rowHeight).fill('#fafafa');
        }
        doc.fillColor('#111827').fontSize(9);
        doc.text(item.checked ? '[✓]' : '[ ]', tableX + 10, y + 6, { width: colWidths[0] - 12 });
        doc.text(item.productLineName || '-', tableX + colWidths[0] + 8, y + 6, { width: colWidths[1] - 10, ellipsis: true });
        doc.text(item.featureName || '-', tableX + colWidths[0] + colWidths[1] + 8, y + 6, { width: colWidths[2] - 10, ellipsis: true });
        doc.text(item.pageMenu || '-', tableX + colWidths[0] + colWidths[1] + colWidths[2] + 8, y + 6, {
            width: colWidths[3] - 10,
            ellipsis: true
        });
        doc.y = y + rowHeight;
    });
    doc.moveDown(0.4);
};

export const exportOfficialDeploymentPdf = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { id } = req.params;
        if (!id) {
            return res.status(400).json({ error: 'id is required' });
        }
        if (!(await guardDeploymentHistoryById(req, res, id))) return;

        const data = await deploymentHistoryService.getDeploymentOfficialPdfData(id);
        const doc = new PDFDocument({ margin: 50, size: 'A4' });
        const safeName = (data.deployment.customerName || `Deployment-${id}`).replace(/[\\/:*?"<>|]/g, '_');
        const fileName = `官方部署文档-${safeName}-${id}.pdf`;
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
        doc.pipe(res);

        if (!fs.existsSync(CHECKLIST_CJK_FONT_PATH)) {
            throw new Error(`Checklist export font not found: ${CHECKLIST_CJK_FONT_PATH}`);
        }
        doc.registerFont('ChecklistCJK', CHECKLIST_CJK_FONT_PATH);
        doc.font('ChecklistCJK');

        doc.roundedRect(50, 50, 495, 66, 10).fill('#f8fafc');
        doc.fillColor('#0f172a').fontSize(19).text('官方部署文档', 0, 68, { align: 'center' });
        doc.fillColor('#475569').fontSize(10).text(`导出时间：${new Date().toLocaleString()}`, 0, 94, { align: 'center' });
        doc.fillColor('#111827');
        doc.y = 130;

        drawSectionHeader(doc, '基础信息');
        drawKeyValue(doc, '客户', data.deployment.customerName);
        drawKeyValue(doc, '销售项目', data.checklistData.project?.name);
        drawKeyValue(doc, '环境', data.deployment.environment === 'Dsphere_Cloud' ? 'Dsphere Cloud' : 'Customer IDC');
        drawKeyValue(doc, '产品线', data.deployment.productLineName || data.deployment.productLineId);
        drawKeyValue(doc, '部署日期', data.deployment.date);
        drawSoftDivider(doc);

        drawSectionHeader(doc, '部署详情');
        drawKeyValue(doc, '成员', data.deployment.memberNames?.length ? data.deployment.memberNames.join('，') : '-');
        drawKeyValue(doc, '说明', data.deployment.description?.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() || '-');
        drawKeyValue(doc, '凭据', data.deployment.credentials || '-');
        drawSoftDivider(doc);

        drawSectionHeader(doc, '核对清单');
        drawKeyValue(doc, '部署模式', data.checklistData.checklist?.deploymentMode || '-');
        drawKeyValue(doc, '用户数量', data.checklistData.checklist?.userQuantity ?? '-');
        drawKeyValue(doc, '期望交付日期', data.checklistData.checklist?.expectedDeliveryDate || '-');
        drawKeyValue(
            doc,
            '产品线',
            data.checklistData.productLines?.length ? data.checklistData.productLines.map((line) => line.name).join('，') : '-'
        );
        ensureSpace(doc, 60);
        doc.moveDown(0.2);
        doc.fontSize(10).fillColor('#0f172a').text('需求描述：');
        doc.fillColor('#111827').fontSize(10).text(data.checklistData.checklist?.requirementsDescriptionText || '-', {
            width: 495
        });
        doc.moveDown(0.4);

        doc.fillColor('#0f172a').fontSize(10).text('功能核对：');
        if (!data.checklistData.productFeaturesExpanded?.length) {
            doc.fillColor('#6b7280').text('-');
        } else {
            drawFeatureChecklistTable(doc, data.checklistData.productFeaturesExpanded);
        }

        doc.moveDown(0.6);
        drawSoftDivider(doc);
        drawSectionHeader(doc, '部署资源清单');
        doc.moveDown(0.4);
        if (!data.resourceRows.length) {
            doc.fontSize(10).fillColor('#6b7280').text('无已选择资源');
        } else {
            const tableX = 50;
            const colX = [tableX + 8, tableX + 108, tableX + 208, tableX + 278, tableX + 338, tableX + 418];
            const tableWidth = 495;
            ensureSpace(doc, 28);
            const headerY = doc.y;
            doc.rect(tableX, headerY, tableWidth, 22).fill('#eef2ff');
            doc.fillColor('#1f2937').fontSize(9);
            doc.text('分类', colX[0], headerY + 6, { width: 90 });
            doc.text('类型', colX[1], headerY + 6, { width: 90 });
            doc.text('必选', colX[2], headerY + 6, { width: 65 });
            doc.text('数量', colX[3], headerY + 6, { width: 55 });
            doc.text('配置', colX[4], headerY + 6, { width: 70 });
            doc.text('用途', colX[5], headerY + 6, { width: 70 });
            doc.fillColor('#111827');
            doc.y = headerY + 24;

            data.resourceRows.forEach((row, index) => {
                ensureSpace(doc, 28);
                const y = doc.y;
                if (index % 2 === 0) {
                    doc.rect(tableX, y, tableWidth, 24).fill('#fafafa');
                }
                doc.fillColor('#111827').fontSize(9);
                doc.text(row.category, colX[0], y + 7, { width: 90, ellipsis: true });
                doc.text(row.type, colX[1], y + 7, { width: 90, ellipsis: true });
                doc.text(row.requiredLevel, colX[2], y + 7, { width: 65, ellipsis: true });
                doc.text(row.quantity, colX[3], y + 7, { width: 55, ellipsis: true });
                doc.text(row.configuration, colX[4], y + 7, { width: 70, ellipsis: true });
                doc.text(row.usageDescription, colX[5], y + 7, { width: 70, ellipsis: true });
                doc.y = y + 24;
            });
        }

        doc.end();
    } catch (error) {
        console.error('Error exporting official deployment PDF:', error);
        if (error?.message === 'Deployment history not found') {
            return res.status(404).json({ error: 'Deployment history not found' });
        }
        if (error?.message === 'Sales project is required for official deployment export') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to export official deployment PDF' });
    }
};

export const exportDeploymentHistoryResourcesPdfAsync = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { id } = req.params;
        if (!id) return res.status(400).json({ error: 'id is required' });
        if (!(await guardDeploymentHistoryById(req, res, id))) return;
        const job = createAsyncJob('deployment_resources_pdf_export', {
            deploymentHistoryId: id
        }, {
            traceId: req.requestId || null
        });
        setTimeout(async () => {
            await runAsyncJob(job.id, async ({ setProgress }) => {
                setProgress(35);
                await deploymentHistoryService.getDeploymentHistoryResourcesForPdf(id);
                setProgress(90);
                return {
                    downloadUrl: `/api/projects/deployment-histories/${id}/export-resources-pdf`
                };
            });
        }, 0);
        res.status(202).json(job);
    } catch (error) {
        console.error('Error starting resources PDF async export:', error);
        res.status(500).json({ error: 'Failed to start resources PDF export' });
    }
};

export const exportOfficialDeploymentPdfAsync = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { id } = req.params;
        if (!id) return res.status(400).json({ error: 'id is required' });
        if (!(await guardDeploymentHistoryById(req, res, id))) return;
        const job = createAsyncJob('deployment_official_pdf_export', {
            deploymentHistoryId: id
        }, {
            traceId: req.requestId || null
        });
        setTimeout(async () => {
            await runAsyncJob(job.id, async ({ setProgress }) => {
                setProgress(35);
                await deploymentHistoryService.getDeploymentOfficialPdfData(id);
                setProgress(90);
                return {
                    downloadUrl: `/api/projects/deployment-histories/${id}/export-official-pdf`
                };
            });
        }, 0);
        res.status(202).json(job);
    } catch (error) {
        console.error('Error starting official PDF async export:', error);
        res.status(500).json({ error: 'Failed to start official PDF export' });
    }
};
