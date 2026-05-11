import {
    createEntry,
    getEntry,
    listEntries,
    updateEntry,
    deleteEntry,
    restoreEntry,
    createCategory,
    getCategoryList,
    updateCategory,
    deleteCategory,
    createTag,
    getTagList,
    updateTag,
    deleteTag,
    getEntryVersions,
    restoreVersion,
    addAttachment,
    getAttachments,
    removeAttachment,
    searchEntries,
    getPopularEntries,
    recordAiFeedback,
    submitAiFeedback
} from './customerqa.service.js';
import { STORAGE_QUOTA_EXCEEDED } from '../tenants/storageQuota.service.js';

/**
 * Customer QA Controller
 * REST API routes:
 *   router.get('/knowledge/entries', listEntriesController)                    // req.auth, tenantId filter
 *   router.get('/knowledge/entries/:id', getEntryController)                  // req.auth, tenantId filter
 *   router.post('/knowledge/entries', createEntryController)                  // req.user, tenant_id: req
 *   router.put('/knowledge/entries/:id', updateEntryController)               // req.auth, tenantId: req
 *   router.delete('/knowledge/entries/:id', deleteEntryController)            // req.auth, tenantId filter
 *   router.post('/knowledge/entries/:id/restore', restoreEntryController)     // req.auth, tenantId filter
 *   router.get('/knowledge/entries/:id/versions', getEntryVersionsController) // req.auth, tenantId filter
 *   router.post('/knowledge/entries/:id/versions/:version/restore', restoreVersionController) // req.auth
 *   router.get('/knowledge/entries/:id/attachments', getAttachmentsController) // req.auth, tenantId filter
 *   router.post('/knowledge/entries/:id/attachments', addAttachmentController) // req.user, tenant_id: req
 *   router.delete('/knowledge/entries/:id/attachments/:attachmentId', removeAttachmentController) // req.auth
 *   router.get('/knowledge/categories', getCategoryListController)           // req.auth, tenantId filter
 *   router.post('/knowledge/categories', createCategoryController)           // req.user, tenant_id: req
 *   router.put('/knowledge/categories/:id', updateCategoryController)        // req.auth, tenantId: req
 *   router.delete('/knowledge/categories/:id', deleteCategoryController)     // req.auth, tenantId filter
 *   router.get('/knowledge/tags', getTagListController)                      // req.auth, tenantId filter
 *   router.post('/knowledge/tags', createTagController)                      // req.user, tenant_id: req
 *   router.put('/knowledge/tags/:id', updateTagController)                   // req.auth, tenantId: req
 *   router.delete('/knowledge/tags/:id', deleteTagController)                // req.auth, tenantId filter
 *   router.get('/knowledge/search', searchController)                        // req.auth, tenantId filter
 *   router.get('/knowledge/popular', getPopularController)                   // req.auth, tenantId filter
 *   router.post('/knowledge/feedback/:id', recordAiFeedbackController)       // req.auth, tenant_id: req
 *   router.post('/knowledge/feedback/:id/submit', submitAiFeedbackController) // req.auth
 */

// ==================== Knowledge Entry Controllers ====================

// Helper to parse JSON fields from FormData
const parseJsonField = (val) => {
    if (typeof val === 'string') {
        try {
            return JSON.parse(val);
        } catch {
            return val;
        }
    }
    return val;
};

export const createEntryController = async (req, res, _next) => {
    try {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const payload = { ...req.body };
        if (payload.customerIds) payload.customerIds = parseJsonField(payload.customerIds);
        if (payload.tagIds) payload.tagIds = parseJsonField(payload.tagIds);

        const files = req.files || [];
        const entry = await createEntry(req.context, payload, files, tenantId);
        res.status(201).json(entry);
    } catch (error) {
        if (error?.code === STORAGE_QUOTA_EXCEEDED) {
            return res.status(403).json({
                error: error.message || 'Storage quota exceeded',
                code: STORAGE_QUOTA_EXCEEDED
            });
        }
        console.error('Error creating entry:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

export const getEntryController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const entry = await getEntry(req.context, Number(req.params.id), tenantId);
        res.json(entry);
    } catch (error) {
        next(error);
    }
};

export const listEntriesController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const result = await listEntries(req.context, {
            categoryId: req.query.categoryId,
            status: req.query.status,
            authorId: req.query.authorId,
            customerId: req.query.customerId,
            tags: req.query.tags ? req.query.tags.split(',').map(Number) : undefined,
            search: req.query.search,
            page: Number(req.query.page) || 1,
            limit: Number(req.query.limit) || 20
        }, tenantId);
        res.json(result);
    } catch (error) {
        next(error);
    }
};

