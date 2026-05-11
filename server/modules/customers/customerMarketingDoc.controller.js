import customerMarketingDocService from './customerMarketingDoc.service.js';
import { logAction } from '../../auditService.js';
import { hasApiPermissionFromReq } from '../../config/authz.js';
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
const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

const storage = multer.memoryStorage();
const upload = multer({ storage, limits: { fileSize: 50 * 1024 * 1024 } });

const getAllDocuments = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    if (!tenantId) return res.status(403).json({ error: 'Tenant context is required' });
    const { customerId } = req.query;
    const documents = customerId
      ? await customerMarketingDocService.getDocuments(customerId, tenantId)
      : await customerMarketingDocService.getAllDocuments(tenantId);
    res.json(documents);
  } catch (error) {
    console.error('Error fetching customer marketing documents:', error);
    res.status(500).json({ error: error.message });
  }
};

const getDocument = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    if (!tenantId) return res.status(403).json({ error: 'Tenant context is required' });
    const document = await customerMarketingDocService.getDocumentById(req.params.id, tenantId);
    res.json(document);
  } catch (error) {
    console.error('Error fetching document:', error);
    res.status(404).json({ error: error.message });
  }
};

const createUploadDocument = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    if (!tenantId) return res.status(403).json({ error: 'Tenant context is required' });
    if (!hasApiPermissionFromReq(req, 'CUSTOMERS', 'EDIT')) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const file = req.file;
    const data = req.body;
    const userNameHeader = (() => {
      const raw = req.headers['x-user-name'];
      if (!raw) return '';
      try { return decodeURIComponent(String(raw)); } catch { return String(raw); }
    })();
    data.uploadedBy = req.headers['x-user-id'] || userNameHeader || req.user?.username || 'Unknown';
    const document = await customerMarketingDocService.createUploadDocument(data, file, tenantId);
    const { userId, userName } = getAuditUser(req);
    await logAction(userId, userName, 'CREATE', 'CustomerMarketingDoc', document.id, { name: document.name, action: 'upload' }, req.ip);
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
    const tenantId = getTenantId(req);
    if (!tenantId) return res.status(403).json({ error: 'Tenant context is required' });
    if (!hasApiPermissionFromReq(req, 'CUSTOMERS', 'EDIT')) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const data = req.body;
    const userNameHeader = (() => {
      const raw = req.headers['x-user-name'];
      if (!raw) return '';
      try { return decodeURIComponent(String(raw)); } catch { return String(raw); }
    })();
    data.uploadedBy = req.headers['x-user-id'] || userNameHeader || req.user?.username || 'Unknown';
    const document = await customerMarketingDocService.createUrlDocument(data, tenantId);
    const { userId, userName } = getAuditUser(req);
    await logAction(userId, userName, 'CREATE', 'CustomerMarketingDoc', document.id, { name: document.name, action: 'url' }, req.ip);
    res.status(201).json(document);
  } catch (error) {
    console.error('Error creating URL document:', error);
    res.status(400).json({ error: error.message });
  }
};

const updateDocument = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    if (!tenantId) return res.status(403).json({ error: 'Tenant context is required' });
    if (!hasApiPermissionFromReq(req, 'CUSTOMERS', 'EDIT')) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const document = await customerMarketingDocService.updateDocument(req.params.id, req.body, tenantId);
    res.json(document);
  } catch (error) {
    console.error('Error updating document:', error);
    res.status(400).json({ error: error.message });
  }
};

const deleteDocument = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    if (!tenantId) return res.status(403).json({ error: 'Tenant context is required' });
    if (!hasApiPermissionFromReq(req, 'CUSTOMERS', 'DELETE')) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const doc = await customerMarketingDocService.getDocumentById(req.params.id, tenantId);
    await customerMarketingDocService.deleteDocument(req.params.id, tenantId);
    const { userId, userName } = getAuditUser(req);
    await logAction(userId, userName, 'DELETE', 'CustomerMarketingDoc', req.params.id, { name: doc.name }, req.ip);
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting document:', error);
    res.status(400).json({ error: error.message });
  }
};

export { upload, getAllDocuments, getDocument, createUploadDocument, createUrlDocument, updateDocument, deleteDocument };
