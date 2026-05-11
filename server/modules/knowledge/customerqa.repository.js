import knex from '../../utils/db.js';
import { withTenantId } from '../../utils/tenantScope.js';

// ==================== Knowledge Entries ====================

export const createKnowledgeEntry = async (data, tenantId = null) => {
    const [id] = await knex('knowledge_entries').insert(
        withTenantId(
            {
                title: data.title,
                problem_description: data.problemDescription,
                solution: data.solution,
                category_id: data.categoryId,
                product_module: data.productModule,
                severity: data.severity || 'medium',
                status: data.status || 'draft',
                author_id: data.authorId,
                view_count: 0
            },
            tenantId
        )
    );
    return id;
};

export const findKnowledgeEntryById = async (id, tenantId = null) => {
    let q = knex('knowledge_entries as ke')
        .leftJoin('knowledge_categories as kc', 'ke.category_id', 'kc.id')
        .leftJoin('users as u', 'ke.author_id', 'u.id')
        .where('ke.id', id)
        .whereNull('ke.deleted_at');
    if (tenantId) {
        q = q.where('ke.tenant_id', tenantId);
    }
    const rows = await q
        .select(
            'ke.*',
            'kc.name as category_name',
            'u.name as author_name',
            'u.avatar_url as author_avatar_url'
        )
        .first();
    return rows || null;
};

export const listKnowledgeEntries = async (
    { categoryId, status, authorId, customerId, tags, search, page, limit },
    tenantId = null
) => {
    let query = knex('knowledge_entries as ke')
        .leftJoin('knowledge_categories as kc', 'ke.category_id', 'kc.id')
        .leftJoin('users as u', 'ke.author_id', 'u.id')
        .whereNull('ke.deleted_at')
        .select(
            'ke.id',
            'ke.title',
            'ke.product_module',
            'ke.severity',
            'ke.status',
            'ke.view_count',
            'ke.created_at',
            'ke.updated_at',
            'kc.name as category_name',
            'u.name as author_name',
            'u.avatar_url as author_avatar_url'
        );

    if (tenantId) {
        query = query.where('ke.tenant_id', tenantId);
    }

    if (categoryId) {
        query = query.where('ke.category_id', categoryId);
    }
    if (status) {
        query = query.where('ke.status', status);
    }
    if (authorId) {
        query = query.where('ke.author_id', authorId);
    }
    if (customerId) {
        query = query.whereExists(function() {
            this.select('*')
                .from('knowledge_entry_customers as kec')
                .whereRaw('kec.entry_id = ke.id')
                .where('kec.customer_id', customerId);
        });
    }
    if (tags && tags.length > 0) {
        query = query.whereExists(function() {
            this.select('*')
                .from('knowledge_entry_tags as ket')
                .whereRaw('ket.entry_id = ke.id')
                .whereIn('ket.tag_id', tags);
        });
    }

    // Full-text search with ngram parser
    if (search) {
        query = query.whereRaw(
            'MATCH(ke.title, ke.problem_description, ke.solution) AGAINST(? IN NATURAL LANGUAGE MODE)',
            [search]
        );
    }

    // Get total count
    const countQuery = query.clone().clearSelect();
    const [{ total }] = await countQuery.count('* as total');
    const totalNum = Number(total);

    // Apply pagination
    const offset = (page - 1) * limit;
    const rows = await query
        .orderBy('ke.created_at', 'desc')
        .limit(limit)
        .offset(offset);

    return {
        rows,
        total: totalNum,
        page,
        limit
    };
};

export const updateKnowledgeEntry = async (id, data, tenantId = null) => {
    let q = knex('knowledge_entries').where('id', id);
    if (tenantId) {
        q = q.where('tenant_id', tenantId);
    }
    await q.update({
            title: data.title,
            problem_description: data.problemDescription,
            solution: data.solution,
            category_id: data.categoryId,
            product_module: data.productModule,
            severity: data.severity,
            status: data.status,
            updated_at: knex.fn.now()
        });
};

export const softDeleteKnowledgeEntry = async (id, tenantId = null) => {
    let q = knex('knowledge_entries').where('id', id);
    if (tenantId) {
        q = q.where('tenant_id', tenantId);
    }
    await q.update({ deleted_at: knex.fn.now() });
};

export const restoreKnowledgeEntry = async (id, tenantId = null) => {
    let q = knex('knowledge_entries').where('id', id);
    if (tenantId) {
        q = q.where('tenant_id', tenantId);
    }
    await q.update({ deleted_at: null });
};

