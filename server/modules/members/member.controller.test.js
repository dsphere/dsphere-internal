import { jest } from '@jest/globals';

const mockGetAllMembers = jest.fn();
const mockCreateMember = jest.fn();
const mockUpdateMember = jest.fn();
const mockDeleteMember = jest.fn();

jest.unstable_mockModule('./member.service.js', () => ({
    getAllMembers: mockGetAllMembers,
    createMember: mockCreateMember,
    updateMember: mockUpdateMember,
    deleteMember: mockDeleteMember
}));

const { getAllMembers, createMember, updateMember, deleteMember } = await import('./member.controller.js');

describe('Member Controller', () => {
    let req, res;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            headers: {},
            body: {},
            params: {},
            auth: { pageAccess: [], userId: null }
        };
        res = {
            json: jest.fn(),
            status: jest.fn().mockReturnThis()
        };
        jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    describe('getAllMembers', () => {
        test('should return members successfully', async () => {
            const members = [{ id: 1, name: 'Test' }];
            mockGetAllMembers.mockResolvedValue(members);

            await getAllMembers(req, res);

            expect(mockGetAllMembers).toHaveBeenCalled();
            expect(res.json).toHaveBeenCalledWith(members);
        });

        test('should handle errors', async () => {
            const error = new Error('Service error');
            mockGetAllMembers.mockRejectedValue(error);

            await getAllMembers(req, res);

            expect(console.error).toHaveBeenCalledWith(error);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch members' });
        });
    });

    describe('createMember', () => {
        test('should create member successfully', async () => {
            const newMember = { id: 1, name: 'New Member' };
            mockCreateMember.mockResolvedValue(newMember);
            req.body = { name: 'New Member' };
            req.headers['x-user-name'] = 'Admin';

            await createMember(req, res);

            expect(mockCreateMember).toHaveBeenCalledWith(req.body, 'Admin', null);
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith(newMember);
        });

        test('should use System user if header missing', async () => {
            mockCreateMember.mockResolvedValue({});
            await createMember(req, res);
            expect(mockCreateMember).toHaveBeenCalledWith(req.body, 'System', null);
        });

        test('should map member limit to 403', async () => {
            const error = new Error('Member limit reached (5/5 seats). Purchase more seats to add members.');
            error.code = 'MEMBER_LIMIT';
            error.current = 5;
            error.max = 5;
            mockCreateMember.mockRejectedValue(error);
            req.auth = { tenantId: 't1' };

            await createMember(req, res);

            expect(res.status).toHaveBeenCalledWith(403);
            expect(res.json).toHaveBeenCalledWith({
                error: error.message,
                code: 'MEMBER_LIMIT',
                current: 5,
                max: 5,
            });
        });

        test('should handle Email already exists error', async () => {
            const error = new Error('Email already exists');
            mockCreateMember.mockRejectedValue(error);

            await createMember(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Email already exists' });
        });

        test('should handle Role validation errors', async () => {
            const error = new Error('Invalid Role');
            mockCreateMember.mockRejectedValue(error);

            await createMember(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Invalid Role' });
        });

        test('should handle generic errors', async () => {
            const error = new Error('Service error');
            mockCreateMember.mockRejectedValue(error);

            await createMember(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to create member' });
        });
    });

    describe('updateMember', () => {
        test('should update member successfully', async () => {
            const updatedMember = { id: 1, name: 'Updated' };
            mockUpdateMember.mockResolvedValue(updatedMember);
            req.params.id = '1';
            req.body = { name: 'Updated' };
            req.headers['x-user-name'] = 'Admin';

            await updateMember(req, res);

            expect(mockUpdateMember).toHaveBeenCalledWith('1', req.body, 'Admin', null);
            expect(res.json).toHaveBeenCalledWith(updatedMember);
        });

        test('should use System user if header missing', async () => {
            req.params.id = '1';
            mockUpdateMember.mockResolvedValue({});
            await updateMember(req, res);
            expect(mockUpdateMember).toHaveBeenCalledWith('1', req.body, 'System', null);
        });

        test('should handle Role validation errors', async () => {
            req.params.id = '1';
            const error = new Error('Invalid Role');
            mockUpdateMember.mockRejectedValue(error);

            await updateMember(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Invalid Role' });
        });

        test('should handle generic errors', async () => {
            req.params.id = '1';
            const error = new Error('Service error');
            mockUpdateMember.mockRejectedValue(error);

            await updateMember(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to update member' });
        });
    });

    describe('deleteMember', () => {
        test('should delete member successfully', async () => {
            mockDeleteMember.mockResolvedValue({ success: true });
            req.params.id = '1';
            req.headers['x-user-name'] = 'Admin';
            req.headers['x-user-id'] = '99';
            req.auth = { userId: 99, pageAccess: ['API_MEMBERS_DELETE'] };
            req.body = { verificationCode: '123456' };

            await deleteMember(req, res);

            expect(mockDeleteMember).toHaveBeenCalledWith('1', {
                actorUserId: 99,
                userName: 'Admin',
                verificationCode: '123456',
                tenantId: null,
            });
            expect(res.json).toHaveBeenCalledWith({ success: true });
        });

        test('should reject unauthenticated delete requests', async () => {
            req.params.id = '1';
            req.auth = { userId: null, pageAccess: ['API_MEMBERS_DELETE'] };
            req.body = { verificationCode: '123456' };

            await deleteMember(req, res);

            expect(mockDeleteMember).not.toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(401);
            expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized' });
        });

        test('should reject non-admin delete requests', async () => {
            req.params.id = '1';
            req.headers['x-user-id'] = '99';
            req.auth = { userId: 99, pageAccess: [] };
            req.body = { verificationCode: '123456' };

            await deleteMember(req, res);

            expect(mockDeleteMember).not.toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(403);
            expect(res.json).toHaveBeenCalledWith({ error: 'Access denied. Members delete permission required.' });
        });

        test('should require verification code', async () => {
            req.params.id = '1';
            req.headers['x-user-id'] = '99';
            req.auth = { userId: 99, pageAccess: ['API_MEMBERS_DELETE'] };
            req.body = {};

            await deleteMember(req, res);

            expect(mockDeleteMember).not.toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Verification code is required.' });
        });

        test('should map verification failure to 400', async () => {
            req.params.id = '1';
            req.headers['x-user-id'] = '99';
            req.auth = { userId: 99, pageAccess: ['API_MEMBERS_DELETE'] };
            req.body = { verificationCode: '000000' };
            mockDeleteMember.mockRejectedValue(new Error('Invalid or expired verification code.'));

            await deleteMember(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Invalid or expired verification code.' });
        });
    });
});
