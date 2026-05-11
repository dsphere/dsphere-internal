import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import FeishuAutomationSettings from './FeishuAutomationSettings';

const mockShowNotification = jest.fn();
const mockGetFeishuAutomationConfig = jest.fn();
const mockUpdateFeishuAutomationConfig = jest.fn();

jest.mock('../../contexts/useNotification', () => ({
  useNotification: () => ({ showNotification: mockShowNotification }),
}));

jest.mock('../../services/api', () => ({
  api: {
    getFeishuAutomationConfig: (...args: unknown[]) => mockGetFeishuAutomationConfig(...args),
    updateFeishuAutomationConfig: (...args: unknown[]) => mockUpdateFeishuAutomationConfig(...args),
  },
}));

function baseConfig() {
  return {
    feishu_automation_project_enabled: 'true',
    feishu_automation_iteration_enabled: 'true',
    feishu_automation_personal_digest_enabled: 'true',
    feishu_automation_health_snapshot_enabled: 'false',
    feishu_automation_realtime_alerts_enabled: 'true',
    feishu_project_progress_interval_default: '1',
    feishu_automation_timezone: 'Asia/Shanghai',
    feishu_personal_digest_channel: 'p2p',
    feishu_rd_digest_group_chat_id: '',
    feishu_project_progress_template_id: '',
    feishu_project_push_time: '09:30',
    feishu_iteration_push_time: '10:00',
    feishu_personal_digest_push_time: '09:30',
    feishu_personal_digest_template_id: '',
    feishu_project_ai_weekly_enabled: 'false',
    feishu_project_ai_weekly_cooldown_sec: '600',
    feishu_project_ai_weekly_push_time: '16:00',
  };
}

describe('FeishuAutomationSettings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetFeishuAutomationConfig.mockResolvedValue({ data: baseConfig() });
    mockUpdateFeishuAutomationConfig.mockResolvedValue({ success: true });
  });

  it('loads config and shows AI weekly time and cooldown fields', async () => {
    render(<FeishuAutomationSettings />);
    expect(await screen.findByText('AI 周报推送时间')).toBeInTheDocument();
    expect(screen.getByText('AI 周报指令冷却（秒）')).toBeInTheDocument();
    expect(screen.getByDisplayValue('16:00')).toBeInTheDocument();
    expect(screen.getByDisplayValue('600')).toBeInTheDocument();
    expect(mockGetFeishuAutomationConfig).toHaveBeenCalled();
  });

  it('saves updated AI weekly cooldown via API', async () => {
    render(<FeishuAutomationSettings />);
    await waitFor(() => {
      expect(screen.getByDisplayValue('600')).toBeInTheDocument();
    });
    const cooldown = screen.getByDisplayValue('600');
    fireEvent.change(cooldown, { target: { value: '300' } });
    fireEvent.click(screen.getByRole('button', { name: /保存配置/ }));
    await waitFor(() => {
      expect(mockUpdateFeishuAutomationConfig).toHaveBeenCalled();
    });
    const payload = mockUpdateFeishuAutomationConfig.mock.calls[0][0] as Record<string, string>;
    expect(payload.feishu_project_ai_weekly_cooldown_sec).toBe('300');
    expect(mockShowNotification).toHaveBeenCalledWith('自动化配置已保存', 'success');
  });
});