export const incrementViewCount = async (id, tenantId = null) => {
    let q = knex('knowledge_entries').where('id', id);
    if (tenantId) {
        q = q.where('tenant_id', tenantId);
    }
    await q.increment('view_count', 1);
};

// ==================== Knowledge Categories ====================

export const createKnowledgeCategory = async (data) => {
    const [id] = await knex('knowledge_categories').insert({
        name: data.name,
        description: data.description || null,
        created_by: data.createdBy || null,
        updated_by: data.updatedBy || null,
        parent_id: data.parentId,
        sort_order: data.sortOrder || 0
    });
    return id;
};

export const findKnowledgeCategoryById = async (id, tenantId = null) => {
    let q = knex('knowledge_categories as kc')
        .leftJoin('users as cu', 'kc.created_by', 'cu.id')
        .leftJoin('users as uu', 'kc.updated_by', 'uu.id')
        .where('kc.id', id);
    if (tenantId) {
        q = q.where(function scoped() {
            this.where('cu.tenant_id', tenantId)
                .orWhere('uu.tenant_id', tenantId)
                .orWhereExists(function () {
                this.select(1)
                    .from('knowledge_entries as ke')
                    .whereRaw('ke.category_id = kc.id')
                    .where('ke.tenant_id', tenantId);
            });
        });
    }
    return q
        .select(
            'kc.*',
            'cu.name as created_by_name',
            'cu.avatar_url as created_by_avatar_url',
            'uu.name as updated_by_name',
            'uu.avatar_url as updated_by_avatar_url'
        )
        .first();
};

export const listKnowledgeCategories = async (tenantId = null) => {
    let q = knex('knowledge_categories as kc')
        .leftJoin('users as cu', 'kc.created_by', 'cu.id')
        .leftJoin('users as uu', 'kc.updated_by', 'uu.id')
        .select(
            'kc.*',
            'cu.name as created_by_name',
            'cu.avatar_url as created_by_avatar_url',
            'uu.name as updated_by_name',
            'uu.avatar_url as updated_by_avatar_url'
        );
    if (tenantId) {
        q = q.where(function scoped() {
            this.where('cu.tenant_id', tenantId)
                .orWhere('uu.tenant_id', tenantId)
                .orWhereExists(function () {
                this.select(1)
                    .from('knowledge_entries as ke')
                    .whereRaw('ke.category_id = kc.id')
                    .where('ke.tenant_id', tenantId);
            });
        });
    }
    return q.orderBy('sort_order', 'asc').orderBy('name', 'asc');
};

export const updateKnowledgeCategory = async (id, data, tenantId = null) => {
    let q = knex('knowledge_categories as kc').where('kc.id', id);
    if (tenantId) {
        q = q.where(function scoped() {
            this.whereExists(
                knex('users as cu')
                    .whereRaw('cu.id = kc.created_by')
                    .andWhere('cu.tenant_id', tenantId)
            ).orWhereExists(
                knex('knowledge_entries as ke')
                    .whereRaw('ke.category_id = kc.id')
                    .andWhere('ke.tenant_id', tenantId)
            );
        });
    }
    await q
        .update({
            name: data.name,
            description: data.description ?? null,
            updated_by: data.updatedBy || null,
            parent_id: data.parentId,
            sort_order: data.sortOrder,
            updated_at: knex.fn.now()
        });
};

export const deleteKnowledgeCategory = async (id, tenantId = null) => {
    let q = knex('knowledge_categories as kc').where('kc.id', id);
    if (tenantId) {
        q = q.where(function scoped() {
            this.whereExists(
                knex('users as cu')
                    .whereRaw('cu.id = kc.created_by')
                    .andWhere('cu.tenant_id', tenantId)
            ).orWhereExists(
                knex('knowledge_entries as ke')
                    .whereRaw('ke.category_id = kc.id')
                    .andWhere('ke.tenant_id', tenantId)
            );
        });
    }
    await q.delete();
};

// ==================== Knowledge Tags ====================

export const createKnowledgeTag = async (data) => {
    const [id] = await knex('knowledge_tags').insert({
        name: data.name,
        created_by: data.createdBy || null,
        updated_by: data.updatedBy || null
    });
    return id;
};

