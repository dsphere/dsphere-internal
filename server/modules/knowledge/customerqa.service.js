import {
    createKnowledgeEntry,
    findKnowledgeEntryById,
    listKnowledgeEntries,
    updateKnowledgeEntry,
    softDeleteKnowledgeEntry,
    restoreKnowledgeEntry,
    incrementViewCount,
    createKnowledgeCategory,
    findKnowledgeCategoryById,
    listKnowledgeCategories,
    updateKnowledgeCategory,
    deleteKnowledgeCategory,
    createKnowledgeTag,
    findKnowledgeTagByName,
    findKnowledgeTagById,
    listKnowledgeTags,
    updateKnowledgeTag,
    deleteKnowledgeTag,
    incrementTagUsage,
    decrementTagUsage,
    getTagsForEntry,
    setTagsForEntry,
    createKnowledgeVersion,
    listKnowledgeVersions,
    findKnowledgeVersionByNumber,
    getLatestVersionNumber,
    createKnowledgeAttachment,
    listKnowledgeAttachments,
    findKnowledgeAttachmentById,
    deleteKnowledgeAttachment,
    createKnowledgeAiFeedback,
    updateKnowledgeAiFeedback,
    findKnowledgeAiFeedbackById,
    searchKnowledgeEntries,
    getPopularKnowledgeEntries,
    getCustomersForEntry,
    setCustomersForEntry
} from './customerqa.repository.js';
import {
    ensureCreateAccess,
    ensureEditAccess,
    ensureDeleteAccess,
    ensureCategoryManageAccess,
    ensureTagCreateAccess,
    ensureTagManageAccess
} from './customerqa.acl.js';
import { throwIfStorageQuotaExceeded } from '../tenants/storageQuota.service.js';

const sumUploadedFileBytes = (files) =>
    (Array.isArray(files) ? files : []).reduce((acc, f) => acc + Number(f?.size || 0), 0);

// ==================== Mappers ====================

const mapEntry = (row, tags = [], customers = []) => ({
    id: row.id,
    title: row.title,
    problemDescription: row.problem_description,
    solution: row.solution,
    categoryId: row.category_id,
    categoryName: row.category_name,
    productModule: row.product_module,
    severity: row.severity,
    status: row.status,
    authorId: row.author_id,
    authorName: row.author_name,
    authorAvatarUrl: row.author_avatar_url,
    customers: customers.map(c => ({
        id: c.id,
        companyName: c.company_name,
        shortName: c.short_name,
        logo: c.logo
    })),
    viewCount: row.view_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    tags: tags.map(t => t.name),
    tagIds: tags.map(t => t.id)
});

