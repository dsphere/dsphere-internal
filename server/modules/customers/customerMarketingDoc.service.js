import prisma from '../../utils/prisma.js';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { uploadToOSS, getOSSClientForTenant } from '../../utils/ossClient.js';
import { throwIfStorageQuotaExceeded } from '../tenants/storageQuota.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCAL_UPLOADS_DIR = path.join(__dirname, '..', '..', '..', 'uploads');

/** Prisma client out of sync with schema (e.g. `prisma generate` failed on Windows EPERM). */
function isStalePrismaTenantIdError(err) {
  return (
    err != null &&
    err.name === 'PrismaClientValidationError' &&
    typeof err.message === 'string' &&
    err.message.includes('tenant_id')
  );
}

const MARKETING_DOC_SELECT_RAW = `d.id, d.tenant_id, d.customer_id, d.name, d.type, d.source_type, d.file_path, d.url, d.file_type, d.file_size, d.comments, d.uploaded_by, d.created_at, d.updated_at`;

class CustomerMarketingDocService {
  /** Tenant visibility: customer-linked rows in tenant, or tenant-wide library rows (no customer). */
  whereVisibleInTenant(tenantId) {
    return {
      OR: [
        { customers: { tenant_id: tenantId } },
        { customer_id: null, tenant_id: tenantId },
      ],
    };
  }

  /**
   * List docs visible in tenant. Falls back to SQL if generated Prisma client lacks `tenant_id`.
   */
  async findManyVisibleInTenant(tenantId) {
    try {
      return await prisma.customer_marketing_docs.findMany({
        where: {
          OR: [
            { customers: { tenant_id: tenantId } },
            { customer_id: null, tenant_id: tenantId },
          ],
        },
        orderBy: { created_at: 'desc' },
      });
    } catch (e) {
      if (!isStalePrismaTenantIdError(e)) throw e;
      return prisma.$queryRawUnsafe(
        `SELECT ${MARKETING_DOC_SELECT_RAW}
         FROM customer_marketing_docs d
         LEFT JOIN customers c ON c.id = d.customer_id
         WHERE (c.tenant_id = ? OR (d.customer_id IS NULL AND d.tenant_id = ?))
         ORDER BY d.created_at DESC`,
        tenantId,
        tenantId,
      );
    }
  }

  /**
   * Single doc by id if visible in tenant. Falls back to raw SQL when Prisma client is stale.
   */
  async findFirstVisibleInTenant(id, tenantId) {
    const nid = parseInt(id, 10);
    try {
      return await prisma.customer_marketing_docs.findFirst({
        where: {
          id: nid,
          OR: [
            { customers: { tenant_id: tenantId } },
            { customer_id: null, tenant_id: tenantId },
          ],
        },
      });
    } catch (e) {
      if (!isStalePrismaTenantIdError(e)) throw e;
      const rows = await prisma.$queryRawUnsafe(
        `SELECT ${MARKETING_DOC_SELECT_RAW}
         FROM customer_marketing_docs d
         LEFT JOIN customers c ON c.id = d.customer_id
         WHERE d.id = ?
           AND (c.tenant_id = ? OR (d.customer_id IS NULL AND d.tenant_id = ?))
         LIMIT 1`,
        nid,
        tenantId,
        tenantId,
      );
      return Array.isArray(rows) && rows.length ? rows[0] : null;
    }
  }

  /**
   * Insert row; set tenant_id via follow-up UPDATE if Prisma client rejects `tenant_id` on create.
   */
  async createMarketingDocRow(dataWithTenant) {
    const { tenant_id: tenantId, ...rest } = dataWithTenant;
    try {
      return await prisma.customer_marketing_docs.create({
        data: dataWithTenant,
      });
    } catch (e) {
      if (!isStalePrismaTenantIdError(e)) throw e;
      const created = await prisma.customer_marketing_docs.create({ data: rest });
      if (tenantId) {
        await prisma.$executeRaw`
          UPDATE customer_marketing_docs SET tenant_id = ${tenantId} WHERE id = ${created.id}
        `;
      }
      return created;
    }
  }

  async assertCustomerInTenant(customerId, tenantId) {
    const row = await prisma.customers.findFirst({
      where: { id: parseInt(customerId), tenant_id: tenantId },
      select: { id: true }
    });
    if (!row) throw new Error('Customer not found in tenant');
    return row.id;
  }

  async getDocuments(customerId, tenantId) {
    const where = {
      customers: { tenant_id: tenantId }
    };
    if (customerId) {
      const cid = await this.assertCustomerInTenant(customerId, tenantId);
      where.customer_id = cid;
    }
    const documents = await prisma.customer_marketing_docs.findMany({
      where,
      orderBy: { created_at: 'desc' },
    });
    return documents.map((doc) => this.formatDocument(doc));
  }

  async getAllDocuments(tenantId) {
    const documents = await this.findManyVisibleInTenant(tenantId);
    return documents.map((doc) => this.formatDocument(doc));
  }

