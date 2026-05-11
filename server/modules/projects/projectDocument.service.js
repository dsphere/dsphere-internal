import prisma from '../../utils/prisma.js';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { uploadToOSS, getOSSClientForTenant } from '../../utils/ossClient.js';
import { throwIfStorageQuotaExceeded } from '../tenants/storageQuota.service.js';
import { prismaTenantData, requireTenantId } from '../../utils/tenantScope.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCAL_UPLOADS_DIR = path.join(__dirname, '..', '..', '..', 'uploads');

class ProjectDocumentService {
    /** Aligns project_documents rows with parent sales project tenant (nullable). */
    async resolveTenantIdForProject(projectId, callerTenantId) {
        requireTenantId(callerTenantId, 'resolveTenantIdForProject');
        const p = await prisma.projects.findUnique({
            where: { id: parseInt(String(projectId), 10), tenant_id: callerTenantId, },
            select: { tenant_id: true },
        });
        return p?.tenant_id ? String(p.tenant_id) : null;
    }

    normalizeStringIdArray(value) {
        if (value === undefined || value === null || value === '') return [];
        const parsed = typeof value === 'string' ? (() => {
            try { return JSON.parse(value); } catch { return []; }
        })() : value;
        if (!Array.isArray(parsed)) return [];
        return parsed
            .map((item) => String(item || '').trim())
            .filter(Boolean);
    }

    /**
     * Get all documents for a project
     */
    async getProjectDocuments(projectId, tenantId) {
        requireTenantId(tenantId, 'getProjectDocuments');
        const pid = parseInt(String(projectId), 10);
        const tid = await this.resolveTenantIdForProject(pid, tenantId);
        const where = {
            project_id: pid,
            tenant_id: tid,
        };
        const documents = await prisma.project_documents.findMany({
            where,
            orderBy: { created_at: 'desc' },
        });

        return documents.map(doc => this.formatDocument(doc));
    }

    /**
     * Get a single document by ID
     */
    async getDocumentById(id, tenantId) {
        requireTenantId(tenantId, 'getDocumentById');
        const document = await prisma.project_documents.findUnique({
            where: { id: parseInt(id), tenant_id: tenantId, },
        });

        if (!document) {
            throw new Error('Document not found');
        }

        return this.formatDocument(document);
    }

