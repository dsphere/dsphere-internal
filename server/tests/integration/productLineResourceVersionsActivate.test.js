import request from 'supertest';
import { randomUUID } from 'crypto';
import { app } from '../../index.js';
import prisma from '../../utils/prisma.js';

// jest.mock('../../modules/productLines/productLineResourceVersions.service.js') // Edge case: mock service

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Product line resource version activate', () => {
  let productLineId;
  let versionAId;
  let versionBId;

  afterAll(async () => {
    if (versionAId || versionBId) {
      await prisma.license_resource_versions.deleteMany({
        where: { id: { in: [versionAId, versionBId].filter(Boolean) } },
      });
    }
    if (productLineId) {
      await prisma.product_lines.deleteMany({ where: { id: productLineId } });
    }
    await prisma.$disconnect();
  });

  test('PUT activate sets one active per product line scope and clears previous', async () => {
    productLineId = randomUUID();
    versionAId = randomUUID();
    versionBId = randomUUID();

    await prisma.product_lines.create({
      data: {
        id: productLineId,
        name: `LRV Active Integ ${Date.now()}`,
      },
    });

    await prisma.license_resource_versions.create({
      data: {
        id: versionAId,
        product_line_id: productLineId,
        iteration_id: null,
        version: '9.0.0',
        is_active: false,
      },
    });
    await prisma.license_resource_versions.create({
      data: {
        id: versionBId,
        product_line_id: productLineId,
        iteration_id: null,
        version: '9.0.1',
        is_active: false,
      },
    });

    const act1 = await request(app)
      .put(`/api/product-lines/${productLineId}/resource-versions/${versionAId}/activate`)
      .expect(200);

    expect(act1.body).toMatchObject({ id: versionAId, is_active: true });

    const after1 = await prisma.license_resource_versions.findMany({
      where: { product_line_id: productLineId, iteration_id: null },
      select: { id: true, is_active: true },
    });
    const map1 = Object.fromEntries(after1.map((r) => [r.id, r.is_active]));
    expect(map1[versionAId]).toBe(true);
    expect(map1[versionBId]).toBe(false);

    await request(app)
      .put(`/api/product-lines/${productLineId}/resource-versions/${versionBId}/activate`)
      .expect(200);

    const after2 = await prisma.license_resource_versions.findMany({
      where: { product_line_id: productLineId, iteration_id: null },
      select: { id: true, is_active: true },
    });
    const map2 = Object.fromEntries(after2.map((r) => [r.id, r.is_active]));
    expect(map2[versionAId]).toBe(false);
    expect(map2[versionBId]).toBe(true);

    const list = await request(app)
      .get(`/api/product-lines/${productLineId}/resource-versions`)
      .expect(200);

    expect(Array.isArray(list.body)).toBe(true);
    const rowB = list.body.find((r) => r.id === versionBId);
    expect(rowB?.is_active).toBe(true);
    const rowA = list.body.find((r) => r.id === versionAId);
    expect(rowA?.is_active).toBe(false);
  });

  test('PUT activate clears active across baseline vs iteration rows (one active per product line)', async () => {
    const crossPlId = randomUUID();
    const crossIterId = randomUUID();
    const crossBaselineId = randomUUID();
    const crossSnapId = randomUUID();

    try {
      await prisma.product_lines.create({
        data: {
          id: crossPlId,
          name: `LRV Cross Scope ${Date.now()}`,
        },
      });
      await prisma.product_iterations.create({
        data: {
          id: crossIterId,
          name: 'Integ iteration for LRV',
        },
      });

      await prisma.license_resource_versions.create({
        data: {
          id: crossBaselineId,
          product_line_id: crossPlId,
          iteration_id: null,
          version: '10.0.0',
          is_active: true,
        },
      });
      await prisma.license_resource_versions.create({
        data: {
          id: crossSnapId,
          product_line_id: crossPlId,
          iteration_id: crossIterId,
          version: '10.0.0',
          is_active: false,
        },
      });

      await request(app)
        .put(`/api/product-lines/${crossPlId}/resource-versions/${crossSnapId}/activate`)
        .expect(200);

      const rows = await prisma.license_resource_versions.findMany({
        where: { product_line_id: crossPlId },
        select: { id: true, is_active: true },
      });
      const map = Object.fromEntries(rows.map((r) => [r.id, r.is_active]));
      expect(map[crossSnapId]).toBe(true);
      expect(map[crossBaselineId]).toBe(false);
    } finally {
      await prisma.license_resource_versions.deleteMany({ where: { product_line_id: crossPlId } });
      await prisma.product_iterations.deleteMany({ where: { id: crossIterId } });
      await prisma.product_lines.deleteMany({ where: { id: crossPlId } });
    }
  });

  test('PUT activate returns 404 for wrong product line', async () => {
    const fakePl = randomUUID();
    const res = await request(app)
      .put(`/api/product-lines/${fakePl}/resource-versions/${versionBId}/activate`);
    expect(res.status).toBe(404);
  });
});
