/**
 * feishu.automation.config.service — 自动化配置单测（含 PRD v1.2 AI 周报键与环境变量覆盖）
 */

import { jest, describe, it, expect, beforeEach, afterEach } from '@jest/globals';

const mockFindUnique = jest.fn();
const mockUpsert = jest.fn();

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: {
    feishu_tenant_settings: {
      findUnique: mockFindUnique,
      upsert: mockUpsert
    }
  }
}));

jest.unstable_mockModule('./feishu.logger.js', () => ({
  createFeishuLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() })
}));

const svc = await import('./feishu.automation.config.service.js');

describe('feishu.automation.config.service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.PROJECT_AI_WEEKLY_ENABLED;
    delete process.env.PROJECT_AI_WEEKLY_COOLDOWN_SEC;
    mockFindUnique.mockResolvedValue(null);
    mockUpsert.mockResolvedValue({});
  });

  afterEach(() => {
    delete process.env.PROJECT_AI_WEEKLY_ENABLED;
    delete process.env.PROJECT_AI_WEEKLY_COOLDOWN_SEC;
  });

  describe('getAutomationConfig', () => {
    it('includes AI weekly defaults when DB empty', async () => {
      const cfg = await svc.getAutomationConfig();
      expect(cfg.feishu_project_ai_weekly_enabled).toBe('false');
      expect(cfg.feishu_project_ai_weekly_cooldown_sec).toBe('600');
      expect(cfg.feishu_project_ai_weekly_push_time).toBe('16:00');
    });

    it('merges feishu_tenant_settings row over defaults', async () => {
      mockFindUnique.mockResolvedValue({
        feishu_project_ai_weekly_enabled: 'true',
        feishu_project_ai_weekly_push_time: '15:00',
        feishu_project_ai_weekly_cooldown_sec: '120'
      });
      const cfg = await svc.getAutomationConfig();
      expect(cfg.feishu_project_ai_weekly_enabled).toBe('true');
      expect(cfg.feishu_project_ai_weekly_push_time).toBe('15:00');
      expect(cfg.feishu_project_ai_weekly_cooldown_sec).toBe('120');
    });

    it('falls back to full defaults on read error', async () => {
      mockFindUnique.mockRejectedValueOnce(new Error('db down'));
      const cfg = await svc.getAutomationConfig();
      expect(cfg.feishu_project_ai_weekly_enabled).toBe('false');
      expect(cfg.feishu_project_ai_weekly_push_time).toBe('16:00');
    });
  });

  describe('isProjectAiWeeklyEnabled', () => {
    it('returns false from default config', async () => {
      await expect(svc.isProjectAiWeeklyEnabled()).resolves.toBe(false);
    });

    it('returns true when DB enables flag', async () => {
      mockFindUnique.mockResolvedValue({ feishu_project_ai_weekly_enabled: 'true' });
      await expect(svc.isProjectAiWeeklyEnabled()).resolves.toBe(true);
    });

    it('PROJECT_AI_WEEKLY_ENABLED=true forces on without needing matching DB row semantics', async () => {
      process.env.PROJECT_AI_WEEKLY_ENABLED = 'true';
      mockFindUnique.mockResolvedValue({ feishu_project_ai_weekly_enabled: 'false' });
      await expect(svc.isProjectAiWeeklyEnabled()).resolves.toBe(true);
    });

    it('PROJECT_AI_WEEKLY_ENABLED=false forces off even if DB true', async () => {
      process.env.PROJECT_AI_WEEKLY_ENABLED = 'false';
      mockFindUnique.mockResolvedValue({ feishu_project_ai_weekly_enabled: 'true' });
      await expect(svc.isProjectAiWeeklyEnabled()).resolves.toBe(false);
    });
  });

  describe('getProjectAiWeeklyCooldownSec', () => {
    it('defaults to 600', async () => {
      await expect(svc.getProjectAiWeeklyCooldownSec()).resolves.toBe(600);
    });

    it('reads from DB when env unset', async () => {
      mockFindUnique.mockResolvedValue({ feishu_project_ai_weekly_cooldown_sec: '900' });
      await expect(svc.getProjectAiWeeklyCooldownSec()).resolves.toBe(900);
    });

    it('PROJECT_AI_WEEKLY_COOLDOWN_SEC overrides DB', async () => {
      process.env.PROJECT_AI_WEEKLY_COOLDOWN_SEC = '180';
      mockFindUnique.mockResolvedValue({ feishu_project_ai_weekly_cooldown_sec: '900' });
      await expect(svc.getProjectAiWeeklyCooldownSec()).resolves.toBe(180);
    });

    it('caps env value at 86400', async () => {
      process.env.PROJECT_AI_WEEKLY_COOLDOWN_SEC = '200000';
      await expect(svc.getProjectAiWeeklyCooldownSec()).resolves.toBe(86400);
    });

    it('caps DB value at 86400', async () => {
      mockFindUnique.mockResolvedValue({ feishu_project_ai_weekly_cooldown_sec: '999999' });
      await expect(svc.getProjectAiWeeklyCooldownSec()).resolves.toBe(86400);
    });
  });

  describe('getProjectAiWeeklyPushTime', () => {
    it('defaults to 16:00', async () => {
      await expect(svc.getProjectAiWeeklyPushTime()).resolves.toBe('16:00');
    });

    it('reads from merged config', async () => {
      mockFindUnique.mockResolvedValue({ feishu_project_ai_weekly_push_time: '14:30' });
      await expect(svc.getProjectAiWeeklyPushTime()).resolves.toBe('14:30');
    });
  });

  describe('updateAutomationConfig', () => {
    it('upserts only whitelisted keys in a single write', async () => {
      await svc.updateAutomationConfig({
        not_whitelisted: 'x',
        feishu_project_ai_weekly_push_time: '17:00',
        feishu_project_ai_weekly_cooldown_sec: '300'
      }, 'test-tenant-id');
      expect(mockUpsert).toHaveBeenCalledTimes(1);
      const arg = mockUpsert.mock.calls[0][0];
      expect(arg.where).toEqual({ tenant_id: expect.any(String) });
      expect(arg.update).toEqual({
        feishu_project_ai_weekly_push_time: '17:00',
        feishu_project_ai_weekly_cooldown_sec: '300'
      });
      expect(arg.create).toMatchObject({
        feishu_project_ai_weekly_push_time: '17:00',
        feishu_project_ai_weekly_cooldown_sec: '300'
      });
    });

    it('no-op when no valid keys', async () => {
      await svc.updateAutomationConfig({ unknown: '1' }, 'test-tenant-id');
      expect(mockUpsert).not.toHaveBeenCalled();
    });
  });
});