export const findKnowledgeTagByName = async (name, tenantId = null) => {
    let q = knex('knowledge_tags as kt')
        .leftJoin('users as cu', 'kt.created_by', 'cu.id')
        .leftJoin('users as uu', 'kt.updated_by', 'uu.id')
        .where('kt.name', name)
        .select(
            'kt.*',
            'cu.name as created_by_name',
            'cu.avatar_url as created_by_avatar_url',
            'uu.name as updated_by_name',
            'uu.avatar_url as updated_by_avatar_url'
        );
    if (tenantId) {
        q = q.where(function scoped() {
            this.where('cu.tenant_id', tenantId)
                .orWhereExists(
                    knex('knowledge_entry_tags as ket')
                        .join('knowledge_entries as ke', 'ke.id', 'ket.entry_id')
                        .whereRaw('ket.tag_id = kt.id')
                        .andWhere('ke.tenant_id', tenantId)
                );
        });
    }
    return q.first();
};

export const findKnowledgeTagById = async (id, tenantId = null) => {
    let q = knex('knowledge_tags as kt')
        .leftJoin('users as cu', 'kt.created_by', 'cu.id')
        .leftJoin('users as uu', 'kt.updated_by', 'uu.id')
        .where('kt.id', id)
        .select(
            'kt.*',
            'cu.name as created_by_name',
            'cu.avatar_url as created_by_avatar_url',
            'uu.name as updated_by_name',
            'uu.avatar_url as updated_by_avatar_url'
        );
    if (tenantId) {
        q = q.where(function scoped() {
            this.where('cu.tenant_id', tenantId)
                .orWhereExists(
                    knex('knowledge_entry_tags as ket')
                        .join('knowledge_entries as ke', 'ke.id', 'ket.entry_id')
                        .whereRaw('ket.tag_id = kt.id')
                        .andWhere('ke.tenant_id', tenantId)
                );
        });
    }
    return q.first();
};

export const listKnowledgeTags = async (tenantId = null) => {
    let q = knex('knowledge_tags as kt')
        .leftJoin('users as cu', 'kt.created_by', 'cu.id')
        .leftJoin('users as uu', 'kt.updated_by', 'uu.id')
        .select(
            'kt.*',
            'cu.name as created_by_name',
            'cu.avatar_url as created_by_avatar_url',
            'uu.name as updated_by_name',
            'uu.avatar_url as updated_by_avatar_url'
        )
        .orderBy('usage_count', 'desc')
        .orderBy('name', 'asc');
    if (tenantId) {
        q = q.where(function scoped() {
            this.where('cu.tenant_id', tenantId)
                .orWhereExists(
                    knex('knowledge_entry_tags as ket')
                        .join('knowledge_entries as ke', 'ke.id', 'ket.entry_id')
                        .whereRaw('ket.tag_id = kt.id')
                        .andWhere('ke.tenant_id', tenantId)
                );
        });
    }
    return q;
};

export const updateKnowledgeTag = async (id, data, tenantId = null) => {
    let q = knex('knowledge_tags').where('id', id);
    if (tenantId) {
        q = q.whereExists(
            knex('users as u')
                .whereRaw('u.id = knowledge_tags.created_by')
                .andWhere('u.tenant_id', tenantId)
        );
    }
    await q
        .update({
            name: data.name,
            updated_by: data.updatedBy || null,
            updated_at: knex.fn.now()
        });
};

export const deleteKnowledgeTag = async (id, tenantId = null) => {
    let q = knex('knowledge_tags').where('id', id);
    if (tenantId) {
        q = q.whereExists(
            knex('users as u')
                .whereRaw('u.id = knowledge_tags.created_by')
                .andWhere('u.tenant_id', tenantId)
        );
    }
    await q.delete();
};

export const incrementTagUsage = async (id) => {
    await knex('knowledge_tags')
        .where('id', id)
        .increment('usage_count', 1);
};

export const decrementTagUsage = async (id) => {
    await knex('knowledge_tags')
        .where('id', id)
        .decrement('usage_count', 1);
};

// ==================== Knowledge Entry Customers ====================

export const addCustomerToEntry = async (entryId, customerId, tenantId = null) => {
    await knex('knowledge_entry_customers').insert(
        withTenantId({ entry_id: entryId, customer_id: customerId }, tenantId)
    );
};

export const removeCustomerFromEntry = async (entryId, customerId, tenantId = null) => {
    let q = knex('knowledge_entry_customers').where({ entry_id: entryId, customer_id: customerId });
    if (tenantId) {
        q = q.where('tenant_id', tenantId);
    }
    await q.delete();
};

export const getCustomersForEntry = async (entryId, tenantId = null) => {
    let q = knex('knowledge_entry_customers as kec')
        .join('customers as c', 'kec.customer_id', 'c.id')
        .where('kec.entry_id', entryId);
    if (tenantId) {
        q = q.where('kec.tenant_id', tenantId);
    }
    return q.select('c.id', 'c.company_name', 'c.short_name', 'c.logo');
};

