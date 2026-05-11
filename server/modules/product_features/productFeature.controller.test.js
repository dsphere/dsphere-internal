import { jest } from '@jest/globals';

const mockGetAllProductFeatures = jest.fn();
const mockCreateProductFeature = jest.fn();
const mockUpdateProductFeature = jest.fn();
const mockDeleteProductFeature = jest.fn();

jest.unstable_mockModule('./productFeature.service.js', () => ({
    getAllProductFeatures: mockGetAllProductFeatures,
    createProductFeature: mockCreateProductFeature,
    updateProductFeature: mockUpdateProductFeature,
    deleteProductFeature: mockDeleteProductFeature
}));

const { getAllProductFeatures, createProductFeature, updateProductFeature, deleteProductFeature } = await import('./productFeature.controller.js');

describe('ProductFeature Controller', () => {
    let req, res;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            headers: {},
            body: {},
            params: {}
        };
        res = {
            json: jest.fn(),
            status: jest.fn().mockReturnThis()
        };
        jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    describe('getAllProductFeatures', () => {
        test('should return features successfully', async () => {
            const features = [{ id: 1, name: 'Feature A' }];
            mockGetAllProductFeatures.mockResolvedValue(features);

            await getAllProductFeatures(req, res);

            expect(mockGetAllProductFeatures).toHaveBeenCalled();
            expect(res.json).toHaveBeenCalledWith(features);
        });

        test('should handle errors', async () => {
            const error = new Error('Service error');
            mockGetAllProductFeatures.mockRejectedValue(error);

            await getAllProductFeatures(req, res);

            expect(console.error).toHaveBeenCalledWith(error);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch features' });
        });
    });

    describe('createProductFeature', () => {
        test('should create feature successfully', async () => {
            const newFeature = { id: 1, name: 'New Feature' };
            mockCreateProductFeature.mockResolvedValue(newFeature);
            req.body = { name: 'New Feature' };

            await createProductFeature(req, res);

            expect(mockCreateProductFeature).toHaveBeenCalledWith(req.body, '0', 'System');
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith(newFeature);
        });

        test('should return 400 if name is missing', async () => {
            req.body = {};
            await createProductFeature(req, res);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith({ error: 'Name is required' });
        });

        test('should handle errors', async () => {
            req.body = { name: 'Test' };
            const error = new Error('Service error');
            mockCreateProductFeature.mockRejectedValue(error);

            await createProductFeature(req, res);

            expect(console.error).toHaveBeenCalledWith(error);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to create feature' });
        });
    });

    describe('updateProductFeature', () => {
        test('should update feature successfully', async () => {
            const updatedFeature = { id: 1, name: 'Updated Feature' };
            mockUpdateProductFeature.mockResolvedValue(updatedFeature);
            req.params.id = '1';
            req.body = { name: 'Updated Feature' };

            await updateProductFeature(req, res);

            expect(mockUpdateProductFeature).toHaveBeenCalledWith('1', req.body, '0', 'System');
            expect(res.json).toHaveBeenCalledWith(updatedFeature);
        });

        test('should handle not found error', async () => {
            req.params.id = '1';
            mockUpdateProductFeature.mockRejectedValue(new Error('Feature not found'));

            await updateProductFeature(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Feature not found' });
        });

        test('should handle conflict error', async () => {
            req.params.id = '1';
            mockUpdateProductFeature.mockRejectedValue(new Error('Cannot modify used feature'));

            await updateProductFeature(req, res);

            expect(res.status).toHaveBeenCalledWith(409);
            expect(res.json).toHaveBeenCalledWith({ error: 'Cannot modify used feature' });
        });

        test('should handle generic errors', async () => {
            req.params.id = '1';
            mockUpdateProductFeature.mockRejectedValue(new Error('Service error'));

            await updateProductFeature(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to update feature' });
        });
    });

    describe('deleteProductFeature', () => {
        test('should delete feature successfully', async () => {
            mockDeleteProductFeature.mockResolvedValue({ success: true });
            req.params.id = '1';

            await deleteProductFeature(req, res);

            expect(mockDeleteProductFeature).toHaveBeenCalledWith('1', '0', 'System');
            expect(res.json).toHaveBeenCalledWith({ success: true });
        });

        test('should handle not found error', async () => {
            req.params.id = '1';
            mockDeleteProductFeature.mockRejectedValue(new Error('Feature not found'));

            await deleteProductFeature(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Feature not found' });
        });

        test('should handle conflict error', async () => {
            req.params.id = '1';
            mockDeleteProductFeature.mockRejectedValue(new Error('Cannot modify used feature'));

            await deleteProductFeature(req, res);

            expect(res.status).toHaveBeenCalledWith(409);
            expect(res.json).toHaveBeenCalledWith({ error: 'Cannot modify used feature' });
        });

        test('should handle generic errors', async () => {
            req.params.id = '1';
            mockDeleteProductFeature.mockRejectedValue(new Error('Service error'));

            await deleteProductFeature(req, res);

            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to delete feature' });
        });
    });
});
