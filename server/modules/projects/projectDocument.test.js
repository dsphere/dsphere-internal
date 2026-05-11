import { jest } from '@jest/globals';

const TEN = '00000000-0000-4000-8000-000000000001';

const mockPrisma = {
    project_documents: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
    },
    projects: {
        findUnique: jest.fn().mockResolvedValue({ tenant_id: TEN }),
    },
};

const mockOssClient = {
    uploadToOSS: jest.fn(),
    getOSSClientForTenant: jest.fn(),
};

jest.unstable_mockModule('../../utils/prisma.js', () => ({
    default: mockPrisma,
}));

jest.unstable_mockModule('../../utils/ossClient.js', () => mockOssClient);

jest.unstable_mockModule('../tenants/storageQuota.service.js', () => ({
    throwIfStorageQuotaExceeded: jest.fn().mockResolvedValue(undefined),
}));

const projectDocumentService = (await import('./projectDocument.service.js')).default;

describe('Project Document Service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('getProjectDocuments', () => {
        test('should return formatted documents', async () => {
            const mockDocs = [{
                id: 1,
                project_id: 101,
                name: 'Doc 1',
                type: 'Contract',
                source_type: 'Upload',
                file_path: 'path/to/file.pdf',
                url: null,
                file_type: 'pdf',
                file_size: BigInt(1024),
                comments: 'Test',
                uploaded_by: 'User',
                created_at: new Date(),
                updated_at: new Date(),
            }];
            mockPrisma.project_documents.findMany.mockResolvedValue(mockDocs);

            const result = await projectDocumentService.getProjectDocuments(101);

            expect(mockPrisma.projects.findUnique).toHaveBeenCalled();
            expect(mockPrisma.project_documents.findMany).toHaveBeenCalledWith({
                where: {
                    project_id: 101,
                    OR: [{ tenant_id: TEN }, { tenant_id: null }],
                },
                orderBy: { created_at: 'desc' },
            });
            expect(result).toHaveLength(1);
            expect(result[0].fileSize).toBe('1024');
        });
    });

    describe('getDocumentById', () => {
        test('should return formatted document if found', async () => {
            const mockDoc = {
                id: 1,
                project_id: 101,
                name: 'Doc 1',
                created_at: new Date(),
            };
            mockPrisma.project_documents.findUnique.mockResolvedValue({
                ...mockDoc,
                tenant_id: null,
            });

            const result = await projectDocumentService.getDocumentById(1);

            expect(result.id).toBe('1');
        });

        test('should throw if not found', async () => {
            mockPrisma.project_documents.findUnique.mockResolvedValue(null);
            await expect(projectDocumentService.getDocumentById(999)).rejects.toThrow('Document not found');
        });
    });

    describe('createUploadDocument', () => {
        const file = {
            originalname: 'test.pdf',
            size: 1024,
            buffer: Buffer.from('test'),
        };
        const data = {
            name: 'Test Doc',
            type: 'Contract',
            comments: 'Comment',
            uploadedBy: 'User',
        };

        test('should validate required fields', async () => {
            await expect(projectDocumentService.createUploadDocument(101, {}, file)).rejects.toThrow('Name and type are required');
            await expect(projectDocumentService.createUploadDocument(101, data, null)).rejects.toThrow('File is required for upload');
        });

        test('should upload to OSS and create db record', async () => {
            mockOssClient.getOSSClientForTenant.mockResolvedValue({});
            mockOssClient.uploadToOSS.mockResolvedValue({ path: 'oss/path/test.pdf' });
            mockPrisma.project_documents.create.mockResolvedValue({
                id: 1,
                project_id: 101,
                ...data,
                file_path: 'oss/path/test.pdf',
                file_type: 'pdf',
                file_size: BigInt(1024),
                source_type: 'Upload',
                created_at: new Date(),
            });

            const result = await projectDocumentService.createUploadDocument(101, data, file, TEN);

            expect(mockOssClient.uploadToOSS).toHaveBeenCalledWith(
                file.buffer,
                file.originalname,
                'project-documents',
                TEN
            );
            expect(mockPrisma.project_documents.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    project_id: 101,
                    file_path: 'oss/path/test.pdf',
                    file_type: 'pdf',
                    tenant_id: TEN,
                })
            }));
            expect(result.filePath).toBe('oss/path/test.pdf');
        });

        test('should handle optional fields defaults', async () => {
             const minData = {
                name: 'Test Doc',
                type: 'Contract',
            };
            mockOssClient.uploadToOSS.mockResolvedValue({ path: 'oss/path.pdf' });
            mockPrisma.project_documents.create.mockResolvedValue({ 
                id: 1, 
                project_id: 101,
                name: 'Test Doc',
                type: 'Contract',
                source_type: 'Upload',
                file_path: 'oss/path.pdf',
                file_type: 'pdf',
                file_size: BigInt(1024),
                comments: null,
                uploaded_by: null,
                created_at: new Date(),
                updated_at: new Date()
            });

            await projectDocumentService.createUploadDocument(101, minData, file, TEN);

            expect(mockPrisma.project_documents.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    comments: null,
                    uploaded_by: null,
                    tenant_id: TEN,
                })
            }));
        });
    });

    describe('createUrlDocument', () => {
        const data = {
            name: 'Link Doc',
            type: 'Reference',
            url: 'https://example.com',
        };

        test('should validate required fields', async () => {
             await expect(projectDocumentService.createUrlDocument(101, { name: 'N' })).rejects.toThrow('Name, type, and URL are required');
        });

        test('should validate URL format', async () => {
             await expect(projectDocumentService.createUrlDocument(101, { ...data, url: 'invalid-url' })).rejects.toThrow('Invalid URL format');
        });

        test('should create db record', async () => {
            mockPrisma.project_documents.create.mockResolvedValue({
                id: 1,
                project_id: 101,
                ...data,
                source_type: 'URL',
                created_at: new Date(),
            });

            const result = await projectDocumentService.createUrlDocument(101, data, TEN);

            expect(mockPrisma.project_documents.create).toHaveBeenCalled();
            expect(result.url).toBe('https://example.com');
        });

        test('should handle optional fields defaults in URL doc', async () => {
             const minData = {
                name: 'Link Doc',
                type: 'Reference',
                url: 'https://example.com',
            };
            mockPrisma.project_documents.create.mockResolvedValue({ 
                id: 1, 
                project_id: 101,
                name: 'Link Doc',
                type: 'Reference',
                source_type: 'URL',
                url: 'https://example.com',
                comments: null,
                uploaded_by: null,
                created_at: new Date(),
                updated_at: new Date()
            });

            await projectDocumentService.createUrlDocument(101, minData, TEN);

            expect(mockPrisma.project_documents.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    comments: null,
                    uploaded_by: null,
                    tenant_id: TEN,
                })
            }));
        });
    });

    describe('updateDocument', () => {
        test('should update fields', async () => {
            mockPrisma.project_documents.findUnique.mockResolvedValue({
                type: 'Contract',
                confirmed_contact_ids: null,
                confirmed_member_ids: null,
                project_id: 101,
                tenant_id: null,
            });
            mockPrisma.project_documents.update.mockResolvedValue({
                id: 1,
                project_id: 101,
                name: 'New Name',
                created_at: new Date(),
            });

            await projectDocumentService.updateDocument(1, { name: 'New Name' });

            expect(mockPrisma.project_documents.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: { name: 'New Name' }
            });
        });

        test('should update all optional fields', async () => {
             const updateData = {
                type: 'New Type',
                comments: 'New Comment',
            };
            mockPrisma.project_documents.findUnique.mockResolvedValue({
                type: 'Contract',
                confirmed_contact_ids: null,
                confirmed_member_ids: null,
                project_id: 101,
                tenant_id: null,
            });
            mockPrisma.project_documents.update.mockResolvedValue({ 
                id: 1, 
                project_id: 101,
                name: 'Doc',
                type: 'New Type',
                comments: 'New Comment',
                created_at: new Date(),
                updated_at: new Date()
            });

            await projectDocumentService.updateDocument(1, updateData);

            expect(mockPrisma.project_documents.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: {
                    type: 'New Type',
                    comments: 'New Comment',
                }
            });
        });
    });

    describe('deleteDocument', () => {
        test('should delete document and OSS file', async () => {
            const mockDoc = {
                id: 1,
                project_id: 101,
                tenant_id: null,
                source_type: 'Upload',
                file_path: 'oss/path.pdf',
            };
            mockPrisma.project_documents.findUnique.mockResolvedValue(mockDoc);
            const mockDelete = jest.fn();
            mockOssClient.getOSSClientForTenant.mockResolvedValue({ delete: mockDelete });
            mockPrisma.project_documents.delete.mockResolvedValue(mockDoc);

            await projectDocumentService.deleteDocument(1);

            expect(mockOssClient.getOSSClientForTenant).toHaveBeenCalled();
            expect(mockDelete).toHaveBeenCalledWith('oss/path.pdf');
            expect(mockPrisma.project_documents.delete).toHaveBeenCalledWith({ where: { id: 1 } });
        });

        test('should handle OSS deletion failure', async () => {
            const mockDoc = {
                id: 1,
                project_id: 101,
                tenant_id: null,
                source_type: 'Upload',
                file_path: 'oss/path.pdf',
            };
            mockPrisma.project_documents.findUnique.mockResolvedValue(mockDoc);
            mockOssClient.getOSSClientForTenant.mockRejectedValue(new Error('OSS Error'));

            await projectDocumentService.deleteDocument(1);

            // Should still delete from DB
            expect(mockPrisma.project_documents.delete).toHaveBeenCalled();
        });

        test('should throw if doc not found', async () => {
            mockPrisma.project_documents.findUnique.mockResolvedValue(null);
            await expect(projectDocumentService.deleteDocument(999)).rejects.toThrow('Document not found');
        });
    });

    describe('getFileType', () => {
        test('should return correct types', () => {
            expect(projectDocumentService.getFileType('.pdf')).toBe('pdf');
            expect(projectDocumentService.getFileType('.docx')).toBe('doc');
            expect(projectDocumentService.getFileType('.unknown')).toBe('other');
        });
    });
});
