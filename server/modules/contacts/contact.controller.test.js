
import { jest } from '@jest/globals';

const mockService = {
    updateContact: jest.fn(),
    batchCreateContacts: jest.fn(),
    deleteContact: jest.fn()
};

const mockHasApiPermissionFromReq = jest.fn(() => true);
const mockHasPagePermissionFromReq = jest.fn(() => true);

jest.unstable_mockModule('./contact.service.js', () => mockService);
jest.unstable_mockModule('../../config/authz.js', () => ({
    hasApiPermissionFromReq: mockHasApiPermissionFromReq,
    hasPagePermissionFromReq: mockHasPagePermissionFromReq
}));

const { updateContact, batchCreateContacts, deleteContact } = await import('./contact.controller.js');

describe('Contact Controller', () => {
    let req, res;

    beforeEach(() => {
        jest.clearAllMocks();
        mockHasApiPermissionFromReq.mockImplementation(() => true);
        mockHasPagePermissionFromReq.mockImplementation(() => true);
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

    describe('updateContact', () => {
        it('should update contact', async () => {
            req.params.id = '1';
            req.body = { name: 'New Name' };
            req.headers['x-user-name'] = 'User1';
            req.headers['x-user-role'] = 'Admin';
            mockService.updateContact.mockResolvedValue({ id: 1, name: 'New Name' });

            await updateContact(req, res);

            expect(mockService.updateContact).toHaveBeenCalledWith('1', { name: 'New Name' }, 'User1', 'Admin', true);
            expect(res.json).toHaveBeenCalledWith({ id: 1, name: 'New Name' });
        });

        it('should use default user', async () => {
            req.params.id = '1';
            req.headers['x-user-role'] = 'Admin';
            await updateContact(req, res);
            expect(mockService.updateContact).toHaveBeenCalledWith('1', {}, 'System', 'Admin', true);
        });

        it('should handle errors', async () => {
            mockService.updateContact.mockRejectedValue(new Error('Update failed'));
            await updateContact(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to update contact' });
        });

        it('should return 403 on ACL violation', async () => {
            const err = new Error('Forbidden: only users with customers edit permission can modify following member');
            err.statusCode = 403;
            mockService.updateContact.mockRejectedValue(err);
            await updateContact(req, res);
            expect(res.status).toHaveBeenCalledWith(403);
            expect(res.json).toHaveBeenCalledWith({ error: 'Forbidden: only users with customers edit permission can modify following member' });
        });
    });

    describe('batchCreateContacts', () => {
        it('should batch create contacts', async () => {
            req.body = [{ name: 'C1' }];
            req.headers['x-user-name'] = 'User1';
            req.headers['x-user-role'] = 'Admin';
            mockService.batchCreateContacts.mockResolvedValue({ count: 1 });

            await batchCreateContacts(req, res);

            expect(mockService.batchCreateContacts).toHaveBeenCalledWith([{ name: 'C1' }], 'User1', 'Admin', true);
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({ count: 1 });
        });

        it('should validate input', async () => {
            req.body = []; // Empty array
            await batchCreateContacts(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Invalid batch data' });

            req.body = {}; // Not an array
            await batchCreateContacts(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
        });

        it('should handle errors', async () => {
            req.body = [{ name: 'C1' }];
            mockService.batchCreateContacts.mockRejectedValue(new Error('Batch failed'));
            await batchCreateContacts(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to batch import contacts' });
        });

        it('should return 403 on ACL violation', async () => {
            req.body = [{ name: 'C1', followingMember: 'Alice' }];
            const err = new Error('Forbidden: only users with customers edit permission can modify following member');
            err.statusCode = 403;
            mockService.batchCreateContacts.mockRejectedValue(err);
            await batchCreateContacts(req, res);
            expect(res.status).toHaveBeenCalledWith(403);
            expect(res.json).toHaveBeenCalledWith({ error: 'Forbidden: only users with customers edit permission can modify following member' });
        });
    });

    describe('deleteContact', () => {
        it('should delete contact', async () => {
            req.params.id = '1';
            req.headers['x-user-name'] = 'User1';
            await deleteContact(req, res);
            expect(mockService.deleteContact).toHaveBeenCalledWith('1', 'User1');
            expect(res.json).toHaveBeenCalledWith({ message: 'Contact deleted successfully' });
        });

        it('should use default user', async () => {
            req.params.id = '1';
            await deleteContact(req, res);
            expect(mockService.deleteContact).toHaveBeenCalledWith('1', 'System');
        });

        it('should handle errors', async () => {
            mockService.deleteContact.mockRejectedValue(new Error('Delete failed'));
            await deleteContact(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to delete contact' });
        });

        it('should return 403 when PAGE_CUSTOMERS_CONTACT_DELETE is absent', async () => {
            mockHasPagePermissionFromReq.mockImplementation(() => false);
            req.params.id = '1';
            await deleteContact(req, res);
            expect(mockService.deleteContact).not.toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(403);
            expect(res.json).toHaveBeenCalledWith({
                error: 'Forbidden: page permission required to delete customer contacts'
            });
        });
    });
});
