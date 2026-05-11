import express from 'express';
import request from 'supertest';
import { jest } from '@jest/globals';
import { requireApiPermission } from '../../middleware/pageAccess.js';

const mockGetCustomerDirectoryMembers = jest.fn();

jest.unstable_mockModule('../../modules/members/member.service.js', () => ({
  getCustomerDirectoryMembers: mockGetCustomerDirectoryMembers,
}));

const productRoadmapController = await import('../../modules/product_roadmaps/productRoadmap.controller.js');

const buildAppWithPageAccess = (pageAccess) => {
  const app = express();
  app.use((req, _res, next) => {
    req.auth = { userId: 1, pageAccess };
    next();
  });
  app.get(
    '/api/product-roadmaps/member-directory',
    requireApiPermission('PRODUCT_ROADMAP'),
    productRoadmapController.getRoadmapMemberDirectory
  );
  return app;
};

describe('Product Member Directory Integration', () => {
  beforeEach(() => {
    mockGetCustomerDirectoryMembers.mockReset();
  });

  test('allows users with API_PRODUCT_ROADMAP_READ and returns member directory', async () => {
    const app = buildAppWithPageAccess(['API_PRODUCT_ROADMAP_READ']);
    const mockMembers = [
      { id: '1', name: 'Alice', avatarUrl: null, title: 'PM', teamName: 'Product' },
      { id: '2', name: 'Bob', avatarUrl: null, title: 'Engineer', teamName: 'R&D' },
    ];
    mockGetCustomerDirectoryMembers.mockResolvedValue(mockMembers);

    const response = await request(app)
      .get('/api/product-roadmaps/member-directory?ids=1,2')
      .set('x-user-id', '1');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(mockMembers);
    expect(mockGetCustomerDirectoryMembers).toHaveBeenCalledWith(['1', '2'], null);
  });

  test('returns 403 when user lacks API_PRODUCT_ROADMAP_READ permission', async () => {
    const app = buildAppWithPageAccess(['API_MEMBERS_READ']);

    const response = await request(app)
      .get('/api/product-roadmaps/member-directory')
      .set('x-user-id', '1');

    expect(response.status).toBe(403);
  });
});
