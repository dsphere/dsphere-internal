/**
 * Unit tests for prod issue automation service.
 * Mocks prisma, ticket.service, feishu.group.service.
 */

import { jest } from '@jest/globals';

const mockPrisma = {
  system_settings: {
    findUnique: jest.fn(),
    upsert: jest.fn()
  },
  tenant_ticket_settings: {
    findUnique: jest.fn(),
    upsert: jest.fn()
  },
  ticket_automation_module_watchers: {
    findMany: jest.fn(),
    deleteMany: jest.fn(),
    createMany: jest.fn()
  },
  ticket_automation_skills: {
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn()
  },
  error_reports: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    count: jest.fn()
  },
  tickets: {
    findUnique: jest.fn(),
    findMany: jest.fn()
  },
  users: {
    findMany: jest.fn(),
    findUnique: jest.fn()
  }
};

jest.unstable_mockModule('../../utils/prisma.js', () => ({ default: mockPrisma }));
jest.unstable_mockModule('../tickets/ticket.service.js', () => ({
  createTicket: jest.fn(),
  addTicketWatcher: jest.fn(),
  getTicketById: jest.fn()
}));
jest.unstable_mockModule('../feishu/feishu.group.service.js', () => ({
  default: { createTicketGroup: jest.fn() }
}));

const service = await import('./prodIssueAutomation.service.js');