export const setCustomersForEntry = async (entryId, customerIds, tenantId = null) => {
    let del = knex('knowledge_entry_customers').where('entry_id', entryId);
    if (tenantId) {
        del = del.where('tenant_id', tenantId);
    }
    await del.delete();

    if (customerIds && customerIds.length > 0) {
        const inserts = customerIds.map((customerId) =>
            withTenantId({ entry_id: entryId, customer_id: customerId }, tenantId)
        );
        await knex('knowledge_entry_customers').insert(inserts);
    }
};

// ==================== Knowledge Entry Tags ====================

export const addTagToEntry = async (entryId, tagId) => {
    await knex('knowledge_entry_tags').insert({ entry_id: entryId, tag_id: tagId });
};

export const removeTagFromEntry = async (entryId, tagId) => {
    await knex('knowledge_entry_tags')
        .where({ entry_id: entryId, tag_id: tagId })
        .delete();
};

export const getTagsForEntry = async (entryId) => {
    return knex('knowledge_entry_tags as ket')
        .join('knowledge_tags as kt', 'ket.tag_id', 'kt.id')
        .where('ket.entry_id', entryId)
        .select('kt.id', 'kt.name', 'kt.usage_count');
};

export const setTagsForEntry = async (entryId, tagIds) => {
    await knex('knowledge_entry_tags')
        .where('entry_id', entryId)
        .delete();
    
    if (tagIds.length > 0) {
        const inserts = tagIds.map(tagId => ({ entry_id: entryId, tag_id: tagId }));
        await knex('knowledge_entry_tags').insert(inserts);
    }
};

// ==================== Knowledge Versions ====================

export const createKnowledgeVersion = async (data) => {
    const [id] = await knex('knowledge_versions').insert({
        entry_id: data.entryId,
        version_number: data.versionNumber,
        title: data.title,
        problem_description: data.problemDescription,
        solution: data.solution,
        change_reason: data.changeReason,
        changed_by: data.changedBy
    });
    return id;
};

export const listKnowledgeVersions = async (entryId, { page, limit }, tenantId = null) => {
    let countQuery = knex('knowledge_versions as kv').where('kv.entry_id', entryId);
    if (tenantId) {
        countQuery = countQuery
            .join('knowledge_entries as ke', 'ke.id', 'kv.entry_id')
            .where('ke.tenant_id', tenantId);
    }
    const [{ total }] = await countQuery.count('* as total');
    const totalNum = Number(total);

    const offset = (page - 1) * limit;
    let listQ = knex('knowledge_versions as kv')
        .join('users as u', 'kv.changed_by', 'u.id')
        .where('kv.entry_id', entryId);
    if (tenantId) {
        listQ = listQ
            .join('knowledge_entries as ke', 'ke.id', 'kv.entry_id')
            .where('ke.tenant_id', tenantId);
    }
    const rows = await listQ
        .select('kv.*', 'u.name as changed_by_name')
        .orderBy('kv.version_number', 'desc')
        .limit(limit)
        .offset(offset);

    return { rows, total: totalNum, page, limit };
};

export const findKnowledgeVersionByNumber = async (entryId, versionNumber, tenantId = null) => {
    let q = knex('knowledge_versions as kv').where({
        'kv.entry_id': entryId,
        'kv.version_number': versionNumber
    });
    if (tenantId) {
        q = q.join('knowledge_entries as ke', 'ke.id', 'kv.entry_id').where('ke.tenant_id', tenantId);
    }
    return q.select('kv.*').first();
};

export const getLatestVersionNumber = async (entryId, tenantId = null) => {
    let q = knex('knowledge_versions as kv').where('kv.entry_id', entryId);
    if (tenantId) {
        q = q.join('knowledge_entries as ke', 'ke.id', 'kv.entry_id').where('ke.tenant_id', tenantId);
    }
    const result = await q.max('kv.version_number as max').first();
    return result?.max || 0;
};

// ==================== Knowledge Attachments ====================

export const createKnowledgeAttachment = async (data) => {
    const [id] = await knex('knowledge_attachments').insert({
        entry_id: data.entryId,
        file_name: data.fileName,
        file_path: data.filePath,
        file_size: data.fileSize,
        mime_type: data.mimeType,
        uploaded_by: data.uploadedBy
    });
    return id;
};

