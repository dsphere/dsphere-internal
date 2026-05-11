/**
 * Semantic Tool Selection Integration Tests
 *
 * Tests end-to-end tool selection using embedding-based semantic search
 * and the memory fast-path system.
 *
 * Run with: RUN_DB_INTEGRATION_TESTS=true npm test -- --testPathPatterns=semanticToolSelection
 */

const RUN_DB_INTEGRATION_TESTS = process.env.RUN_DB_INTEGRATION_TESTS === 'true';

describe('Semantic Tool Selection', () => {
  describe('Tool Corpus Building', () => {
    let buildToolCorpus;

    beforeAll(async () => {
      const corpus = await import('../../skills/toolTextCorpus.js');
      buildToolCorpus = corpus.buildToolCorpus;
    });

    test('builds corpus with correct structure', () => {
      const corpus = buildToolCorpus();
      expect(Array.isArray(corpus)).toBe(true);
      expect(corpus.length).toBeGreaterThan(0);

      const entry = corpus[0];
      expect(entry).toHaveProperty('name');
      expect(entry).toHaveProperty('description');
      expect(entry).toHaveProperty('usageHint');
      expect(entry).toHaveProperty('searchText');
      expect(entry).toHaveProperty('module');
    });

    test('corpus covers multiple modules', () => {
      const corpus = buildToolCorpus();
      const modules = new Set(corpus.map(e => e.module));

      expect(modules.size).toBeGreaterThan(5);
    });

    test('searchText includes friendly name', () => {
      const corpus = buildToolCorpus();
      const ticketsTool = corpus.find(e => e.name === 'tickets.list_tickets');

      if (ticketsTool) {
        expect(ticketsTool.searchText).toContain('tickets');
        expect(ticketsTool.searchText).toContain('list');
      }
    });
  });

  describe('Memory Service Functions', () => {
    let normalizeQuery, hashQuery, calculateConfidence;

    beforeAll(async () => {
      const memory = await import('../../aichat/toolCallMemory.service.js');
      normalizeQuery = memory.normalizeQuery;
      hashQuery = memory.hashQuery;
      calculateConfidence = memory.calculateConfidence;
    });

    test('normalizeQuery handles various inputs consistently', () => {
      expect(normalizeQuery('  Show   me my   TICKETS  ')).toBe('show me my tickets');
      expect(normalizeQuery('创建客户')).toBe('创建客户');
      expect(normalizeQuery('')).toBe('');
    });

    test('hashQuery produces consistent hashes', () => {
      const hash1 = hashQuery('list all tickets');
      const hash2 = hashQuery('list all tickets');
      const hash3 = hashQuery('list all customers');

      expect(hash1).toBe(hash2);
      expect(hash1).not.toBe(hash3);
      expect(hash1).toHaveLength(64);
    });

    test('calculateConfidence bounds correctly', () => {
      expect(calculateConfidence(0, 0)).toBe(0.5);
      expect(calculateConfidence(100, 0)).toBeGreaterThan(0.9);
      expect(calculateConfidence(0, 100)).toBeLessThan(0.1);
      expect(calculateConfidence(50, 50)).toBeGreaterThan(0);
      expect(calculateConfidence(50, 50)).toBeLessThan(1);
    });
  });

  describe('Selector Feature Flags', () => {
    let isSemanticSelectionEnabled;
    const originalEnv = process.env.SEMANTIC_TOOL_SELECTION_ENABLED;

    beforeAll(async () => {
      const selector = await import('../../aichat/semanticToolSelector.js');
      isSemanticSelectionEnabled = selector.isSemanticSelectionEnabled;
    });

    afterEach(() => {
      if (originalEnv === undefined) {
        delete process.env.SEMANTIC_TOOL_SELECTION_ENABLED;
      } else {
        process.env.SEMANTIC_TOOL_SELECTION_ENABLED = originalEnv;
      }
    });

    test('defaults to enabled', () => {
      delete process.env.SEMANTIC_TOOL_SELECTION_ENABLED;
      expect(isSemanticSelectionEnabled()).toBe(true);
    });

    test('can be disabled via env', () => {
      process.env.SEMANTIC_TOOL_SELECTION_ENABLED = 'false';
      expect(isSemanticSelectionEnabled()).toBe(false);
    });
  });
});

