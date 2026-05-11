import orderDocumentService from './orderDocument.service.js';
import { logAction } from '../../auditService.js';
import multer from 'multer';
import { STORAGE_QUOTA_EXCEEDED } from '../tenants/storageQuota.service.js';

const getAuditUser = (req) => {
    const userId = (req.headers['x-user-id'] || req.user?.id) ?? '0';
    let userName = req.headers['x-user-name'];
    if (userName != null) {
        try { userName = decodeURIComponent(String(userName)); } catch { userName = String(userName); }
    } else {
        userName = req.user?.username || req.user?.name || 'Unknown';
    }
    return { userId: String(userId), userName: String(userName || 'Unknown') };
};

const storage = multer.memoryStorage();
const upload = multer({
    storage,
    limits: { fileSize: 50 * 1024 * 1024 }
});

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

const getOrderDocuments = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { orderId } = req.params;
        const documents = await orderDocumentService.getOrderDocuments(orderId);
        res.json(documents);
    } catch (error) {
        console.error('Error fetching order documents:', error);
        res.status(500).json({ error: error.message });
    }
};

const createUploadDocument = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const { orderId } = req.params;
        const file = req.file;
        const data = req.body;

        const userNameHeader = (() => {
            const raw = req.headers['x-user-name'];
            if (!raw) return '';
            try { return decodeURIComponent(String(raw)); } catch { return String(raw); }
        })();
        data.uploadedBy = req.headers['x-user-id'] || userNameHeader || req.user?.username || 'Unknown';

        const document = await orderDocumentService.createUploadDocument(orderId, data, file, tenantId);
        const { userId: auditUserId, userName: auditUserName } = getAuditUser(req);
        await logAction(auditUserId, auditUserName, 'CREATE', 'OrderDocument', document.id, { orderId, name: document.name, action: 'upload' }, req.ip, tenantId);
        res.status(201).json(document);
    } catch (error) {
        console.error('Error creating upload document:', error);
        if (error?.code === STORAGE_QUOTA_EXCEEDED) {
            return res.status(403).json({ error: error.message, code: STORAGE_QUOTA_EXCEEDED });
        }
        res.status(400).json({ error: error.message });
    }
};

const createUrlDocument = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const { orderId } = req.params;
        const data = req.body;

        const userNameHeader = (() => {
            const raw = req.headers['x-user-name'];
            if (!raw) return '';
            try { return decodeURIComponent(String(raw)); } catch { return String(raw); }
        })();
        data.uploadedBy = req.headers['x-user-id'] || userNameHeader || req.user?.username || 'Unknown';

        const document = await orderDocumentService.createUrlDocument(orderId, data, tenantId);
        const { userId: auditUserId, userName: auditUserName } = getAuditUser(req);
        await logAction(auditUserId, auditUserName, 'CREATE', 'OrderDocument', document.id, { orderId, name: document.name, action: 'url' }, req.ip, tenantId);
        res.status(201).json(document);
    } catch (error) {
        console.error('Error creating URL document:', error);
        res.status(400).json({ error: error.message });
    }
};

const updateDocument = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { id } = req.params;
        const data = req.body;
        const document = await orderDocumentService.updateDocument(id, data);
        res.json(document);
    } catch (error) {
        console.error('Error updating document:', error);
        res.status(400).json({ error: error.message });
    }
};

const deleteDocument = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const { id } = req.params;
        const doc = await orderDocumentService.getDocumentById(id);
        await orderDocumentService.deleteDocument(id);
        const { userId: auditUserId, userName: auditUserName } = getAuditUser(req);
        await logAction(auditUserId, auditUserName, 'DELETE', 'OrderDocument', id, { orderId: doc.orderId, name: doc.name }, req.ip, tenantId);
        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting document:', error);
        res.status(400).json({ error: error.message });
    }
};

export {
    upload,
    getOrderDocuments,
    createUploadDocument,
    createUrlDocument,
    updateDocument,
    deleteDocument
};
