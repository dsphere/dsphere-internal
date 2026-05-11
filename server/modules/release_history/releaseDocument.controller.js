import multer from 'multer';
import releaseDocumentService from './releaseDocument.service.js';
import { safeDecodeIdentityHeader } from '../../utils/safeDecodeIdentityHeader.js';
import { STORAGE_QUOTA_EXCEEDED } from '../tenants/storageQuota.service.js';

const storage = multer.memoryStorage();
const MAX_RELEASE_DOCUMENT_FILE_SIZE = 200 * 1024 * 1024;
const upload = multer({
    storage,
    limits: { fileSize: MAX_RELEASE_DOCUMENT_FILE_SIZE }
});

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null; // tenantId filter helper

const uploadSingle = (req, res, next) => {
    upload.single('file')(req, res, (error) => {
        if (!error) {
            next();
            return;
        }
        if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
            res.status(400).json({ error: 'File size exceeds 200MB limit' });
            return;
        }
        res.status(400).json({ error: error.message || 'File upload failed' });
    });
};

const getReleaseDocuments = async (req, res) => {
    try {
        const { releaseId } = req.params;
        const tenantId = tenantIdFromReq(req);
        const documents = await releaseDocumentService.getReleaseDocuments(releaseId, tenantId);
        res.json(documents);
    } catch (error) {
        console.error('Error fetching release documents:', error);
        res.status(500).json({ error: error.message });
    }
};

const getDocument = async (req, res) => {
    try {
        const { id } = req.params;
        const tenantId = tenantIdFromReq(req);
        const document = await releaseDocumentService.getDocumentById(id, tenantId);
        res.json(document);
    } catch (error) {
        console.error('Error fetching release document:', error);
        res.status(404).json({ error: error.message });
    }
};

const createUploadDocument = async (req, res) => {
    try {
        const { releaseId } = req.params;
        const file = req.file;
        const data = req.body;
        const userName = req.headers['x-user-name']
            ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown')
            : (req.user?.name || req.user?.username || 'Unknown');
        data.uploadedBy = userName;
        const tenantId = tenantIdFromReq(req);
        const document = await releaseDocumentService.createUploadDocument(releaseId, data, file, tenantId);
        res.status(201).json(document);
    } catch (error) {
        console.error('Error creating release upload document:', error);
        if (error?.code === STORAGE_QUOTA_EXCEEDED) {
            return res.status(403).json({ error: error.message, code: STORAGE_QUOTA_EXCEEDED });
        }
        res.status(400).json({ error: error.message });
    }
};

const createUrlDocument = async (req, res) => {
    try {
        const { releaseId } = req.params;
        const data = req.body;
        const userName = req.headers['x-user-name']
            ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown')
            : (req.user?.name || req.user?.username || 'Unknown');
        data.uploadedBy = userName;
        const tenantId = tenantIdFromReq(req);
        const document = await releaseDocumentService.createUrlDocument(releaseId, data, tenantId);
        res.status(201).json(document);
    } catch (error) {
        console.error('Error creating release URL document:', error);
        res.status(400).json({ error: error.message });
    }
};

const updateDocument = async (req, res) => {
    try {
        const { id } = req.params;
        const tenantId = tenantIdFromReq(req);
        const document = await releaseDocumentService.updateDocument(id, req.body, tenantId);
        res.json(document);
    } catch (error) {
        console.error('Error updating release document:', error);
        res.status(400).json({ error: error.message });
    }
};

const deleteDocument = async (req, res) => {
    try {
        const { id } = req.params;
        const tenantId = tenantIdFromReq(req);
        await releaseDocumentService.deleteDocument(id, tenantId);
        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting release document:', error);
        res.status(400).json({ error: error.message });
    }
};

export {
    upload,
    uploadSingle,
    getReleaseDocuments,
    getDocument,
    createUploadDocument,
    createUrlDocument,
    updateDocument,
    deleteDocument
};
