import express from 'express';
import fetch from 'node-fetch';
import { requireApiPermission } from '../middleware/pageAccess.js';
import { parseInvoiceImage, parseInvoiceText, parseInvoiceTextContent } from '../services/invoiceParser.js';
import { reportErrorToSystemLog } from '../utils/reportErrorToSystemLog.js';

const tenantIdFromReq = (req) => req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;

const router = express.Router();

const expenseClaimGate = requireApiPermission('EXPENSE_CLAIM');

const respondWithParsedData = (res, parsedData = {}) => {
    res.json({
        amount: parsedData.amount || null,
        date: parsedData.date || null,
        seller: parsedData.seller || null,
        invoiceNumber: parsedData.invoiceNumber || null,
        type: parsedData.type || null,
        city: parsedData.city || null
    });
};

const downloadFileBuffer = async (fileUrl) => {
    const fileResponse = await fetch(fileUrl);
    if (!fileResponse.ok) {
        throw new Error(`Failed to download file: ${fileResponse.statusText}`);
    }
    const arrayBuffer = await fileResponse.arrayBuffer();
    return Buffer.from(arrayBuffer);
};

const inferImageMimeType = (fileType, fileName) => {
    let mimeType = fileType || 'image/jpeg';
    if (mimeType.startsWith('image/')) return mimeType;
    if (/\.png$/i.test(fileName)) return 'image/png';
    if (/\.webp$/i.test(fileName)) return 'image/webp';
    if (/\.gif$/i.test(fileName)) return 'image/gif';
    if (/\.bmp$/i.test(fileName)) return 'image/bmp';
    return 'image/jpeg';
};

const ensureTenantId = (req, res) => {
    const tenantId = tenantIdFromReq(req);
    if (!tenantId) {
        res.status(401).json({ error: 'Unauthorized: tenant_id required' });
        return null;
    }
    return tenantId;
};

router.post('/parse-invoice-text', expenseClaimGate, async (req, res) => {
    try {
        const { fileUrl, fileName, fileType, textContent } = req.body;

        console.log('[ParseInvoiceText] Received parse request:', { fileName, fileType });

        const hasTextContent = Boolean(String(textContent || '').trim());
        if (!hasTextContent && (!fileUrl || !fileName)) {
            return res.status(400).json({
                error: 'Missing required fields: provide textContent or fileUrl + fileName'
            });
        }

        const isPDF = fileType?.includes('pdf') || /\.pdf$/i.test(String(fileName || ''));
        const isText = fileType?.startsWith('text/') || /\.(txt|md|markdown)$/i.test(String(fileName || ''));
        if (!hasTextContent && !isPDF && !isText) {
            return res.status(400).json({
                error: 'Text parsing endpoint supports text content, text files, or PDF files only'
            });
        }

        const tenantId = ensureTenantId(req, res);
        if (!tenantId) return;
        let parsedData = {};
        if (hasTextContent) {
            parsedData = await parseInvoiceTextContent(String(textContent || ''), fileName || 'invoice.txt', tenantId);
        } else {
            const fileBuffer = await downloadFileBuffer(fileUrl);
            parsedData = await parseInvoiceText(fileBuffer, fileName, fileUrl, '', tenantId);
        }
        return respondWithParsedData(res, parsedData);
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('[ParseInvoiceText] Error:', error);
        res.status(500).json({
            error: 'Failed to parse invoice text',
            message: error.message
        });
    }
});

router.post('/parse-invoice-image', expenseClaimGate, async (req, res) => {
    try {
        const { fileUrl, fileName, fileType } = req.body;

        console.log('[ParseInvoiceImage] Received parse request:', { fileName, fileType });

        if (!fileUrl || !fileName) {
            return res.status(400).json({
                error: 'Missing required fields: fileUrl and fileName'
            });
        }

        const isImage = fileType?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|bmp)$/i.test(fileName);
        if (!isImage) {
            return res.status(400).json({
                error: 'Image parsing endpoint supports image files only'
            });
        }

        const tenantId = ensureTenantId(req, res);
        if (!tenantId) return;
        const fileBuffer = await downloadFileBuffer(fileUrl);
        const mimeType = inferImageMimeType(fileType, fileName);
        const parsedData = await parseInvoiceImage(fileBuffer, fileName, mimeType, tenantId);
        return respondWithParsedData(res, parsedData);

    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('[ParseInvoiceImage] Error:', error);
        res.status(500).json({
            error: 'Failed to parse invoice image',
            message: error.message
        });
    }
});

// Backward-compatible endpoint. Routes to the dedicated endpoint logic by file type.
router.post('/parse-invoice', expenseClaimGate, async (req, res) => {
    try {
        const { fileUrl, fileType, fileName } = req.body || {};
        if (!fileUrl || !fileName) {
            return res.status(400).json({
                error: 'Missing required fields: fileUrl and fileName'
            });
        }
        const isImage = fileType?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|bmp)$/i.test(String(fileName || ''));
        const isPdf = fileType?.includes('pdf') || /\.pdf$/i.test(String(fileName || ''));
        if (!isImage && !isPdf) {
            return res.status(400).json({
                error: 'Only image and PDF files are supported for parsing'
            });
        }
        const tenantId = ensureTenantId(req, res);
        if (!tenantId) return;
        const fileBuffer = await downloadFileBuffer(fileUrl);
        if (isImage) {
            const mimeType = inferImageMimeType(fileType, fileName);
            const parsedData = await parseInvoiceImage(fileBuffer, fileName, mimeType, tenantId);
            return respondWithParsedData(res, parsedData);
        }
        const parsedData = await parseInvoiceText(fileBuffer, fileName, fileUrl, '', tenantId);
        return respondWithParsedData(res, parsedData);
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('[ParseInvoice] Error:', error);
        res.status(500).json({
            error: 'Failed to parse invoice',
            message: error.message
        });
    }
});

export default router;
