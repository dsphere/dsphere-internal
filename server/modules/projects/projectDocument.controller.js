import projectDocumentService from './projectDocument.service.js';
import { logAction } from '../../auditService.js';
import { guardProjectDocumentById, requireSalesProjectAccessOr404 } from './projectAccess.js';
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

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null; // tenantId filter helper

// Configure multer for file uploads (memory storage for OSS upload)
const storage = multer.memoryStorage();

const upload = multer({
    storage: storage,
    limits: {
        fileSize: 50 * 1024 * 1024 // 50MB limit
    }
});

/**
 * Get all documents for a project
 */
const getProjectDocuments = async (req, res) => {
    try {
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const tenantId = tenantIdFromReq(req);
        const documents = await projectDocumentService.getProjectDocuments(projectId, tenantId);
        res.json(documents);
    } catch (error) {
        console.error('Error fetching project documents:', error);
        res.status(500).json({ error: error.message });
    }
};

/**
 * Get a single document
 */
const getDocument = async (req, res) => {
    try {
        const { id } = req.params;
        if (!(await guardProjectDocumentById(req, res, id))) return;
        const tenantId = tenantIdFromReq(req);
        const document = await projectDocumentService.getDocumentById(id, tenantId);
        res.json(document);
    } catch (error) {
        console.error('Error fetching document:', error);
        res.status(404).json({ error: error.message });
    }
};

/**
 * Create a new document (file upload)
 */
const createUploadDocument = async (req, res) => {
    try {
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const file = req.file;
        const data = req.body;

        // Get user from session/auth
        const userNameHeader = (() => {
            const raw = req.headers['x-user-name'];
            if (!raw) return '';
            try {
                return decodeURIComponent(String(raw));
            } catch {
                return String(raw);
            }
        })();
        const uploadedBy = req.headers['x-user-id'] || userNameHeader || req.user?.username || 'Unknown';
        data.uploadedBy = uploadedBy;

        const tenantId = tenantIdFromReq(req);
        const document = await projectDocumentService.createUploadDocument(projectId, data, file, tenantId);
        const { userId, userName } = getAuditUser(req);
        await logAction(userId, userName, 'CREATE', 'ProjectDocument', document.id, { projectId, name: document.name, action: 'upload' }, req.ip, tenantId);
        res.status(201).json(document);
    } catch (error) {
        console.error('Error creating upload document:', error);
        if (error?.code === STORAGE_QUOTA_EXCEEDED) {
            return res.status(403).json({ error: error.message, code: STORAGE_QUOTA_EXCEEDED });
        }
        res.status(400).json({ error: error.message });
    }
};

/**
 * Create a new document (URL)
 */
const createUrlDocument = async (req, res) => {
    try {
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const data = req.body;

        // Get user from session/auth
        const userNameHeader = (() => {
            const raw = req.headers['x-user-name'];
            if (!raw) return '';
            try {
                return decodeURIComponent(String(raw));
            } catch {
                return String(raw);
            }
        })();
        const uploadedBy = req.headers['x-user-id'] || userNameHeader || req.user?.username || 'Unknown';
        data.uploadedBy = uploadedBy;

        const tenantId = tenantIdFromReq(req);
        const document = await projectDocumentService.createUrlDocument(projectId, data, tenantId);
        const { userId, userName } = getAuditUser(req);
        await logAction(userId, userName, 'CREATE', 'ProjectDocument', document.id, { projectId, name: document.name, action: 'url' }, req.ip, tenantId);
        res.status(201).json(document);
    } catch (error) {
        console.error('Error creating URL document:', error);
        res.status(400).json({ error: error.message });
    }
};

/**
 * Update a document
 */
const updateDocument = async (req, res) => {
    try {
        const { id } = req.params;
        if (!(await guardProjectDocumentById(req, res, id))) return;
        const tenantId = tenantIdFromReq(req);
        const data = req.body;
        const document = await projectDocumentService.updateDocument(id, data, tenantId);
        res.json(document);
    } catch (error) {
        console.error('Error updating document:', error);
        res.status(400).json({ error: error.message });
    }
};

/**
 * Delete a document
 */
const deleteDocument = async (req, res) => {
    try {
        const { id } = req.params;
        if (!(await guardProjectDocumentById(req, res, id))) return;
        const tenantId = tenantIdFromReq(req);
        const doc = await projectDocumentService.getDocumentById(id, tenantId);
        await projectDocumentService.deleteDocument(id, tenantId);
        const { userId, userName } = getAuditUser(req);
        await logAction(userId, userName, 'DELETE', 'ProjectDocument', id, { projectId: doc.projectId, name: doc.name }, req.ip, tenantId);
        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting document:', error);
        res.status(400).json({ error: error.message });
    }
};

export {
    upload,
    getProjectDocuments,
    getDocument,
    createUploadDocument,
    createUrlDocument,
    updateDocument,
    deleteDocument
};
