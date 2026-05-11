import prisma from '../../utils/prisma.js';
import path from 'path';
import { uploadToOSS, getOSSClientForTenant } from '../../utils/ossClient.js';
import { throwIfStorageQuotaExceeded } from '../tenants/storageQuota.service.js';

class ReleaseDocumentService {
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

    normalizeSoftwareSubtype(value) {
        const normalized = String(value || '').trim();
        if (!normalized) return null;
        if (normalized === 'Client' || normalized === 'Plugin') {
            return normalized;
        }
        return null;
    }

    normalizeDocumentType(type, softwareSubtype) {
        const normalizedType = String(type || '').trim();
        const normalizedSubtype = this.normalizeSoftwareSubtype(softwareSubtype);

        if (normalizedType === 'Client' || normalizedType === 'Plugin') {
            return {
                type: 'Software',
                softwareSubtype: normalizedSubtype || normalizedType
            };
        }

        if (normalizedType === 'Software') {
            return {
                type: 'Software',
                softwareSubtype: normalizedSubtype
            };
        }

        return {
            type: normalizedType || 'Other',
            softwareSubtype: normalizedSubtype
        };
    }

    parseUserId(value) {
        const text = String(value || '').trim();
        if (!text) return null;
        if (!/^\d+$/.test(text)) return null;
        const parsed = Number.parseInt(text, 10);
        return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
    }

    async buildUploaderNameMap(documents, tenantId) {
        const ids = Array.from(new Set(
            (Array.isArray(documents) ? documents : [])
                .map((doc) => this.parseUserId(doc?.uploaded_by))
                .filter((id) => id !== null)
        ));
        if (!ids.length) return new Map();

        const users = await prisma.users.findMany({
            where: { id: { in: ids }, tenant_id: tenantId },
            select: { id: true, name: true }
        });
        const mapped = new Map();
        for (const user of users) {
            if (!user?.name) continue;
            mapped.set(String(user.id), user.name);
        }
        return mapped;
    }

    async getReleaseDocuments(releaseId, tenantId) {
        const documents = await prisma.release_documents.findMany({
            where: { release_id: String(releaseId), tenant_id: tenantId },
            orderBy: { created_at: 'desc' }
        });
        const uploaderNameMap = await this.buildUploaderNameMap(documents, tenantId);
        return documents.map((doc) => this.formatDocument(doc, uploaderNameMap));
    }

    async getDocumentById(id, tenantId) {
        const document = await prisma.release_documents.findUnique({
            where: { id: parseInt(id, 10), tenant_id: tenantId }
        });
        if (!document) throw new Error('Document not found');
        const uploaderNameMap = await this.buildUploaderNameMap([document], tenantId);
        return this.formatDocument(document, uploaderNameMap);
    }

    async createUploadDocument(releaseId, data, file, tenantId = null) {
        const { name, type, comments, uploadedBy, confirmedContactIds, confirmedMemberIds, softwareSubtype } = data;
        const normalizedContactIds = this.normalizeStringIdArray(confirmedContactIds);
        const normalizedMemberIds = this.normalizeStringIdArray(confirmedMemberIds);
        const normalizedDocumentType = this.normalizeDocumentType(type, softwareSubtype);

        if (!name || !String(type || '').trim()) throw new Error('Name and type are required');
        if (!file) throw new Error('File is required for upload');
        await throwIfStorageQuotaExceeded(tenantId, file.buffer?.length || 0);
        if (normalizedDocumentType.type === 'Customer_Confirmed' && (!normalizedContactIds.length || !normalizedMemberIds.length)) {
            throw new Error('Customer confirmed document requires confirmed contacts and members');
        }

        const fileExtension = path.extname(file.originalname).toLowerCase();
        const fileType = this.getFileType(fileExtension);
        const fileSize = file.size;
        const ossResult = await uploadToOSS(file.buffer, file.originalname, 'release-documents', tenantId);

        const document = await prisma.release_documents.create({
            data: {
                tenant_id: tenantId,
                release_id: String(releaseId),
                name,
                type: normalizedDocumentType.type,
                software_subtype: normalizedDocumentType.softwareSubtype,
                source_type: 'Upload',
                file_path: ossResult.path,
                file_type: fileType,
                file_size: BigInt(fileSize),
                comments: comments || null,
                uploaded_by: uploadedBy || null,
                confirmed_contact_ids: normalizedContactIds,
                confirmed_member_ids: normalizedMemberIds
            }
        });
        return this.formatDocument(document);
    }

    async createUrlDocument(releaseId, data, tenantId = null) {
        const { name, type, url, comments, uploadedBy, confirmedContactIds, confirmedMemberIds, softwareSubtype } = data;
        const normalizedContactIds = this.normalizeStringIdArray(confirmedContactIds);
        const normalizedMemberIds = this.normalizeStringIdArray(confirmedMemberIds);
        const normalizedDocumentType = this.normalizeDocumentType(type, softwareSubtype);

        if (!name || !String(type || '').trim() || !url) throw new Error('Name, type, and URL are required');
        try {
            new URL(url);
        } catch {
            throw new Error('Invalid URL format');
        }
        if (normalizedDocumentType.type === 'Customer_Confirmed' && (!normalizedContactIds.length || !normalizedMemberIds.length)) {
            throw new Error('Customer confirmed document requires confirmed contacts and members');
        }

        const document = await prisma.release_documents.create({
            data: {
                tenant_id: tenantId,
                release_id: String(releaseId),
                name,
                type: normalizedDocumentType.type,
                software_subtype: normalizedDocumentType.softwareSubtype,
                source_type: 'URL',
                url,
                comments: comments || null,
                uploaded_by: uploadedBy || null,
                confirmed_contact_ids: normalizedContactIds,
                confirmed_member_ids: normalizedMemberIds
            }
        });
        return this.formatDocument(document);
    }