    /**
     * Create a new document (file upload)
     */
    async createUploadDocument(projectId, data, file, tenantId = null) {
        const { name, type, comments, uploadedBy, confirmedContactIds, confirmedMemberIds } = data;
        const normalizedContactIds = this.normalizeStringIdArray(confirmedContactIds);
        const normalizedMemberIds = this.normalizeStringIdArray(confirmedMemberIds);

        // Validate required fields
        if (!name || !type) {
            throw new Error('Name and type are required');
        }

        if (!file) {
            throw new Error('File is required for upload');
        }
        await throwIfStorageQuotaExceeded(tenantId, file.buffer?.length || 0);
        if (type === 'Customer_Confirmed' && (!normalizedContactIds.length || !normalizedMemberIds.length)) {
            throw new Error('Customer confirmed document requires confirmed contacts and members');
        }

        // Get file info
        const fileExtension = path.extname(file.originalname).toLowerCase();
        const fileType = this.getFileType(fileExtension);
        const fileSize = file.size;

        // Upload to OSS, fallback to local storage
        let filePath;
        const ossClient = await getOSSClientForTenant(tenantId);
        if (ossClient) {
            const ossResult = await uploadToOSS(file.buffer, file.originalname, 'project-documents', tenantId);
            filePath = ossResult.path;
        } else {
            const folder = 'project-documents';
            const ext = path.extname(file.originalname);
            const baseName = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9-_]/g, '');
            const localRelPath = `${folder}/${Date.now()}-${baseName}${ext}`;
            const localDir = path.join(LOCAL_UPLOADS_DIR, folder);
            if (!fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });
            fs.writeFileSync(path.join(LOCAL_UPLOADS_DIR, localRelPath), file.buffer);
            filePath = localRelPath;
            console.log(`[ProjectDocument] OSS not configured, saved locally: ${localRelPath}`);
        }

        const rowTid = requireTenantId(
            tenantId ?? (await this.resolveTenantIdForProject(projectId, tenantId)),
            'projectDocument.upload'
        );
        const document = await prisma.project_documents.create({
            data: {
                project_id: parseInt(projectId),
                name,
                type,
                source_type: 'Upload',
                file_path: filePath,
                file_type: fileType,
                file_size: BigInt(fileSize),
                comments: comments || null,
                uploaded_by: uploadedBy || null,
                confirmed_contact_ids: normalizedContactIds,
                confirmed_member_ids: normalizedMemberIds,
                ...prismaTenantData(rowTid),
            },
        });

        return this.formatDocument(document);
    }

    /**
     * Create a new document (URL)
     */
    async createUrlDocument(projectId, data, tenantId = null) {
        const { name, type, url, comments, uploadedBy, confirmedContactIds, confirmedMemberIds } = data;
        const normalizedContactIds = this.normalizeStringIdArray(confirmedContactIds);
        const normalizedMemberIds = this.normalizeStringIdArray(confirmedMemberIds);

        // Validate required fields
        if (!name || !type || !url) {
            throw new Error('Name, type, and URL are required');
        }

        // Validate URL format
        try {
            new URL(url);
        } catch {
            throw new Error('Invalid URL format');
        }
        if (type === 'Customer_Confirmed' && (!normalizedContactIds.length || !normalizedMemberIds.length)) {
            throw new Error('Customer confirmed document requires confirmed contacts and members');
        }

        const rowTid = requireTenantId(
            tenantId ?? (await this.resolveTenantIdForProject(projectId, tenantId)),
            'projectDocument.url'
        );
        const document = await prisma.project_documents.create({
            data: {
                project_id: parseInt(projectId),
                name,
                type,
                source_type: 'URL',
                url,
                comments: comments || null,
                uploaded_by: uploadedBy || null,
                confirmed_contact_ids: normalizedContactIds,
                confirmed_member_ids: normalizedMemberIds,
                ...prismaTenantData(rowTid),
            },
        });

        return this.formatDocument(document);
    }

    /**
     * Update a document
     */
    async updateDocument(id, data, tenantId) {
        requireTenantId(tenantId, 'updateDocument');
        const { name, type, comments, confirmedContactIds, confirmedMemberIds } = data;
        const normalizedContactIds = confirmedContactIds !== undefined
            ? this.normalizeStringIdArray(confirmedContactIds)
            : undefined;
        const normalizedMemberIds = confirmedMemberIds !== undefined
            ? this.normalizeStringIdArray(confirmedMemberIds)
            : undefined;
        const existing = await prisma.project_documents.findUnique({
            where: { id: parseInt(id), tenant_id: tenantId, },
            select: {
                type: true,
                confirmed_contact_ids: true,
                confirmed_member_ids: true,
                project_id: true,
                tenant_id: true,
            },
        });
        if (!existing) {
            throw new Error('Document not found');
        }

        const updateData = {};
        if (name !== undefined) updateData.name = name;
        if (type !== undefined) updateData.type = type;
        if (comments !== undefined) updateData.comments = comments;
        if (confirmedContactIds !== undefined) {
            updateData.confirmed_contact_ids = normalizedContactIds;
        }
        if (confirmedMemberIds !== undefined) {
            updateData.confirmed_member_ids = normalizedMemberIds;
        }

        const nextType = type !== undefined ? type : existing.type;
        const nextContacts = normalizedContactIds !== undefined
            ? normalizedContactIds
            : this.normalizeStringIdArray(existing.confirmed_contact_ids);
        const nextMembers = normalizedMemberIds !== undefined
            ? normalizedMemberIds
            : this.normalizeStringIdArray(existing.confirmed_member_ids);
        if (nextType === 'Customer_Confirmed' && (!nextContacts.length || !nextMembers.length)) {
            throw new Error('Customer confirmed document requires confirmed contacts and members');
        }

        const document = await prisma.project_documents.update({
            where: { id: parseInt(id), tenant_id: tenantId, },
            data: updateData
        });

        return this.formatDocument(document);
    }

    /**
     * Delete a document
     */
    async deleteDocument(id, tenantId) {
        requireTenantId(tenantId, 'deleteDocument');
        const document = await prisma.project_documents.findUnique({
            where: { id: parseInt(id), tenant_id: tenantId, },
        });

        if (!document) {
            throw new Error('Document not found');
        }

        // If it's an uploaded file, delete from OSS or local storage
        if (document.source_type === 'Upload' && document.file_path) {
            try {
                const proj = await prisma.projects.findUnique({
                    where: { id: document.project_id, tenant_id: tenantId, },
                    select: { customers: { select: { tenant_id: true } } },
                });
                const tenantIdForOss = proj?.customers?.tenant_id ? String(proj.customers.tenant_id) : null;
                const client = await getOSSClientForTenant(tenantIdForOss);
                if (client) {
                    await client.delete(document.file_path);
                    console.log(`Deleted file from OSS: ${document.file_path}`);
                } else {
                    const localPath = path.join(LOCAL_UPLOADS_DIR, document.file_path);
                    if (fs.existsSync(localPath)) {
                        fs.unlinkSync(localPath);
                        console.log(`Deleted local file: ${localPath}`);
                    }
                }
            } catch (error) {
                console.error('Failed to delete file:', error);
            }
        }

        await prisma.project_documents.delete({
            where: { id: parseInt(id), tenant_id: tenantId, }
        });

        return { success: true };
    }

    /**
     * Format document for API response
     */
    formatDocument(doc) {
        return {
            id: doc.id.toString(),
            projectId: doc.project_id.toString(),
            name: doc.name,
            type: doc.type,
            sourceType: doc.source_type,
            filePath: doc.file_path,
            url: doc.url,
            fileType: doc.file_type,
            fileSize: doc.file_size ? doc.file_size.toString() : null,
            comments: doc.comments,
            uploadedBy: doc.uploaded_by,
            confirmedContactIds: this.normalizeStringIdArray(doc.confirmed_contact_ids),
            confirmedMemberIds: this.normalizeStringIdArray(doc.confirmed_member_ids),
            createdAt: doc.created_at?.toISOString(),
            updatedAt: doc.updated_at?.toISOString()
        };
    }

    /**
     * Determine file type from extension
     */
    getFileType(extension) {
        const ext = extension.toLowerCase().replace('.', '');

        const typeMap = {
            'pdf': 'pdf',
            'doc': 'doc',
            'docx': 'doc',
            'xls': 'xls',
            'xlsx': 'xls',
            'csv': 'xls',
            'jpg': 'img',
            'jpeg': 'img',
            'png': 'img',
            'gif': 'img',
            'svg': 'img',
            'ppt': 'ppt',
            'pptx': 'ppt',
            'txt': 'txt',
            'zip': 'zip',
            'rar': 'zip'
        };

        return typeMap[ext] || 'other';
    }
}

export default new ProjectDocumentService();
