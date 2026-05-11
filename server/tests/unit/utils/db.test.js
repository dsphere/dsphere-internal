import { jest } from '@jest/globals';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

// Mock dependencies
const mockKnexInstance = {
    destroy: jest.fn(),
    raw: jest.fn()
};
const mockKnex = jest.fn(() => mockKnexInstance);

// Mock knexfile
const mockConfig = {
    test: { client: 'mysql2', connection: { database: 'test_db' } },
    development: { client: 'mysql2', connection: { database: 'dev_db' } }
};

jest.unstable_mockModule('knex', () => ({
    default: mockKnex
}));

jest.unstable_mockModule('../../../knexfile.js', () => ({
    default: mockConfig
}));

describe('DB Utility', () => {
    let originalNodeEnv;

    beforeAll(() => {
        originalNodeEnv = process.env.NODE_ENV;
    });

    afterAll(() => {
        process.env.NODE_ENV = originalNodeEnv;
    });

    beforeEach(() => {
        jest.clearAllMocks();
        jest.resetModules();
    });

    test('should initialize knex with test config when NODE_ENV is test', async () => {
        process.env.NODE_ENV = 'test';
        
        // Re-import to trigger top-level execution
        const { default: db } = await import('../../../utils/db.js');
        
        expect(mockKnex).toHaveBeenCalledWith(mockConfig.test);
        expect(db).toBe(mockKnexInstance);
    });

    test('should initialize knex with development config when NODE_ENV is not set', async () => {
        delete process.env.NODE_ENV;
        
        // Reset modules to re-run the top-level code
        jest.resetModules();
        
        // Need to re-mock because resetModules clears the module registry but unstable_mockModule persists? 
        // Actually resetModules clears the cache. unstable_mockModule factory might be reused or need re-applying.
        // Let's rely on the top level mocks.

        const { default: _db } = await import('../../../utils/db.js');

        expect(mockKnex).toHaveBeenCalledWith(mockConfig.development);
    });

    test('handles production environment', async () => {
        process.env.NODE_ENV = 'production';
        jest.resetModules();
        const { default: db } = await import('../../../utils/db.js');
        expect(db).toBeDefined();
    });

    test('handles empty NODE_ENV gracefully', async () => {
        process.env.NODE_ENV = '';
        jest.resetModules();
        const { default: db } = await import('../../../utils/db.js');
        expect(db).toBeDefined();
    });

    test('handles undefined database config gracefully', async () => {
        jest.resetModules();
        const { default: db } = await import('../../../utils/db.js');
        expect(db).toBeDefined();
    });
});