    async updateDocument(id, data, tenantId) {
        const { name, type, comments, confirmedContactIds, confirmedMemberIds, softwareSubtype } = data;
        const normalizedContactIds = confirmedContactIds !== undefined
            ? this.normalizeStringIdArray(confirmedContactIds)
            : undefined;
        const normalizedMemberIds = confirmedMemberIds !== undefined
            ? this.normalizeStringIdArray(confirmedMemberIds)
            : undefined;
        const existing = await prisma.release_documents.findUnique({
            where: { id: parseInt(id, 10), tenant_id: tenantId },
            select: { type: true, software_subtype: true, confirmed_contact_ids: true, confirmed_member_ids: true }
        });
        if (!existing) throw new Error('Document not found');

        const normalizedDocumentType = type !== undefined || softwareSubtype !== undefined
            ? this.normalizeDocumentType(
                type !== undefined ? type : existing.type,
                softwareSubtype !== undefined ? softwareSubtype : existing.software_subtype
            )
            : null;

        const updateData = {};
        if (name !== undefined) updateData.name = name;
        if (normalizedDocumentType) {
            updateData.type = normalizedDocumentType.type;
            updateData.software_subtype = normalizedDocumentType.softwareSubtype;
        }
        if (comments !== undefined) updateData.comments = comments;
        if (confirmedContactIds !== undefined) updateData.confirmed_contact_ids = normalizedContactIds;
        if (confirmedMemberIds !== undefined) updateData.confirmed_member_ids = normalizedMemberIds;

        const nextType = normalizedDocumentType?.type || existing.type;
        const nextContacts = normalizedContactIds !== undefined
            ? normalizedContactIds
            : this.normalizeStringIdArray(existing.confirmed_contact_ids);
        const nextMembers = normalizedMemberIds !== undefined
            ? normalizedMemberIds
            : this.normalizeStringIdArray(existing.confirmed_member_ids);
        if (nextType === 'Customer_Confirmed' && (!nextContacts.length || !nextMembers.length)) {
            throw new Error('Customer confirmed document requires confirmed contacts and members');
        }

        const document = await prisma.release_documents.update({
            where: { id: parseInt(id, 10), tenant_id: tenantId },
            data: updateData
        });
        return this.formatDocument(document);
    }

    async deleteDocument(id, tenantId) {
        const document = await prisma.release_documents.findUnique({
            where: { id: parseInt(id, 10), tenant_id: tenantId }
        });
        if (!document) throw new Error('Document not found');

        if (document.source_type === 'Upload' && document.file_path) {
            try {
                let tenantIdForOss = null;
                const uid = parseInt(String(document.uploaded_by || ''), 10);
                if (Number.isFinite(uid) && uid > 0) {
                    const u = await prisma.users.findUnique({
                        where: { id: uid },
                        select: { tenant_id: true },
                    });
                    tenantIdForOss = u?.tenant_id ? String(u.tenant_id) : null;
                }
                const client = await getOSSClientForTenant(tenantIdForOss);
                if (client) {
                    await client.delete(document.file_path);
                }
            } catch (error) {
                console.error('Failed to delete file from OSS:', error);
            }
        }

        await prisma.release_documents.delete({
            where: { id: parseInt(id, 10), tenant_id: tenantId }
        });
        return { success: true };
    }

    formatDocument(doc, uploaderNameMap = new Map()) {
        const uploaderRaw = doc.uploaded_by;
        const uploaderName = uploaderRaw ? (uploaderNameMap.get(String(uploaderRaw)) || null) : null;
        return {
            id: String(doc.id),
            releaseId: String(doc.release_id),
            name: doc.name,
            type: doc.type,
            softwareSubtype: doc.software_subtype || null,
            sourceType: doc.source_type,
            filePath: doc.file_path,
            url: doc.url,
            fileType: doc.file_type,
            fileSize: doc.file_size ? doc.file_size.toString() : null,
            comments: doc.comments,
            uploadedBy: uploaderName || uploaderRaw,
            confirmedContactIds: this.normalizeStringIdArray(doc.confirmed_contact_ids),
            confirmedMemberIds: this.normalizeStringIdArray(doc.confirmed_member_ids),
            createdAt: doc.created_at?.toISOString(),
            updatedAt: doc.updated_at?.toISOString()
        };
    }

    getFileType(extension) {
        const ext = extension.toLowerCase().replace('.', '');
        const typeMap = {
            pdf: 'pdf',
            doc: 'doc',
            docx: 'doc',
            xls: 'xls',
            xlsx: 'xls',
            csv: 'xls',
            jpg: 'img',
            jpeg: 'img',
            png: 'img',
            gif: 'img',
            svg: 'img',
            ppt: 'ppt',
            pptx: 'ppt',
            txt: 'txt',
            zip: 'zip',
            rar: 'zip'
        };
        return typeMap[ext] || 'other';
    }
}

export default new ReleaseDocumentService();