const mapCategory = (row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    createdByAvatarUrl: row.created_by_avatar_url,
    updatedBy: row.updated_by,
    updatedByName: row.updated_by_name,
    updatedByAvatarUrl: row.updated_by_avatar_url,
    parentId: row.parent_id,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

const mapTag = (row) => ({
    id: row.id,
    name: row.name,
    usageCount: row.usage_count,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    createdByAvatarUrl: row.created_by_avatar_url,
    updatedBy: row.updated_by,
    updatedByName: row.updated_by_name,
    updatedByAvatarUrl: row.updated_by_avatar_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

const mapVersion = (row) => ({
    id: row.id,
    entryId: row.entry_id,
    versionNumber: row.version_number,
    title: row.title,
    problemDescription: row.problem_description,
    solution: row.solution,
    changeReason: row.change_reason,
    changedBy: row.changed_by,
    changedByName: row.changed_by_name,
    createdAt: row.created_at
});

const mapAttachment = (row) => ({
    id: row.id,
    entryId: row.entry_id,
    fileName: row.file_name,
    filePath: row.file_path,
    fileSize: row.file_size,
    mimeType: row.mime_type,
    uploadedBy: row.uploaded_by,
    uploadedByName: row.uploaded_by_name,
    createdAt: row.created_at
});

// ==================== Knowledge Entry Service ====================

export const createEntry = async (ctx, payload, files = [], tenantId = null) => {
    ensureCreateAccess(ctx);
    await throwIfStorageQuotaExceeded(tenantId, sumUploadedFileBytes(files));

    const entryId = await createKnowledgeEntry({
        title: payload.title,
        problemDescription: payload.problemDescription,
        solution: payload.solution,
        categoryId: payload.categoryId || null,
        productModule: payload.productModule || null,
        severity: payload.severity || 'medium',
        status: payload.status || 'draft',
        authorId: ctx.id
    }, tenantId);

    // Handle customers
    if (payload.customerIds && payload.customerIds.length > 0) {
        await setCustomersForEntry(entryId, payload.customerIds, tenantId);
    }

    // Handle tags
    if (payload.tags && payload.tags.length > 0) {
        const tagIds = await resolveOrCreateTags(payload.tags);
        await setTagsForEntry(entryId, tagIds);
        for (const tagId of tagIds) {
            await incrementTagUsage(tagId);
        }
    }
    
    // Handle tagIds directly (if provided instead of tags array)
    if (payload.tagIds && payload.tagIds.length > 0) {
        await setTagsForEntry(entryId, payload.tagIds);
        for (const tagId of payload.tagIds) {
            await incrementTagUsage(tagId);
        }
    }

    // Handle attachments (fallback to 1 if ctx.id missing or not a valid integer)
    const uploadedBy = (ctx.id != null && Number.isInteger(ctx.id)) ? ctx.id : 1;
    if (files && files.length > 0) {
        for (const file of files) {
            await createKnowledgeAttachment({
                entryId,
                fileName: file.originalname,
                filePath: `/uploads/knowledge/${file.filename}`,
                fileSize: file.size,
                mimeType: file.mimetype,
                uploadedBy
            });
        }
    }

    const entry = await findKnowledgeEntryById(entryId, tenantId);
    const tags = await getTagsForEntry(entryId);
    const customers = await getCustomersForEntry(entryId, tenantId);
    const attachments = await listKnowledgeAttachments(entryId, tenantId);
    return { ...mapEntry(entry, tags.map(mapTag), customers), attachments: attachments.map(mapAttachment) };
};

export const getEntry = async (ctx, id, tenantId = null) => {
    const entry = await findKnowledgeEntryById(id, tenantId);
    if (!entry) {
        const error = new Error('Knowledge entry not found');
        error.statusCode = 404;
        throw error;
    }

    // Increment view count
    await incrementViewCount(id, tenantId);

    const tags = await getTagsForEntry(id);
    const customers = await getCustomersForEntry(id, tenantId);
    const attachments = await listKnowledgeAttachments(id, tenantId);
    return { ...mapEntry(entry, tags.map(mapTag), customers), attachments: attachments.map(mapAttachment) };
};

export const listEntries = async (ctx, query = {}, tenantId = null) => {
    const result = await listKnowledgeEntries({
        categoryId: query.categoryId ? Number(query.categoryId) : null,
        status: query.status || null,
        authorId: query.authorId ? Number(query.authorId) : null,
        customerId: query.customerId ? Number(query.customerId) : null,
        tags: query.tags || null,
        search: query.search || null,
        page: query.page || 1,
        limit: query.limit || 20
    }, tenantId);

    // Get tags and customers for each entry
    const entriesWithDetails = await Promise.all(
        result.rows.map(async (row) => {
            const tags = await getTagsForEntry(row.id);
            const customers = await getCustomersForEntry(row.id, tenantId);
            return mapEntry(row, tags.map(mapTag), customers);
        })
    );

    return {
        data: entriesWithDetails,
        pagination: {
            total: result.total,
            page: result.page,
            limit: result.limit,
            totalPages: Math.max(Math.ceil(result.total / result.limit), 1)
        }
    };
};

export const updateEntry = async (ctx, id, payload, files = [], tenantId = null) => {
    const existing = await findKnowledgeEntryById(id, tenantId);
    if (!existing) {
        const error = new Error('Knowledge entry not found');
        error.statusCode = 404;
        throw error;
    }

    ensureEditAccess(ctx, existing);
    await throwIfStorageQuotaExceeded(tenantId, sumUploadedFileBytes(files));

    // Create version before update
    const latestVersion = await getLatestVersionNumber(id, tenantId);
    await createKnowledgeVersion({
        entryId: id,
        versionNumber: latestVersion + 1,
        title: existing.title,
        problemDescription: existing.problem_description,
        solution: existing.solution,
        changeReason: payload.changeReason || null,
        changedBy: ctx.id
    });

    await updateKnowledgeEntry(id, {
        title: payload.title,
        problemDescription: payload.problemDescription,
        solution: payload.solution,
        categoryId: payload.categoryId,
        productModule: payload.productModule,
        severity: payload.severity,
        status: payload.status
    }, tenantId);

    // Handle customers update
    if (payload.customerIds !== undefined) {
        await setCustomersForEntry(id, payload.customerIds, tenantId);
    }

    // Handle tags update (by name)
    if (payload.tags !== undefined) {
        const oldTags = await getTagsForEntry(id);
        for (const oldTag of oldTags) {
            await decrementTagUsage(oldTag.id);
        }

        const tagIds = await resolveOrCreateTags(payload.tags);
        await setTagsForEntry(id, tagIds);
        for (const tagId of tagIds) {
            await incrementTagUsage(tagId);
        }
    }
    
    // Handle tags update (by ID)
    if (payload.tagIds !== undefined) {
        const oldTags = await getTagsForEntry(id);
        for (const oldTag of oldTags) {
            await decrementTagUsage(oldTag.id);
        }

        await setTagsForEntry(id, payload.tagIds);
        for (const tagId of payload.tagIds) {
            await incrementTagUsage(tagId);
        }
    }

    // Handle attachments (fallback to 1 if ctx.id missing or not a valid integer)
    const uploadedBy = (ctx.id != null && Number.isInteger(ctx.id)) ? ctx.id : 1;
    if (files && files.length > 0) {
        for (const file of files) {
            await createKnowledgeAttachment({
                entryId: id,
                fileName: file.originalname,
                filePath: `/uploads/knowledge/${file.filename}`,
                fileSize: file.size,
                mimeType: file.mimetype,
                uploadedBy
            });
        }
    }

    const entry = await findKnowledgeEntryById(id, tenantId);
    const tags = await getTagsForEntry(id);
    const customers = await getCustomersForEntry(id, tenantId);
    const attachments = await listKnowledgeAttachments(id, tenantId);
    return { ...mapEntry(entry, tags.map(mapTag), customers), attachments: attachments.map(mapAttachment) };
};

export const deleteEntry = async (ctx, id, tenantId = null) => {
    ensureDeleteAccess(ctx);

    const existing = await findKnowledgeEntryById(id, tenantId);
    if (!existing) {
        const error = new Error('Knowledge entry not found');
        error.statusCode = 404;
        throw error;
    }

    await softDeleteKnowledgeEntry(id, tenantId);
    return { id, deleted: true };
};

export const restoreEntry = async (ctx, id, tenantId = null) => {
    ensureDeleteAccess(ctx);

    await restoreKnowledgeEntry(id, tenantId);
    const entry = await findKnowledgeEntryById(id, tenantId);
    if (!entry) {
        const error = new Error('Knowledge entry not found');
        error.statusCode = 404;
        throw error;
    }

    const tags = await getTagsForEntry(id);
    const customers = await getCustomersForEntry(id, tenantId);
    return mapEntry(entry, tags.map(mapTag), customers);
};

// ==================== Category Service ====================

export const createCategory = async (ctx, payload, tenantId = null) => {
    ensureCategoryManageAccess(ctx);

    if (!payload.name) {
        const error = new Error('Category name is required');
        error.statusCode = 400;
        throw error;
    }

    const id = await createKnowledgeCategory({
        name: payload.name,
        description: payload.description || null,
        createdBy: ctx.id,
        updatedBy: ctx.id,
        parentId: payload.parentId || null,
        sortOrder: payload.sortOrder || 0
    });

    const category = await findKnowledgeCategoryById(id, tenantId);
    return mapCategory(category);
};

export const getCategoryList = async (tenantId = null) => {
    const rows = await listKnowledgeCategories(tenantId);
    return rows.map(mapCategory);
};

export const updateCategory = async (ctx, id, payload, tenantId = null) => {
    ensureCategoryManageAccess(ctx);

    const existing = await findKnowledgeCategoryById(id, tenantId);
    if (!existing) {
        const error = new Error('Category not found');
        error.statusCode = 404;
        throw error;
    }

    // Prevent self-reference
    if (payload.parentId === id) {
        const error = new Error('Category cannot be its own parent');
        error.statusCode = 400;
        throw error;
    }

    await updateKnowledgeCategory(id, {
        name: payload.name,
        description: payload.description ?? null,
        updatedBy: ctx.id,
        parentId: payload.parentId,
        sortOrder: payload.sortOrder
    }, tenantId);

    const category = await findKnowledgeCategoryById(id, tenantId);
    return mapCategory(category);
};

export const deleteCategory = async (ctx, id, tenantId = null) => {
    ensureCategoryManageAccess(ctx);

    const existing = await findKnowledgeCategoryById(id, tenantId);
    if (!existing) {
        const error = new Error('Category not found');
        error.statusCode = 404;
        throw error;
    }

    await deleteKnowledgeCategory(id, tenantId);
    return { id, deleted: true };
};

// ==================== Tag Service ====================

export const createTag = async (ctx, name, tenantId = null) => {
    ensureTagCreateAccess(ctx);

    if (!name || !name.trim()) {
        const error = new Error('Tag name is required');
        error.statusCode = 400;
        throw error;
    }

    const existing = await findKnowledgeTagByName(name.trim(), tenantId);
    if (existing) {
        return mapTag(existing);
    }

    const id = await createKnowledgeTag({
        name: name.trim(),
        createdBy: ctx.id,
        updatedBy: ctx.id
    });
    const tag = await findKnowledgeTagById(id, tenantId);
    return mapTag(tag);
};

export const getTagList = async (tenantId = null) => {
    const rows = await listKnowledgeTags(tenantId);
    return rows.map(mapTag);
};

export const updateTag = async (ctx, id, name, tenantId = null) => {
    ensureTagManageAccess(ctx);

    if (!name || !name.trim()) {
        const error = new Error('Tag name is required');
        error.statusCode = 400;
        throw error;
    }

    const existing = await findKnowledgeTagById(id, tenantId);
    if (!existing) {
        const error = new Error('Tag not found');
        error.statusCode = 404;
        throw error;
    }

    await updateKnowledgeTag(id, {
        name: name.trim(),
        updatedBy: ctx.id
    }, tenantId);
    const tag = await findKnowledgeTagById(id, tenantId);
    return mapTag(tag);
};

export const deleteTag = async (ctx, id, tenantId = null) => {
    ensureTagManageAccess(ctx);

    const existing = await findKnowledgeTagById(id, tenantId);
    if (!existing) {
        const error = new Error('Tag not found');
        error.statusCode = 404;
        throw error;
    }

    await deleteKnowledgeTag(id, tenantId);
    return { id, deleted: true };
};

// ==================== Version Service ====================

export const getEntryVersions = async (ctx, entryId, { page, limit }, tenantId = null) => {
    const entry = await findKnowledgeEntryById(entryId, tenantId);
    if (!entry) {
        const error = new Error('Knowledge entry not found');
        error.statusCode = 404;
        throw error;
    }

    const result = await listKnowledgeVersions(entryId, { page, limit }, tenantId);
    return {
        data: result.rows.map(mapVersion),
        pagination: {
            total: result.total,
            page: result.page,
            limit: result.limit,
            totalPages: Math.max(Math.ceil(result.total / result.limit), 1)
        }
    };
};

export const restoreVersion = async (ctx, entryId, versionNumber, tenantId = null) => {
    const entry = await findKnowledgeEntryById(entryId, tenantId);
    if (!entry) {
        const error = new Error('Knowledge entry not found');
        error.statusCode = 404;
        throw error;
    }

    ensureEditAccess(ctx, entry);

    const version = await findKnowledgeVersionByNumber(entryId, versionNumber, tenantId);
    if (!version) {
        const error = new Error('Version not found');
        error.statusCode = 404;
        throw error;
    }

    // Create a new version with the restored content
    const latestVersion = await getLatestVersionNumber(entryId, tenantId);
    await createKnowledgeVersion({
        entryId,
        versionNumber: latestVersion + 1,
        title: version.title,
        problemDescription: version.problem_description,
        solution: version.solution,
        changeReason: `Restored from version ${versionNumber}`,
        changedBy: ctx.id
    });

    // Update the entry with restored content
    await updateKnowledgeEntry(entryId, {
        title: version.title,
        problemDescription: version.problem_description,
        solution: version.solution,
        categoryId: entry.category_id,
        productModule: entry.product_module,
        severity: entry.severity,
        status: entry.status
    }, tenantId);

    const updated = await findKnowledgeEntryById(entryId, tenantId);
    const tags = await getTagsForEntry(entryId);
    const customers = await getCustomersForEntry(entryId, tenantId);
    return mapEntry(updated, tags.map(mapTag), customers);
};

// ==================== Attachment Service ====================

export const addAttachment = async (ctx, entryId, fileData, tenantId = null) => {
    const entry = await findKnowledgeEntryById(entryId, tenantId);
    if (!entry) {
        const error = new Error('Knowledge entry not found');
        error.statusCode = 404;
        throw error;
    }

    ensureEditAccess(ctx, entry);
    await throwIfStorageQuotaExceeded(tenantId, Number(fileData.fileSize || 0));

    const id = await createKnowledgeAttachment({
        entryId,
        fileName: fileData.fileName,
        filePath: fileData.filePath,
        fileSize: fileData.fileSize,
        mimeType: fileData.mimeType,
        uploadedBy: ctx.id
    });

    const attachment = await findKnowledgeAttachmentById(id, tenantId);
    return mapAttachment(attachment);
};

export const getAttachments = async (entryId, tenantId = null) => {
    const rows = await listKnowledgeAttachments(entryId, tenantId);
    return rows.map(mapAttachment);
};

export const removeAttachment = async (ctx, attachmentId, tenantId = null) => {
    const attachment = await findKnowledgeAttachmentById(attachmentId, tenantId);
    if (!attachment) {
        const error = new Error('Attachment not found');
        error.statusCode = 404;
        throw error;
    }

    const entry = await findKnowledgeEntryById(attachment.entry_id, tenantId);
    ensureEditAccess(ctx, entry);

    await deleteKnowledgeAttachment(attachmentId, tenantId);
    return { id: attachmentId, deleted: true };
};

// ==================== Search Service ====================

export const searchEntries = async (query, filters = {}, tenantId = null) => {
    const result = await searchKnowledgeEntries(query, {
        categoryId: filters.categoryId ? Number(filters.categoryId) : null,
        tags: filters.tags || [],
        page: filters.page || 1,
        limit: filters.limit || 20
    }, tenantId);

    return {
        data: result.rows.map(row => ({
            id: row.id,
            title: row.title,
            productModule: row.product_module,
            severity: row.severity,
            viewCount: row.view_count,
            createdAt: row.created_at,
            categoryName: row.category_name,
            authorName: row.author_name,
            relevance: Number(row.relevance || 0)
        })),
        pagination: {
            total: result.total,
            page: result.page,
            limit: result.limit,
            totalPages: Math.max(Math.ceil(result.total / result.limit), 1)
        }
    };
};

export const getPopularEntries = async (limit = 10, tenantId = null) => {
    const rows = await getPopularKnowledgeEntries(limit, tenantId);
    return rows.map(row => ({
        id: row.id,
        title: row.title,
        viewCount: row.view_count,
        createdAt: row.created_at,
        categoryName: row.category_name
    }));
};

// ==================== AI Feedback Service ====================

export const recordAiFeedback = async (ctx, data, tenantId = null) => {
    if (data.entryId != null && tenantId) {
        const entry = await findKnowledgeEntryById(Number(data.entryId), tenantId);
        if (!entry) {
            const error = new Error('Knowledge entry not found');
            error.statusCode = 404;
            throw error;
        }
    }
    const id = await createKnowledgeAiFeedback({
        entryId: data.entryId || null,
        question: data.question,
        answer: data.answer,
        sourceEntryIds: data.sourceEntryIds ? JSON.stringify(data.sourceEntryIds) : null,
        isHelpful: null,
        userId: ctx.id
    });

    return { id, recorded: true };
};

export const submitAiFeedback = async (ctx, feedbackId, isHelpful, tenantId = null) => {
    if (tenantId) {
        const fb = await findKnowledgeAiFeedbackById(feedbackId);
        if (!fb) {
            const error = new Error('Feedback not found');
            error.statusCode = 404;
            throw error;
        }
        if (fb.entry_id != null) {
            const entry = await findKnowledgeEntryById(fb.entry_id, tenantId);
            if (!entry) {
                const error = new Error('Feedback not found');
                error.statusCode = 404;
                throw error;
            }
        }
    }
    await updateKnowledgeAiFeedback(feedbackId, isHelpful);
    return { id: feedbackId, isHelpful };
};

// ==================== Helper Functions ====================

const resolveOrCreateTags = async (tags) => {
    const tagIds = [];
    for (const tagName of tags) {
        const name = typeof tagName === 'string' ? tagName.trim() : tagName.name?.trim();
        if (!name) continue;

        let tag = await findKnowledgeTagByName(name);
        if (!tag) {
            const id = await createKnowledgeTag(name);
            tag = await findKnowledgeTagById(id);
        }
        tagIds.push(tag.id);
    }
    return tagIds;
};
