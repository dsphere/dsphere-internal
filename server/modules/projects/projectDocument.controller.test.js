
import { jest } from '@jest/globals';

const mockService = {
    getProjectDocuments: jest.fn(),
    getDocumentById: jest.fn(),
    createUploadDocument: jest.fn(),
    createUrlDocument: jest.fn(),
    updateDocument: jest.fn(),
    deleteDocument: jest.fn(),
};

const mockMulter = jest.fn(() => ({
    single: jest.fn(),
    array: jest.fn(),
    fields: jest.fn(),
}));
mockMulter.memoryStorage = jest.fn();

jest.unstable_mockModule('./projectDocument.service.js', () => ({
    default: mockService
}));
jest.unstable_mockModule('../../auditService.js', () => ({
    logAction: jest.fn().mockResolvedValue(undefined)
}));
jest.unstable_mockModule('multer', () => ({
    default: mockMulter
}));

const {
    getProjectDocuments,
    getDocument,
    createUploadDocument,
    createUrlDocument,
    updateDocument,
    deleteDocument
} = await import('./projectDocument.controller.js');

describe('Project Document Controller', () => {
    let req, res;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            params: {},
            body: {},
            headers: {}
        };
        res = {
            json: jest.fn(),
            status: jest.fn().mockReturnThis()
        };
    });

    describe('getProjectDocuments', () => {
        it('should return documents', async () => {
            req.params.projectId = '1';
            mockService.getProjectDocuments.mockResolvedValue([{ id: 1 }]);
            await getProjectDocuments(req, res);
            expect(mockService.getProjectDocuments).toHaveBeenCalledWith('1');
            expect(res.json).toHaveBeenCalledWith([{ id: 1 }]);
        });

        it('should handle errors', async () => {
            req.params.projectId = '1';
            mockService.getProjectDocuments.mockRejectedValue(new Error('DB Error'));
            await getProjectDocuments(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'DB Error' });
        });
    });

    describe('getDocument', () => {
        it('should return document', async () => {
            req.params.id = '1';
            mockService.getDocumentById.mockResolvedValue({ id: 1 });
            await getDocument(req, res);
            expect(mockService.getDocumentById).toHaveBeenCalledWith('1');
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should handle errors', async () => {
            req.params.id = '1';
            mockService.getDocumentById.mockRejectedValue(new Error('Not Found'));
            await getDocument(req, res);
            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Not Found' });
        });
    });

    describe('createUploadDocument', () => {
        it('should create document from upload', async () => {
            req.params.projectId = '1';
            req.body = { name: 'Doc' };
            req.file = { filename: 'test.pdf' };
            req.headers['x-user-id'] = 'user1';
            mockService.createUploadDocument.mockResolvedValue({ id: 1 });

            await createUploadDocument(req, res);

            expect(mockService.createUploadDocument).toHaveBeenCalledWith('1', { name: 'Doc', uploadedBy: 'user1' }, { filename: 'test.pdf' });
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should fallback to unknown user', async () => {
            req.params.projectId = '1';
            req.body = { name: 'Doc' };
            req.file = { filename: 'test.pdf' };
            mockService.createUploadDocument.mockResolvedValue({ id: 1 });

            await createUploadDocument(req, res);

            expect(mockService.createUploadDocument).toHaveBeenCalledWith('1', { name: 'Doc', uploadedBy: 'Unknown' }, { filename: 'test.pdf' });
        });
        
        it('should use req.user.username if present', async () => {
             req.params.projectId = '1';
             req.body = { name: 'Doc' };
             req.file = { filename: 'test.pdf' };
             req.user = { username: 'testuser' };
             mockService.createUploadDocument.mockResolvedValue({ id: 1 });
 
             await createUploadDocument(req, res);
 
             expect(mockService.createUploadDocument).toHaveBeenCalledWith('1', { name: 'Doc', uploadedBy: 'testuser' }, { filename: 'test.pdf' });
        });

        it('should handle errors', async () => {
            req.params.projectId = '1';
            mockService.createUploadDocument.mockRejectedValue(new Error('Upload Error'));
            await createUploadDocument(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Upload Error' });
        });
    });

    describe('createUrlDocument', () => {
        it('should create document from URL', async () => {
            req.params.projectId = '1';
            req.body = { name: 'Link', url: 'http://example.com' };
            req.headers['x-user-id'] = 'user1';
            mockService.createUrlDocument.mockResolvedValue({ id: 1 });

            await createUrlDocument(req, res);

            expect(mockService.createUrlDocument).toHaveBeenCalledWith('1', { name: 'Link', url: 'http://example.com', uploadedBy: 'user1' });
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });
        
        it('should fallback to unknown user', async () => {
             req.params.projectId = '1';
             req.body = { name: 'Link', url: 'http://example.com' };
             mockService.createUrlDocument.mockResolvedValue({ id: 1 });
 
             await createUrlDocument(req, res);
 
             expect(mockService.createUrlDocument).toHaveBeenCalledWith('1', { name: 'Link', url: 'http://example.com', uploadedBy: 'Unknown' });
        });

        it('should use req.user.username if present', async () => {
             req.params.projectId = '1';
             req.body = { name: 'Link', url: 'http://example.com' };
             req.user = { username: 'testuser' };
             mockService.createUrlDocument.mockResolvedValue({ id: 1 });
 
             await createUrlDocument(req, res);
 
             expect(mockService.createUrlDocument).toHaveBeenCalledWith('1', { name: 'Link', url: 'http://example.com', uploadedBy: 'testuser' });
        });

        it('should handle errors', async () => {
            req.params.projectId = '1';
            mockService.createUrlDocument.mockRejectedValue(new Error('URL Error'));
            await createUrlDocument(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'URL Error' });
        });
    });

    describe('updateDocument', () => {
        it('should update document', async () => {
            req.params.id = '1';
            req.body = { name: 'Updated' };
            mockService.updateDocument.mockResolvedValue({ id: 1 });

            await updateDocument(req, res);

            expect(mockService.updateDocument).toHaveBeenCalledWith('1', { name: 'Updated' });
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should handle errors', async () => {
            req.params.id = '1';
            mockService.updateDocument.mockRejectedValue(new Error('Update Error'));
            await updateDocument(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Update Error' });
        });
    });

    describe('deleteDocument', () => {
        it('should delete document and audit log', async () => {
            req.params.id = '1';
            mockService.getDocumentById.mockResolvedValue({ id: '1', projectId: '1', name: 'Test.pdf' });
            mockService.deleteDocument.mockResolvedValue({ success: true });

            await deleteDocument(req, res);

            expect(mockService.getDocumentById).toHaveBeenCalledWith('1');
            expect(mockService.deleteDocument).toHaveBeenCalledWith('1');
            expect(res.json).toHaveBeenCalledWith({ success: true });
        });

        it('should handle errors', async () => {
            req.params.id = '1';
            mockService.getDocumentById.mockRejectedValue(new Error('Delete Error'));
            await deleteDocument(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Delete Error' });
        });
    });
});
