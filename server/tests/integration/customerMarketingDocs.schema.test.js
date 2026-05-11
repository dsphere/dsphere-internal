/**
 * customer_marketing_docs: tenant_id + tenant-level rows (integration).
 *
 * Run: npm test -- --runInBand --testPathPattern=customerMarketingDocs.schema
 */
// jest.mock('../../modules/customers/customerMarketingDoc.service.js') // Edge case: mock service
import knex from 'knex';
import knexConfig from '../../knexfile.js';
import prisma from '../../utils/prisma.js';
import customerMarketingDocService from '../../modules/customers/customerMarketingDoc.service.js';

const db = knex(knexConfig.test);
let dbAvailable = false;

beforeAll(async () => {
    try {
        await db.raw('SELECT 1');
        dbAvailable = true;
    } catch {
        console.warn('[customerMarketingDocs.schema] Test DB unavailable — skipping');
    }
});

afterAll(async () => {
    await db.destroy();
    await prisma.$disconnect();
});

describe('customer_marketing_docs schema & tenant scope', () => {
    test('tenant_id column exists after migrations', async () => {
        if (!dbAvailable) return;
        const hasCol = await db.schema.hasColumn('customer_marketing_docs', 'tenant_id');
        expect(hasCol).toBe(true);
    });

    test('getAllDocuments returns tenant-level doc (no customer)', async () => {
        if (!dbAvailable) return;
        const tenantId = 'test-tenant-mkt-doc-' + Date.now();
        const name = 'Integration Tenant Marketing Doc';
        const created = await prisma.customer_marketing_docs.create({
            data: {
                tenant_id: tenantId,
                customer_id: null,
                name,
                type: 'Brochure',
                source_type: 'Upload',
                file_path: 'customer-marketing-docs/test-integration.txt',
                file_type: 'txt',
                file_size: 1n,
            },
        });
        try {
            const list = await customerMarketingDocService.getAllDocuments(tenantId);
            const found = list.find((d) => d.id === created.id.toString());
            expect(found).toBeDefined();
            expect(found.customerId).toBeNull();
            expect(found.name).toBe(name);
        } finally {
            await prisma.customer_marketing_docs.delete({ where: { id: created.id } });
        }
    });
});