  async getDocumentById(id, tenantId) {
    const document = await this.findFirstVisibleInTenant(id, tenantId);
    if (!document) throw new Error('Document not found');
    return this.formatDocument(document);
  }

  async createUploadDocument(data, file, tenantId) {
    const { name, type, comments, uploadedBy, customerId } = data;

    if (!name || !type) throw new Error('Name and type are required');
    if (!file) throw new Error('File is required for upload');
    await throwIfStorageQuotaExceeded(tenantId, file.buffer?.length || 0);
    let safeCustomerId = null;
    if (customerId) {
      safeCustomerId = await this.assertCustomerInTenant(customerId, tenantId);
    }

    const fileExtension = path.extname(file.originalname).toLowerCase();
    const fileType = this.getFileType(fileExtension);
    const fileSize = file.size;

    let filePath;
    const ossClient = await getOSSClientForTenant(tenantId);
    if (ossClient) {
      const ossResult = await uploadToOSS(file.buffer, file.originalname, 'customer-marketing-docs', tenantId);
      filePath = ossResult.path;
    } else {
      const folder = 'customer-marketing-docs';
      const ext = path.extname(file.originalname);
      const baseName = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9-_]/g, '');
      const localRelPath = `${folder}/${Date.now()}-${baseName}${ext}`;
      const localDir = path.join(LOCAL_UPLOADS_DIR, folder);
      if (!fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });
      fs.writeFileSync(path.join(LOCAL_UPLOADS_DIR, localRelPath), file.buffer);
      filePath = localRelPath;
    }

    const document = await this.createMarketingDocRow({
      tenant_id: tenantId,
      customer_id: safeCustomerId,
      name,
      type,
      source_type: 'Upload',
      file_path: filePath,
      file_type: fileType,
      file_size: BigInt(fileSize),
      comments: comments || null,
      uploaded_by: uploadedBy || null,
    });

    return this.formatDocument(document);
  }

  async createUrlDocument(data, tenantId) {
    const { name, type, url, comments, uploadedBy, customerId } = data;

    if (!name || !type || !url) throw new Error('Name, type, and URL are required');
    let safeCustomerId = null;
    if (customerId) {
      safeCustomerId = await this.assertCustomerInTenant(customerId, tenantId);
    }
    try {
      new URL(url);
    } catch {
      throw new Error('Invalid URL format');
    }

    const document = await this.createMarketingDocRow({
      tenant_id: tenantId,
      customer_id: safeCustomerId,
      name,
      type,
      source_type: 'URL',
      url,
      comments: comments || null,
      uploaded_by: uploadedBy || null,
    });

    return this.formatDocument(document);
  }

  async updateDocument(id, data, tenantId) {
    const { name, type, comments } = data;
    const existing = await this.findFirstVisibleInTenant(id, tenantId);
    if (!existing) throw new Error('Document not found');

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (type !== undefined) updateData.type = type;
    if (comments !== undefined) updateData.comments = comments;

    const document = await prisma.customer_marketing_docs.update({
      where: { id: parseInt(id) },
      data: updateData,
    });

    return this.formatDocument(document);
  }

  async deleteDocument(id, tenantId) {
    const document = await this.findFirstVisibleInTenant(id, tenantId);
    if (!document) throw new Error('Document not found');

    if (document.source_type === 'Upload' && document.file_path) {
      try {
        const client = await getOSSClientForTenant(tenantId);
        if (client) {
          await client.delete(document.file_path);
        } else {
          const localPath = path.join(LOCAL_UPLOADS_DIR, document.file_path);
          if (fs.existsSync(localPath)) fs.unlinkSync(localPath);
        }
      } catch (error) {
        console.error('Failed to delete file:', error);
      }
    }

    await prisma.customer_marketing_docs.delete({ where: { id: parseInt(id) } });
    return { success: true };
  }

  formatDocument(doc) {
    return {
      id: doc.id.toString(),
      customerId: doc.customer_id ? doc.customer_id.toString() : null,
      name: doc.name,
      type: doc.type,
      sourceType: doc.source_type,
      filePath: doc.file_path,
      url: doc.url,
      fileType: doc.file_type,
      fileSize: doc.file_size ? doc.file_size.toString() : null,
      comments: doc.comments,
      uploadedBy: doc.uploaded_by,
      createdAt: doc.created_at?.toISOString(),
      updatedAt: doc.updated_at?.toISOString(),
    };
  }

  getFileType(extension) {
    const ext = extension.toLowerCase().replace('.', '');
    const typeMap = {
      pdf: 'pdf', doc: 'doc', docx: 'doc',
      xls: 'xls', xlsx: 'xls', csv: 'xls',
      jpg: 'img', jpeg: 'img', png: 'img', gif: 'img', svg: 'img',
      ppt: 'ppt', pptx: 'ppt',
      txt: 'txt', zip: 'zip', rar: 'zip',
      mp4: 'video', webm: 'video', avi: 'video', mov: 'video',
    };
    return typeMap[ext] || 'other';
  }
}

export default new CustomerMarketingDocService();
