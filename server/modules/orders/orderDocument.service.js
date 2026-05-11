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

class OrderDocumentService {
    async resolveTenantIdForOrder(orderId) {
        const o = await prisma.orders.findUnique({
            where: { id: parseInt(String(orderId), 10) },
            select: { tenant_id: true },
        });
        return o?.tenant_id ? String(o.tenant_id) : null;
    }

    async getOrderDocuments(orderId) {
        const oid = parseInt(String(orderId), 10);
        const tid = await this.resolveTenantIdForOrder(oid);
        const documents = await prisma.order_documents.findMany({
            where: {
                order_id: oid,
                tenant_id: tid,
            },
            orderBy: { created_at: 'desc' },
        });
        return documents.map(doc => this.formatDocument(doc));
    }

    async getDocumentById(id) {
        const docId = parseInt(id);
        const docMeta = await prisma.order_documents.findUnique({
            where: { id: docId },
            select: { order_id: true },
        });
        if (!docMeta) throw new Error('Document not found');
        const expectedTid = await this.resolveTenantIdForOrder(docMeta.order_id);
        const document = await prisma.order_documents.findUnique({
            where: { id: docId, tenant_id: expectedTid },
        });
        if (!document) throw new Error('Document not found');
        return this.formatDocument(document);
    }

    async createUploadDocument(orderId, data, file, tenantId = null) {
        const { name, type, comments, uploadedBy, encrypted } = data;

        if (!name || !type) throw new Error('Name and type are required');
        if (!file) throw new Error('File is required for upload');
        await throwIfStorageQuotaExceeded(tenantId, file.buffer?.length || 0);

        const fileExtension = path.extname(file.originalname).toLowerCase();
        const fileType = this.getFileType(fileExtension);
        const fileSize = file.size;

        let filePath;
        const ossClient = await getOSSClientForTenant(tenantId);
        if (ossClient) {
            const ossResult = await uploadToOSS(file.buffer, file.originalname, 'order-documents', tenantId);
            filePath = ossResult.path;
        } else {
            const folder = 'order-documents';
            const ext = path.extname(file.originalname);
            const baseName = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9-_]/g, '');
            const localRelPath = `${folder}/${Date.now()}-${baseName}${ext}`;
            const localDir = path.join(LOCAL_UPLOADS_DIR, folder);
            if (!fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });
            fs.writeFileSync(path.join(LOCAL_UPLOADS_DIR, localRelPath), file.buffer);
            filePath = localRelPath;
            console.log(`[OrderDocument] OSS not configured, saved locally: ${localRelPath}`);
        }

        const rowTid = requireTenantId(
            tenantId ?? (await this.resolveTenantIdForOrder(orderId)),
            'orderDocument.upload'
        );
        const document = await prisma.order_documents.create({
            data: {
                order_id: parseInt(orderId),
                name,
                type,
                source_type: 'Upload',
                file_path: filePath,
                file_type: fileType,
                file_size: BigInt(fileSize),
                comments: comments || null,
                uploaded_by: uploadedBy || null,
                encrypted: encrypted === 'true' || encrypted === true,
                ...prismaTenantData(rowTid),
            },
        });

        return this.formatDocument(document);
    }

    async createUrlDocument(orderId, data, tenantId = null) {
        const { name, type, url, comments, uploadedBy } = data;

        if (!name || !type || !url) throw new Error('Name, type, and URL are required');

        try { new URL(url); } catch { throw new Error('Invalid URL format'); }

        const rowTid = requireTenantId(
            tenantId ?? (await this.resolveTenantIdForOrder(orderId)),
            'orderDocument.url'
        );
        const document = await prisma.order_documents.create({
            data: {
                order_id: parseInt(orderId),
                name,
                type,
                source_type: 'URL',
                url,
                comments: comments || null,
                uploaded_by: uploadedBy || null,
                encrypted: false,
                ...prismaTenantData(rowTid),
            },
        });

        return this.formatDocument(document);
    }

    async updateDocument(id, data) {
        const { name, type, comments } = data;

        const existing = await prisma.order_documents.findUnique({
            where: { id: parseInt(id) },
            select: { order_id: true, tenant_id: true },
        });
        if (!existing) throw new Error('Document not found');
        const expectedTid = await this.resolveTenantIdForOrder(existing.order_id);
        if (
            expectedTid != null &&
            existing.tenant_id != null &&
            String(existing.tenant_id) !== String(expectedTid)
        ) {
            throw new Error('Document not found');
        }

        const updateData = {};
        if (name !== undefined) updateData.name = name;
        if (type !== undefined) updateData.type = type;
        if (comments !== undefined) updateData.comments = comments;

        const document = await prisma.order_documents.update({
            where: { id: parseInt(id), tenant_id: expectedTid },
            data: updateData
        });

        return this.formatDocument(document);
    }

    async deleteDocument(id) {
        const existing = await prisma.order_documents.findUnique({
            where: { id: parseInt(id) },
            select: { order_id: true, tenant_id: true, source_type: true, file_path: true },
        });
        if (!existing) throw new Error('Document not found');

        const expectedTid = await this.resolveTenantIdForOrder(existing.order_id);
        if (
            expectedTid != null &&
            existing.tenant_id != null &&
            String(existing.tenant_id) !== String(expectedTid)
        ) {
            throw new Error('Document not found');
        }

        if (existing.source_type === 'Upload' && existing.file_path) {
            try {
                const client = await getOSSClientForTenant(expectedTid);
                if (client) {
                    await client.delete(existing.file_path);
                    console.log(`Deleted file from OSS: ${existing.file_path}`);
                } else {
                    const localPath = path.join(LOCAL_UPLOADS_DIR, existing.file_path);
                    if (fs.existsSync(localPath)) {
                        fs.unlinkSync(localPath);
                        console.log(`Deleted local file: ${localPath}`);
                    }
                }
            } catch (error) {
                console.error('Failed to delete file:', error);
            }
        }

        await prisma.order_documents.delete({
            where: { id: parseInt(id), tenant_id: expectedTid }
        });

        return { success: true };
    }

    formatDocument(doc) {
        return {
            id: doc.id.toString(),
            orderId: doc.order_id.toString(),
            name: doc.name,
            type: doc.type,
            sourceType: doc.source_type,
            filePath: doc.file_path,
            url: doc.url,
            fileType: doc.file_type,
            fileSize: doc.file_size ? doc.file_size.toString() : null,
            comments: doc.comments,
            uploadedBy: doc.uploaded_by,
            encrypted: doc.encrypted,
            createdAt: doc.created_at?.toISOString(),
            updatedAt: doc.updated_at?.toISOString()
        };
    }

    getFileType(extension) {
        const ext = extension.toLowerCase().replace('.', '');
        const typeMap = {
            'pdf': 'pdf', 'doc': 'doc', 'docx': 'doc',
            'xls': 'xls', 'xlsx': 'xls', 'csv': 'xls',
            'jpg': 'img', 'jpeg': 'img', 'png': 'img', 'gif': 'img', 'svg': 'img',
            'ppt': 'ppt', 'pptx': 'ppt',
            'txt': 'txt', 'zip': 'zip', 'rar': 'zip'
        };
        return typeMap[ext] || 'other';
    }
}

export default new OrderDocumentService();