export const updateEntryController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const payload = { ...req.body };
        if (payload.customerIds) payload.customerIds = parseJsonField(payload.customerIds);
        if (payload.tagIds) payload.tagIds = parseJsonField(payload.tagIds);

        const files = req.files || [];
        const entry = await updateEntry(req.context, Number(req.params.id), payload, files, tenantId);
        res.json(entry);
    } catch (error) {
        if (error?.code === STORAGE_QUOTA_EXCEEDED) {
            return res.status(403).json({
                error: error.message || 'Storage quota exceeded',
                code: STORAGE_QUOTA_EXCEEDED
            });
        }
        next(error);
    }
};

export const deleteEntryController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const result = await deleteEntry(req.context, Number(req.params.id), tenantId);
        res.json(result);
    } catch (error) {
        next(error);
    }
};

export const restoreEntryController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const entry = await restoreEntry(req.context, Number(req.params.id), tenantId);
        res.json(entry);
    } catch (error) {
        next(error);
    }
};

// ==================== Category Controllers ====================

export const createCategoryController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const category = await createCategory(req.context, req.body, tenantId);
        res.status(201).json(category);
    } catch (error) {
        next(error);
    }
};

export const getCategoryListController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const categories = await getCategoryList(tenantId);
        res.json(categories);
    } catch (error) {
        next(error);
    }
};

export const updateCategoryController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const category = await updateCategory(req.context, Number(req.params.id), req.body, tenantId);
        res.json(category);
    } catch (error) {
        next(error);
    }
};

export const deleteCategoryController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const result = await deleteCategory(req.context, Number(req.params.id), tenantId);
        res.json(result);
    } catch (error) {
        next(error);
    }
};

// ==================== Tag Controllers ====================

export const createTagController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const tag = await createTag(req.context, req.body.name, tenantId);
        res.status(201).json(tag);
    } catch (error) {
        next(error);
    }
};

export const getTagListController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const tags = await getTagList(tenantId);
        res.json(tags);
    } catch (error) {
        next(error);
    }
};

export const updateTagController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const tag = await updateTag(req.context, Number(req.params.id), req.body.name, tenantId);
        res.json(tag);
    } catch (error) {
        next(error);
    }
};

export const deleteTagController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const result = await deleteTag(req.context, Number(req.params.id), tenantId);
        res.json(result);
    } catch (error) {
        next(error);
    }
};

// ==================== Version Controllers ====================

export const getEntryVersionsController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const result = await getEntryVersions(
            req.context,
            Number(req.params.id),
            {
                page: Number(req.query.page) || 1,
                limit: Number(req.query.limit) || 20
            },
            tenantId
        );
        res.json(result);
    } catch (error) {
        next(error);
    }
};

export const restoreVersionController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const entry = await restoreVersion(
            req.context,
            Number(req.params.id),
            Number(req.params.version),
            tenantId
        );
        res.json(entry);
    } catch (error) {
        next(error);
    }
};

// ==================== Attachment Controllers ====================

export const addAttachmentController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const file = req.file;
        if (!file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        const attachment = await addAttachment(req.context, Number(req.params.id), {
            fileName: file.originalname,
            filePath: file.path,
            fileSize: file.size,
            mimeType: file.mimetype
        }, tenantId);
        res.status(201).json(attachment);
    } catch (error) {
        if (error?.code === STORAGE_QUOTA_EXCEEDED) {
            return res.status(403).json({
                error: error.message || 'Storage quota exceeded',
                code: STORAGE_QUOTA_EXCEEDED
            });
        }
        next(error);
    }
};

export const getAttachmentsController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const attachments = await getAttachments(Number(req.params.id), tenantId);
        res.json(attachments);
    } catch (error) {
        next(error);
    }
};

export const removeAttachmentController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const result = await removeAttachment(req.context, Number(req.params.attachmentId), tenantId);
        res.json(result);
    } catch (error) {
        next(error);
    }
};

// ==================== Search Controllers ====================

export const searchController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const result = await searchEntries(req.query.q, {
            categoryId: req.query.categoryId,
            tags: req.query.tags ? req.query.tags.split(',') : [],
            page: Number(req.query.page) || 1,
            limit: Number(req.query.limit) || 20
        }, tenantId);
        res.json(result);
    } catch (error) {
        next(error);
    }
};

export const getPopularController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const limit = Number(req.query.limit) || 10;
        const entries = await getPopularEntries(limit, tenantId);
        res.json(entries);
    } catch (error) {
        next(error);
    }
};

// ==================== AI Feedback Controllers ====================

export const recordAiFeedbackController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const result = await recordAiFeedback(req.context, req.body, tenantId);
        res.status(201).json(result);
    } catch (error) {
        next(error);
    }
};

export const submitAiFeedbackController = async (req, res, next) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const result = await submitAiFeedback(
            req.context,
            Number(req.params.id),
            req.body.isHelpful,
            tenantId
        );
        res.json(result);
    } catch (error) {
        next(error);
    }
};