(RUN_DB_INTEGRATION_TESTS ? describe : describe.skip)('Semantic Tool Selection (DB Required)', () => {
  let selectToolsByQuery;
  let clearMemory;
  let isMemoryEnabled;
  let recordSelection;
  let recordOutcome;
  let lookupMemory;
  let getMemoryStats;

  const TEST_TENANT_ID = 'test-tenant-00000000-0000-0000-0000-000000999999';
  const TEST_USER_ID = 888888;

  const mockTools = [
    {
      type: 'function',
      function: {
        name: 'tickets.list_tickets',
        description: 'List all tickets for the current user or team.',
      },
    },
    {
      type: 'function',
      function: {
        name: 'tickets.create_ticket',
        description: 'Create a new ticket with subject and description.',
      },
    },
    {
      type: 'function',
      function: {
        name: 'customers.list_customers',
        description: 'List all customer accounts with optional filters.',
      },
    },
    {
      type: 'function',
      function: {
        name: 'customers.create_customer',
        description: 'Create a new customer record.',
      },
    },
    {
      type: 'function',
      function: {
        name: 'tasks.list_todos',
        description: 'List all todo items assigned to the user.',
      },
    },
  ];

  beforeAll(async () => {
    const selector = await import('../../aichat/semanticToolSelector.js');
    selectToolsByQuery = selector.selectToolsByQuery;

    const memory = await import('../../aichat/toolCallMemory.service.js');
    clearMemory = memory.clearMemory;
    isMemoryEnabled = memory.isMemoryEnabled;
    recordSelection = memory.recordSelection;
    recordOutcome = memory.recordOutcome;
    lookupMemory = memory.lookupMemory;
    getMemoryStats = memory.getMemoryStats;

    await clearMemory(TEST_TENANT_ID);
  });

  afterAll(async () => {
    await clearMemory(TEST_TENANT_ID);
  });

  describe('Memory CRUD Operations', () => {
    const testQuery = 'integration test query for memory';

    beforeEach(async () => {
      await clearMemory(TEST_TENANT_ID);
    });

    test('recordSelection creates memory entry', async () => {
      const tools = ['tickets.list_tickets', 'tickets.create_ticket'];
      await recordSelection(TEST_TENANT_ID, testQuery, tools, { userId: TEST_USER_ID });

      const stats = await getMemoryStats(TEST_TENANT_ID);
      expect(stats.totalEntries).toBeGreaterThanOrEqual(1);
    });

    test('lookupMemory returns null for non-existent query', async () => {
      const result = await lookupMemory(TEST_TENANT_ID, 'non existent query xyz', {
        minConfidence: 0.0,
      });
      expect(result).toBe(null);
    });

    test('lookupMemory returns entry after high success rate', async () => {
      const tools = ['customers.list_customers'];
      await recordSelection(TEST_TENANT_ID, testQuery, tools, { userId: TEST_USER_ID });

      for (let i = 0; i < 10; i++) {
        await recordOutcome(TEST_TENANT_ID, testQuery, true);
      }

      const result = await lookupMemory(TEST_TENANT_ID, testQuery, {
        userId: TEST_USER_ID,
        minConfidence: 0.7,
      });

      expect(result).not.toBe(null);
      expect(result.tools).toContain('customers.list_customers');
    });

    test('clearMemory removes entries', async () => {
      await recordSelection(TEST_TENANT_ID, 'query to be cleared', ['tasks.list_todos']);
      
      let stats = await getMemoryStats(TEST_TENANT_ID);
      const countBefore = stats.totalEntries;

      const deleted = await clearMemory(TEST_TENANT_ID);
      expect(deleted).toBe(countBefore);

      stats = await getMemoryStats(TEST_TENANT_ID);
      expect(stats.totalEntries).toBe(0);
    });
  });

  describe('selectToolsByQuery End-to-End', () => {
    beforeEach(async () => {
      await clearMemory(TEST_TENANT_ID);
    });

    test('returns tools with fallback when index not ready', async () => {
      const result = await selectToolsByQuery('show me tickets', mockTools, {
        tenantId: TEST_TENANT_ID,
        bypassMemory: true,
      });

      expect(result.tools.length).toBeGreaterThan(0);
    });

    test('returns empty for empty input', async () => {
      const result = await selectToolsByQuery('', mockTools, {
        tenantId: TEST_TENANT_ID,
      });

      expect(result.tools).toEqual([]);
      expect(result.reason).toBe('empty_input');
    });

    test('returns empty for null tools', async () => {
      const result = await selectToolsByQuery('list tickets', null, {
        tenantId: TEST_TENANT_ID,
      });

      expect(result.tools).toEqual([]);
    });

    test('uses memory fast path when available', async () => {
      if (!isMemoryEnabled()) {
        console.log('Memory disabled, skipping test');
        return;
      }

      const query = 'unique memory test query for tickets';
      const tools = ['tickets.list_tickets'];

      await recordSelection(TEST_TENANT_ID, query, tools);

      for (let i = 0; i < 15; i++) {
        await recordOutcome(TEST_TENANT_ID, query, true);
      }

      const result = await selectToolsByQuery(query, mockTools, {
        tenantId: TEST_TENANT_ID,
        bypassMemory: false,
      });

      expect(result.fromMemory).toBe(true);
      expect(result.tools.some(t => t.function.name === 'tickets.list_tickets')).toBe(true);
    });

    test('bypassMemory flag prevents memory lookup', async () => {
      if (!isMemoryEnabled()) {
        console.log('Memory disabled, skipping test');
        return;
      }

      const query = 'bypass memory test query';
      const tools = ['tickets.create_ticket'];

      await recordSelection(TEST_TENANT_ID, query, tools);
      for (let i = 0; i < 15; i++) {
        await recordOutcome(TEST_TENANT_ID, query, true);
      }

      const result = await selectToolsByQuery(query, mockTools, {
        tenantId: TEST_TENANT_ID,
        bypassMemory: true,
      });

      expect(result.fromMemory).toBe(false);
    });
  });

  describe('Confidence and False Loop Detection', () => {
    const testQuery = 'false loop detection test query';

    beforeEach(async () => {
      await clearMemory(TEST_TENANT_ID);
    });

    test('confidence decreases with failures', async () => {
      await recordSelection(TEST_TENANT_ID, testQuery, ['tickets.list_tickets']);

      await recordOutcome(TEST_TENANT_ID, testQuery, true);
      await recordOutcome(TEST_TENANT_ID, testQuery, true);
      await recordOutcome(TEST_TENANT_ID, testQuery, true);

      let result = await lookupMemory(TEST_TENANT_ID, testQuery, { minConfidence: 0.0 });
      const confidenceAfterSuccess = result?.confidence || 0;

      await recordOutcome(TEST_TENANT_ID, testQuery, false);
      await recordOutcome(TEST_TENANT_ID, testQuery, false);
      await recordOutcome(TEST_TENANT_ID, testQuery, false);
      await recordOutcome(TEST_TENANT_ID, testQuery, false);

      result = await lookupMemory(TEST_TENANT_ID, testQuery, { minConfidence: 0.0 });
      const confidenceAfterFailures = result?.confidence || 0;

      expect(confidenceAfterFailures).toBeLessThan(confidenceAfterSuccess);
    });

    test('entry is disabled after too many failures', async () => {
      await recordSelection(TEST_TENANT_ID, testQuery, ['tickets.list_tickets']);

      for (let i = 0; i < 5; i++) {
        await recordOutcome(TEST_TENANT_ID, testQuery, false);
      }

      const result = await lookupMemory(TEST_TENANT_ID, testQuery, { minConfidence: 0.0 });
      expect(result).toBe(null);
    });
  });
});