export const listKnowledgeAttachments = async (entryId, tenantId = null) => {
    let q = knex('knowledge_attachments as ka')
        .join('users as u', 'ka.uploaded_by', 'u.id')
        .where('ka.entry_id', entryId);
    if (tenantId) {
        q = q
            .join('knowledge_entries as ke', 'ke.id', 'ka.entry_id')
            .where('ke.tenant_id', tenantId);
    }
    return q.select('ka.*', 'u.name as uploaded_by_name').orderBy('ka.created_at', 'desc');
};

export const findKnowledgeAttachmentById = async (id, tenantId = null) => {
    let q = knex('knowledge_attachments as ka').where('ka.id', id);
    if (tenantId) {
        q = q
            .join('knowledge_entries as ke', 'ke.id', 'ka.entry_id')
            .where('ke.tenant_id', tenantId)
            .select('ka.*');
    } else {
        q = q.select('ka.*');
    }
    return q.first();
};

export const deleteKnowledgeAttachment = async (id, tenantId = null) => {
    if (tenantId) {
        const row = await findKnowledgeAttachmentById(id, tenantId);
        if (!row) return;
    }
    await knex('knowledge_attachments').where('id', id).delete();
};

// ==================== Knowledge AI Feedback ====================

export const createKnowledgeAiFeedback = async (data) => {
    const [id] = await knex('knowledge_ai_feedback').insert({
        entry_id: data.entryId,
        question: data.question,
        answer: data.answer,
        source_entry_ids: data.sourceEntryIds,
        is_helpful: data.isHelpful,
        user_id: data.userId
    });
    return id;
};

export const updateKnowledgeAiFeedback = async (id, isHelpful) => {
    await knex('knowledge_ai_feedback')
        .where('id', id)
        .update({ is_helpful: isHelpful });
};

export const findKnowledgeAiFeedbackById = async (id) => {
    return knex('knowledge_ai_feedback').where('id', id).first();
};

// ==================== Search ====================

export const searchKnowledgeEntries = async (query, { categoryId, tags, page, limit }, tenantId = null) => {
    let sql = knex('knowledge_entries as ke')
        .leftJoin('knowledge_categories as kc', 'ke.category_id', 'kc.id')
        .leftJoin('users as u', 'ke.author_id', 'u.id')
        .whereNull('ke.deleted_at')
        .where('ke.status', 'published')
        .whereRaw(
            'MATCH(ke.title, ke.problem_description, ke.solution) AGAINST(? IN NATURAL LANGUAGE MODE)',
            [query]
        )
        .select(
            'ke.id',
            'ke.title',
            'ke.product_module',
            'ke.severity',
            'ke.view_count',
            'ke.created_at',
            'kc.name as category_name',
            'u.name as author_name',
            'u.avatar_url as author_avatar_url',
            knex.raw('MATCH(ke.title, ke.problem_description, ke.solution) AGAINST(? IN NATURAL LANGUAGE MODE) as relevance', [query])
        );

    if (tenantId) {
        sql = sql.where('ke.tenant_id', tenantId);
    }

    if (categoryId) {
        sql = sql.where('ke.category_id', categoryId);
    }

    // Tag filtering
    if (tags && tags.length > 0) {
        sql = sql.whereExists(function() {
            this.select('*')
                .from('knowledge_entry_tags as ket')
                .join('knowledge_tags as kt', 'ket.tag_id', 'kt.id')
                .whereRaw('ket.entry_id = ke.id')
                .whereIn('kt.name', tags);
        });
    }

    // Get total count
    const countQuery = sql.clone().clearSelect();
    const [{ total }] = await countQuery.count('* as total');
    const totalNum = Number(total);

    // Apply pagination
    const offset = (page - 1) * limit;
    const rows = await sql
        .orderBy('relevance', 'desc')
        .orderBy('ke.view_count', 'desc')
        .limit(limit)
        .offset(offset);

    return { rows, total: totalNum, page, limit };
};

export const getPopularKnowledgeEntries = async (limit = 10, tenantId = null) => {
    let q = knex('knowledge_entries as ke')
        .leftJoin('knowledge_categories as kc', 'ke.category_id', 'kc.id')
        .whereNull('ke.deleted_at')
        .where('ke.status', 'published')
        .select(
            'ke.id',
            'ke.title',
            'ke.view_count',
            'ke.created_at',
            'kc.name as category_name'
        )
        .orderBy('ke.view_count', 'desc')
        .limit(limit);
    if (tenantId) {
        q = q.where('ke.tenant_id', tenantId);
    }
    return q;
};