describe('Prod Issue Automation Service', () => {
  const getSelectKey = (arg) => {
    const s = arg?.select;
    if (!s) return null;
    return Object.keys(s)[0] ?? null;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.users.findMany.mockResolvedValue([{ id: 1 }]);
    mockPrisma.users.findUnique.mockResolvedValue({ id: 1, name: 'U1', email: 'u1@example.com', avatar_url: null });
    mockPrisma.tickets.findMany.mockResolvedValue([]);
  });

  describe('computeStackFingerprint', () => {
    it('returns hash from module + message', () => {
      const fp = service.computeStackFingerprint(null, 'err msg', null, 'server', 'tickets');
      expect(fp).toMatch(/^[a-f0-9]{64}$/);
    });
    it('same module + same message yields same fingerprint (duplicate)', () => {
      const msg = 'useLanguage must be used within a LanguageProvider';
      const fp1 = service.computeStackFingerprint('at Foo (a.js:0:0)', msg, '/tickets', 'client', 'tickets');
      const fp2 = service.computeStackFingerprint('at Bar (b.js:0:0)', msg, '/', 'server', 'tickets');
      expect(fp1).toBe(fp2);
    });
    it('different module or different message yields different fingerprint', () => {
      const fp1 = service.computeStackFingerprint(null, 'err', null, 'server', 'tickets');
      const fp2 = service.computeStackFingerprint(null, 'err', null, 'server', 'customers');
      expect(fp1).not.toBe(fp2);
      const fp3 = service.computeStackFingerprint(null, 'other', null, 'server', 'tickets');
      expect(fp1).not.toBe(fp3);
    });
  });

  describe('getSettings', () => {
    it('returns enabled, moduleWatchers, skills with defaults', async () => {
      mockPrisma.tenant_ticket_settings.findUnique.mockResolvedValue({
        ticket_automation_enabled: 'true',
        ticket_automation_poll_interval_minutes: '10'
      });
      mockPrisma.system_settings.findUnique.mockResolvedValue(null);
      mockPrisma.ticket_automation_module_watchers.findMany.mockResolvedValue([
        { module_id: 'tickets', user_id: 1 }
      ]);
      mockPrisma.ticket_automation_skills.findMany.mockResolvedValue([
        { id: 1, title: 'T', content: 'C', sort_order: 0 }
      ]);

      const result = await service.getSettings('test-tenant');

      expect(result.enabled).toBe(true);
      expect(result.pollIntervalMinutes).toBe(10);
      expect(result.moduleWatchers).toEqual({ tickets: [1] });
      expect(result.globalWatcherIds).toEqual([]);
      expect(result.skills).toHaveLength(1);
      expect(result.skills[0]).toEqual({ id: 1, title: 'T', content: 'C', sortOrder: 0 });
      expect(result.accessDenialAutomationEnabled).toBe(false);
      expect(result.accessDenialCooldownSeconds).toBe(300);
    });

    it('returns globalWatcherIds from settings JSON', async () => {
      mockPrisma.tenant_ticket_settings.findUnique.mockResolvedValue({
        ticket_automation_global_watcher_user_ids: '[5, 7]'
      });
      mockPrisma.system_settings.findUnique.mockResolvedValue(null);
      mockPrisma.ticket_automation_module_watchers.findMany.mockResolvedValue([]);
      mockPrisma.ticket_automation_skills.findMany.mockResolvedValue([]);

      const result = await service.getSettings('test-tenant');
      expect(result.globalWatcherIds).toEqual([5, 7]);
    });
  });

  describe('putSettings', () => {
    it('upserts settings and returns getSettings', async () => {
      mockPrisma.tenant_ticket_settings.upsert.mockResolvedValue({});
      mockPrisma.ticket_automation_module_watchers.deleteMany.mockResolvedValue({});
      mockPrisma.ticket_automation_module_watchers.createMany.mockResolvedValue({});
      mockPrisma.tenant_ticket_settings.findUnique.mockResolvedValue({});
      mockPrisma.system_settings.findUnique.mockResolvedValue({});
      mockPrisma.ticket_automation_module_watchers.findMany.mockResolvedValue([]);
      mockPrisma.ticket_automation_skills.findMany.mockResolvedValue([]);

      await service.putSettings({
        enabled: true,
        defaultCustomerId: '2',
        moduleWatchers: { tickets: [1, 2] }
      }, 'test-tenant');

      expect(mockPrisma.tenant_ticket_settings.upsert).toHaveBeenCalled();
      expect(mockPrisma.ticket_automation_module_watchers.deleteMany).toHaveBeenCalled();
      expect(mockPrisma.ticket_automation_module_watchers.createMany).toHaveBeenCalledWith({
        data: [{ module_id: 'tickets', user_id: 1 }, { module_id: 'tickets', user_id: 2 }]
      });
    });

    it('persists globalWatcherIds as JSON in tenant_ticket_settings', async () => {
      mockPrisma.tenant_ticket_settings.upsert.mockResolvedValue({});
      mockPrisma.tenant_ticket_settings.findUnique.mockResolvedValue({});
      mockPrisma.system_settings.findUnique.mockResolvedValue({});
      mockPrisma.ticket_automation_module_watchers.findMany.mockResolvedValue([]);
      mockPrisma.ticket_automation_skills.findMany.mockResolvedValue([]);

      await service.putSettings({ globalWatcherIds: [3, 3, 8] }, 'test-tenant');

      expect(mockPrisma.tenant_ticket_settings.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenant_id: 'test-tenant' },
          create: expect.objectContaining({ ticket_automation_global_watcher_user_ids: '[3,8]' }),
          update: expect.objectContaining({ ticket_automation_global_watcher_user_ids: '[3,8]' })
        })
      );
    });

    it('updates and creates skills when skills array provided', async () => {
      mockPrisma.tenant_ticket_settings.findUnique.mockResolvedValue({});
      mockPrisma.system_settings.findUnique.mockResolvedValue({});
      mockPrisma.ticket_automation_skills.update.mockResolvedValue({ id: 1, title: 'U', content: 'c', sort_order: 0 });
      mockPrisma.ticket_automation_skills.create.mockResolvedValue({ id: 2, title: 'N', content: 'n', sort_order: 1 });
      mockPrisma.ticket_automation_module_watchers.findMany.mockResolvedValue([]);
      mockPrisma.ticket_automation_skills.findMany.mockResolvedValue([]);

      await service.putSettings({
        skills: [
          { id: 1, title: 'U', content: 'c', sortOrder: 0 },
          { title: 'N', content: 'n', sortOrder: 1 }
        ]
      }, 'test-tenant');

      expect(mockPrisma.ticket_automation_skills.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { title: 'U', content: 'c', sort_order: 0 }
      });
      expect(mockPrisma.ticket_automation_skills.create).toHaveBeenCalledWith({
        data: { title: 'N', content: 'n', sort_order: 1 }
      });
    });
  });

  describe('getSkills', () => {
    it('returns skills sorted by sort_order', async () => {
      mockPrisma.ticket_automation_skills.findMany.mockResolvedValue([
        { id: 1, title: 'A', content: 'a', sort_order: 0 }
      ]);
      const result = await service.getSkills();
      expect(result).toEqual([{ id: 1, title: 'A', content: 'a', sortOrder: 0 }]);
    });
  });

  describe('createSkill', () => {
    it('creates and returns skill', async () => {
      mockPrisma.ticket_automation_skills.create.mockResolvedValue({
        id: 5, title: 'New', content: 'x', sort_order: 1
      });
      const result = await service.createSkill({ title: 'New', content: 'x', sortOrder: 1 });
      expect(result).toEqual({ id: 5, title: 'New', content: 'x', sortOrder: 1 });
    });
  });

  describe('updateSkill', () => {
    it('updates and returns skill', async () => {
      mockPrisma.ticket_automation_skills.update.mockResolvedValue({
        id: 5, title: 'Updated', content: 'y', sort_order: 2
      });
      const result = await service.updateSkill(5, { title: 'Updated', sortOrder: 2 });
      expect(result.title).toBe('Updated');
      expect(result.sortOrder).toBe(2);
    });
  });

  describe('deleteSkill', () => {
    it('deletes skill', async () => {
      mockPrisma.ticket_automation_skills.delete.mockResolvedValue({});
      await service.deleteSkill(5);
      expect(mockPrisma.ticket_automation_skills.delete).toHaveBeenCalledWith({ where: { id: 5 } });
    });
  });

  describe('createReport', () => {
    it('inserts new report when no existing fingerprint in window', async () => {
      mockPrisma.tenant_ticket_settings.findUnique.mockResolvedValue(null);
      mockPrisma.system_settings.findUnique.mockResolvedValue(null);
      mockPrisma.error_reports.findFirst.mockResolvedValue(null);
      mockPrisma.error_reports.create.mockResolvedValue({
        id: BigInt(1),
        source: 'client',
        status: 'pending'
      });

      const result = await service.createReport(
        { source: 'client', message: 'err', stack: 'at x', tenant_id: 'test-tenant' },
        { tenantId: 'test-tenant' }
      );

      expect(result.id).toBe(1);
      expect(result.status).toBe('pending');
      expect(mockPrisma.error_reports.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ module_id: null })
        })
      );
    });

    it('returns deduped and creates new row when existing ticket in window', async () => {
      mockPrisma.tenant_ticket_settings.findUnique.mockResolvedValue({ ticket_automation_dedup_window_minutes: '60' });
      mockPrisma.system_settings.findUnique.mockResolvedValue(null);
      mockPrisma.error_reports.findFirst.mockResolvedValue({
        id: BigInt(10),
        ticket_id: 100,
        occurrence_count: 1
      });
      mockPrisma.error_reports.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.error_reports.create.mockResolvedValue({
        id: BigInt(2),
        status: 'deduped',
        ticket_id: 100
      });

      const result = await service.createReport(
        { source: 'client', message: 'same error', stack: 'at x', tenant_id: 'test-tenant' },
        { tenantId: 'test-tenant' }
      );

      expect(result.status).toBe('deduped');
      expect(result.ticketId).toBe(100);
      expect(mockPrisma.error_reports.create).toHaveBeenCalled();
    });

    it('sets module_id from path when url matches prefix', async () => {
      mockPrisma.tenant_ticket_settings.findUnique.mockResolvedValue(null);
      mockPrisma.system_settings.findUnique.mockResolvedValue(null);
      mockPrisma.error_reports.findFirst.mockResolvedValue(null);
      mockPrisma.error_reports.create.mockImplementation((arg) => {
        expect(arg.data.module_id).toBe('tickets');
        return Promise.resolve({ id: BigInt(3), status: 'pending' });
      });
      await service.createReport(
        { source: 'client', message: 'err', url: '/api/tickets/1', tenant_id: 'test-tenant' },
        { tenantId: 'test-tenant' }
      );
      expect(mockPrisma.error_reports.create).toHaveBeenCalled();
    });

    it('sets module_id from full URL pathname when prefix matches', async () => {
      mockPrisma.tenant_ticket_settings.findUnique.mockResolvedValue(null);
      mockPrisma.system_settings.findUnique.mockResolvedValue(null);
      mockPrisma.error_reports.findFirst.mockResolvedValue(null);
      mockPrisma.error_reports.create.mockImplementation((arg) => {
        expect(arg.data.module_id).toBe('tickets');
        return Promise.resolve({ id: BigInt(4), status: 'pending' });
      });
      await service.createReport(
        { source: 'client', message: 'err', url: 'https://internal.example.com/tickets/12?x=1', tenant_id: 'test-tenant' },
        { tenantId: 'test-tenant' }
      );
      expect(mockPrisma.error_reports.create).toHaveBeenCalled();
    });
  });

  describe('listReports', () => {
    it('returns paginated items with raw_message_summary 512', async () => {
      const longMsg = 'x'.repeat(600);
      mockPrisma.error_reports.findMany.mockResolvedValue([
        {
          id: BigInt(1),
          source: 'client',
          module_id: 'tickets',
          raw_message: longMsg,
          status: 'pending',
          ticket_id: null,
          created_at: new Date(),
          path_or_url: '/tickets',
          occurrence_count: 1
        }
      ]);
      mockPrisma.error_reports.count.mockResolvedValue(1);

      const result = await service.listReports({ page: 1, limit: 20, tenantId: 'test-tenant' });

      expect(result.items).toHaveLength(1);
      expect(result.items[0].raw_message_summary).toHaveLength(512);
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
    });

    it('applies filters source, module, status, from, to, q', async () => {
      mockPrisma.error_reports.findMany.mockResolvedValue([]);
      mockPrisma.error_reports.count.mockResolvedValue(0);
      await service.listReports({
        source: 'server',
        module: 'tickets',
        status: 'pending',
        from: '2025-01-01T00:00:00Z',
        to: '2025-01-02T00:00:00Z',
        q: 'Error',
        tenantId: 'test-tenant'
      });
      expect(mockPrisma.error_reports.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            source: 'server',
            module_id: 'tickets',
            status: 'pending'
          })
        })
      );
    });
  });

  describe('getReportById', () => {
    it('returns null when not found', async () => {
      mockPrisma.error_reports.findFirst.mockResolvedValue(null);
      const result = await service.getReportById(999, 'test-tenant');
      expect(result).toBeNull();
    });
    it('returns full report when found', async () => {
      mockPrisma.error_reports.findFirst.mockResolvedValue({
        id: BigInt(1),
        source: 'client',
        raw_message: 'm',
        stack_trace: 's',
        stack_fingerprint: 'fp',
        module_id: 'tickets',
        path_or_url: '/t',
        method: 'GET',
        user_id: '1',
        created_at: new Date(),
        preprocessed_at: null,
        ticket_id: null,
        occurrence_count: 1,
        request_id: null,
        status: 'pending',
        updated_at: null
      });
      const result = await service.getReportById(1, 'test-tenant');
      expect(result.id).toBe(1);
      expect(result.source).toBe('client');
      expect(result.raw_message).toBe('m');
      expect(result.stack_trace).toBe('s');
    });
  });

  describe('captureServerError', () => {
    it('does not throw', () => {
      mockPrisma.tenant_ticket_settings.findUnique.mockResolvedValue(null);
      mockPrisma.system_settings.findUnique.mockResolvedValue(null);
      mockPrisma.error_reports.findFirst.mockResolvedValue(null);
      mockPrisma.error_reports.create.mockResolvedValue({ id: BigInt(1), status: 'pending' });

      expect(() => {
        service.captureServerError(new Error('test'), { originalUrl: '/api/foo', method: 'GET' });
      }).not.toThrow();
    });
  });

  describe('runPreprocessCycle', () => {
    it('returns processed 0 when disabled', async () => {
      mockPrisma.tenant_ticket_settings.findUnique.mockImplementation((arg) => {
        if (getSelectKey(arg) === 'ticket_automation_enabled') {
          return Promise.resolve({ ticket_automation_enabled: 'false' });
        }
        return Promise.resolve(null);
      });
      mockPrisma.system_settings.findUnique.mockResolvedValue(null);

      const result = await service.runPreprocessCycle('test-tenant');
      expect(result.processed).toBe(0);
      expect(result.skipped).toBe(0);
    });

    it('skips and marks duplicate when same module + same message already has ticket (no new ticket or group)', async () => {
      mockPrisma.tenant_ticket_settings.findUnique.mockImplementation((arg) => {
        const key = getSelectKey(arg);
        if (key === 'ticket_automation_enabled') return Promise.resolve({ ticket_automation_enabled: 'true' });
        if (key === 'ticket_automation_dedup_window_minutes') {
          return Promise.resolve({ ticket_automation_dedup_window_minutes: '60' });
        }
        return Promise.resolve(null);
      });
      mockPrisma.system_settings.findUnique.mockResolvedValue(null);
      mockPrisma.error_reports.findMany.mockResolvedValue([
        {
          id: BigInt(1),
          stack_fingerprint: 'fp1',
          created_at: new Date(),
          module_id: 'tickets',
          raw_message: 'err',
          path_or_url: '/api/tickets'
        }
      ]);
      mockPrisma.error_reports.findFirst.mockResolvedValue({ id: BigInt(2), ticket_id: 100 });
      mockPrisma.error_reports.updateMany.mockResolvedValue({ count: 1 });

      const ticketServiceMod = await import('../tickets/ticket.service.js');
      const result = await service.runPreprocessCycle('test-tenant');

      expect(result.skipped).toBe(1);
      expect(ticketServiceMod.createTicket).not.toHaveBeenCalled();
      expect(mockPrisma.error_reports.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'duplicate', ticket_id: 100 })
        })
      );
    });

    it('processes pending report and creates ticket when createTicket succeeds', async () => {
      const ticketServiceMod = await import('../tickets/ticket.service.js');
      const feishuMod = await import('../feishu/feishu.group.service.js');

      mockPrisma.tenant_ticket_settings.findUnique.mockImplementation((arg) => {
        const key = getSelectKey(arg);
        const map = {
          ticket_automation_enabled: 'true',
          ticket_automation_dedup_window_minutes: '60',
          ticket_automation_default_customer_id: '1',
          ticket_automation_default_assignee_id: '2',
          ticket_automation_system_user_id: '2'
        };
        if (key && map[key] != null) return Promise.resolve({ [key]: map[key] });
        return Promise.resolve(null);
      });
      mockPrisma.system_settings.findUnique.mockResolvedValue(null);
      mockPrisma.error_reports.findMany
        .mockResolvedValueOnce([
          {
            id: BigInt(1),
            stack_fingerprint: 'fp2',
            created_at: new Date(),
            module_id: 'tickets',
            raw_message: 'err',
            path_or_url: '/api/tickets',
            stack_trace: null
          }
        ])
        .mockResolvedValueOnce([]);
      mockPrisma.ticket_automation_module_watchers.findMany.mockResolvedValue([]);
      mockPrisma.error_reports.findFirst.mockResolvedValue(null);
      mockPrisma.error_reports.count.mockResolvedValue(1);
      mockPrisma.error_reports.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.error_reports.update.mockResolvedValue({});

      ticketServiceMod.createTicket.mockResolvedValue({ id: 100, assignedTo: '2' });
      ticketServiceMod.addTicketWatcher.mockResolvedValue({});
      ticketServiceMod.getTicketById.mockResolvedValue({ id: 100, assignedTo: '2', watcherIds: [] });
      feishuMod.default.createTicketGroup.mockResolvedValue({});

      const result = await service.runPreprocessCycle('test-tenant');
      expect(result.processed).toBe(1);
      expect(ticketServiceMod.createTicket).toHaveBeenCalledWith(
        '2',
        'System',
        '127.0.0.1',
        expect.objectContaining({ createdVia: 'automation', title: expect.stringContaining('【自动】') })
      );
      expect(mockPrisma.error_reports.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'ticket_created', ticket_id: 100 })
        })
      );
      expect(mockPrisma.error_reports.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: BigInt(1) },
          data: expect.objectContaining({ preprocessed_at: expect.any(Date) })
        })
      );
    });

    it('adds global watchers when module-specific watchers are empty', async () => {
      const ticketServiceMod = await import('../tickets/ticket.service.js');
      const feishuMod = await import('../feishu/feishu.group.service.js');

      mockPrisma.tenant_ticket_settings.findUnique.mockImplementation((arg) => {
        const key = getSelectKey(arg);
        const map = {
          ticket_automation_enabled: 'true',
          ticket_automation_dedup_window_minutes: '60',
          ticket_automation_default_customer_id: '1',
          ticket_automation_default_assignee_id: '2',
          ticket_automation_system_user_id: '2',
          ticket_automation_global_watcher_user_ids: '[9, 10]'
        };
        if (key && map[key] != null) return Promise.resolve({ [key]: map[key] });
        return Promise.resolve(null);
      });
      mockPrisma.system_settings.findUnique.mockResolvedValue(null);
      mockPrisma.error_reports.findMany
        .mockResolvedValueOnce([
          {
            id: BigInt(1),
            stack_fingerprint: 'fp_global',
            created_at: new Date(),
            module_id: 'tickets',
            raw_message: 'err',
            path_or_url: '/api/tickets',
            stack_trace: null
          }
        ])
        .mockResolvedValueOnce([]);
      mockPrisma.ticket_automation_module_watchers.findMany.mockResolvedValue([]);
      mockPrisma.error_reports.findFirst.mockResolvedValue(null);
      mockPrisma.error_reports.count.mockResolvedValue(1);
      mockPrisma.error_reports.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.error_reports.update.mockResolvedValue({});

      ticketServiceMod.createTicket.mockResolvedValue({ id: 101, assignedTo: '2' });
      ticketServiceMod.addTicketWatcher.mockResolvedValue({});
      ticketServiceMod.getTicketById.mockResolvedValue({ id: 101, assignedTo: '2', watcherIds: [] });
      feishuMod.default.createTicketGroup.mockResolvedValue({});

      const result = await service.runPreprocessCycle('test-tenant');
      expect(result.processed).toBe(1);
      expect(ticketServiceMod.addTicketWatcher).toHaveBeenCalledWith(101, 9);
      expect(ticketServiceMod.addTicketWatcher).toHaveBeenCalledWith(101, 10);
    });

    it('catches createTicket failure and continues', async () => {
      mockPrisma.tenant_ticket_settings.findUnique.mockImplementation((arg) => {
        const key = getSelectKey(arg);
        if (key === 'ticket_automation_enabled') return Promise.resolve({ ticket_automation_enabled: 'true' });
        if (key === 'ticket_automation_dedup_window_minutes') {
          return Promise.resolve({ ticket_automation_dedup_window_minutes: '60' });
        }
        if (key === 'ticket_automation_default_customer_id') {
          return Promise.resolve({ ticket_automation_default_customer_id: '1' });
        }
        if (key === 'ticket_automation_default_assignee_id') {
          return Promise.resolve({ ticket_automation_default_assignee_id: '2' });
        }
        if (key === 'ticket_automation_system_user_id') {
          return Promise.resolve({ ticket_automation_system_user_id: '2' });
        }
        return Promise.resolve(null);
      });
      mockPrisma.system_settings.findUnique.mockResolvedValue(null);
      mockPrisma.error_reports.findMany.mockResolvedValue([
        {
          id: BigInt(1),
          stack_fingerprint: 'fp3',
          created_at: new Date(),
          module_id: 'tickets',
          raw_message: 'err',
          path_or_url: '/api/tickets',
          stack_trace: null
        }
      ]);
      mockPrisma.ticket_automation_module_watchers.findMany.mockResolvedValue([]);
      mockPrisma.error_reports.findFirst.mockResolvedValue(null);
      mockPrisma.error_reports.count.mockResolvedValue(1);
      const ticketServiceMod = await import('../tickets/ticket.service.js');
      ticketServiceMod.createTicket.mockRejectedValue(new Error('DB error'));

      const result = await service.runPreprocessCycle('test-tenant');
      expect(result.processed).toBe(0);
    });
  });
});
