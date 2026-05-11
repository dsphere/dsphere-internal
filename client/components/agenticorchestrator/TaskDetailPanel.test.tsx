import React from 'react';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// ---------------------------------------------------------------------------
// Mocks (must be declared before importing TaskDetailPanel). See
// useDsphereWebSocket.test.ts header for why the WS hook has to be mocked
// rather than loaded directly.
// ---------------------------------------------------------------------------

const mockGetTaskDetail = jest.fn();
const mockListRunnerAgents = jest.fn();
const mockListVibeCodeAgents = jest.fn();
const mockUseDsphereWebSocket = jest.fn();

jest.mock('../../hooks/useDsphereWebSocket', () => ({
  useDsphereWebSocket: (opts: any) => mockUseDsphereWebSocket(opts),
}));

jest.mock('../../contexts/useAuth', () => ({
  useAuth: () => ({ user: { id: 42, name: 'Test User', avatarUrl: null } }),
}));

jest.mock('../../services/api', () => ({
  api: {
    dsphereOrchestrator: {
      getTaskDetail: (...args: any[]) => mockGetTaskDetail(...args),
      sendFollowUp: jest.fn().mockRejectedValue(new Error('stub follow-up')),
    },
    listRunnerAgents: (...args: any[]) => mockListRunnerAgents(...args),
    listVibeCodeAgents: (...args: any[]) => mockListVibeCodeAgents(...args),
  },
}));

jest.mock('../../contexts/useLanguage', () => {
  const { translations } = require('../../utils/translations');
  const t = (k: string) => String((translations.en as Record<string, string>)[k] ?? k);
  return {
    useLanguage: () => ({ t }),
  };
});

jest.mock('./TaskKnowledgeSourcesHint', () => ({
  __esModule: true,
  default: () => null,
}));

// Child components.
jest.mock('./TaskChatStream', () => ({
  __esModule: true,
  default: ({ messages }: any) => (
    <div data-testid="chat-stream">messages={messages.length}</div>
  ),
}));
jest.mock('./TaskChatInput', () => ({
  __esModule: true,
  default: ({ disabled }: any) => (
    <div data-testid="chat-input">{disabled ? 'disabled' : 'enabled'}</div>
  ),
}));
jest.mock('./TaskArtifactPreview', () => ({
  __esModule: true,
  default: ({ artifacts }: any) => (
    <div data-testid="artifact-preview">artifacts={artifacts.length}</div>
  ),
}));
jest.mock('../uicontrols', () => ({
  __esModule: true,
  UiButton: (props: any) => <button {...props} />,
}));

import TaskDetailPanel from './TaskDetailPanel';

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
}

describe('TaskDetailPanel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseDsphereWebSocket.mockReturnValue({ status: 'open', reconnectAttempt: 0 });
    mockListRunnerAgents.mockResolvedValue([]);
    mockListVibeCodeAgents.mockResolvedValue([]);
  });

  it('renders the empty placeholder when taskId=null', () => {
    render(wrap(<TaskDetailPanel taskId={null} />));
    expect(screen.getByText(/Select a task to begin/)).toBeInTheDocument();
  });

  it('renders the error placeholder when getTaskDetail throws', async () => {
    mockGetTaskDetail.mockRejectedValueOnce(new Error('boom'));
    render(wrap(<TaskDetailPanel taskId="t-1" />));
    await waitFor(() =>
      expect(screen.getByText(/Could not load task detail/)).toBeInTheDocument(),
    );
    expect(screen.getByText(/boom/)).toBeInTheDocument();
  });

  // FU-T6-PROGRESS-01 — transient "Preparing: <step>" line under the header
  // driven by task.preparing.progress WS events. We provoke the hook's
  // onEvent callback manually (the mock captures the options object).
  it('renders a Preparing: <step> line when a progress event arrives during preparing status', async () => {
    mockGetTaskDetail.mockResolvedValueOnce({
      task: {
        id: 't-1',
        title: 'Preparing task',
        status: 'preparing',
        updated_at: new Date().toISOString(),
        task_type: 'prd.refine',
      },
      runs: [],
      messages: [],
      artifacts: [],
    });
    render(wrap(<TaskDetailPanel taskId="t-1" />));
    await waitFor(() => expect(screen.getByTestId('chat-stream')).toBeInTheDocument());

    // Grab the onEvent the panel passed to the hook and fire a progress frame.
    const call = mockUseDsphereWebSocket.mock.calls.at(-1)?.[0] as
      | { onEvent?: (ev: unknown) => void }
      | undefined;
    expect(typeof call?.onEvent).toBe('function');
    act(() => {
      call!.onEvent!({
        taskId: 't-1',
        type: 'task.preparing.progress',
        payload: { step: 'clone_skills' },
        timestamp: new Date().toISOString(),
      });
    });

    await waitFor(() =>
      expect(screen.getByTestId('preparing-step')).toHaveTextContent(
        /Preparing:\s*clone_skills/,
      ),
    );
  });

  it('renders chat + artifacts and switches tabs', async () => {
    mockGetTaskDetail.mockResolvedValueOnce({
      task: {
        id: 't-1',
        title: 'Render test',
        status: 'agent_exited',
        updated_at: new Date().toISOString(),
        task_type: 'prd.refine',
        cli_runtime_id: 'run-1',
        agent_type: 'claude_code',
        spec_json: { vibe_code_agent_id: 'agent-1' },
      },
      runs: [],
      messages: [{ id: 1 }, { id: 2 }],
      artifacts: [{ id: 'a-1' }],
    });
    mockListRunnerAgents.mockResolvedValueOnce([
      {
        id: 'run-1',
        deviceName: 'Office PC',
        mac_address: 'aa:bb',
        os_type: 'windows',
        status: 'online',
        userName: 'Test User',
        userAvatarUrl: 'https://cdn.example/u.png',
      },
    ]);
    mockListVibeCodeAgents.mockResolvedValueOnce([
      {
        id: 'agent-1',
        agentName: 'Primary Claude',
        agent_type: 'claude_code',
        logoUrl: 'https://cdn.example/claude.png',
      },
    ]);
    render(wrap(<TaskDetailPanel taskId="t-1" />));

    await waitFor(() => expect(screen.getByTestId('chat-stream')).toBeInTheDocument());
    expect(screen.getByTestId('task-runtime-agent-line')).toHaveTextContent(/Office PC/);
    expect(screen.getByTestId('task-runtime-agent-line')).toHaveTextContent(/Primary Claude/);
    const runtimeRow = screen.getByTestId('task-detail-runtime-row');
    expect(runtimeRow).toHaveTextContent(/Office PC-aa:bb/);
    expect(runtimeRow.querySelectorAll('svg').length).toBeGreaterThanOrEqual(1);
    expect(runtimeRow.querySelector('img')).toHaveAttribute('src', expect.stringContaining('u.png'));
    expect(screen.getByTestId('task-detail-code-agent-logo').querySelector('img')).toHaveAttribute(
      'src',
      'https://cdn.example/claude.png',
    );
    expect(screen.getByText('messages=2')).toBeInTheDocument();
    // Chat is the default tab — input is enabled only when server accepts
    // a follow-up (allowlist = agent_exited | pending). agent_exited here.
    expect(screen.getByTestId('chat-input')).toHaveTextContent('enabled');

    // Switch to Artifacts.
    fireEvent.click(screen.getByText('Artifacts'));
    expect(screen.getByTestId('artifact-preview')).toBeInTheDocument();
    expect(screen.getByText('artifacts=1')).toBeInTheDocument();
  });

  it('disables chat input for terminal task status (archived)', async () => {
    mockGetTaskDetail.mockResolvedValueOnce({
      task: {
        id: 't-1',
        title: 'Archived task',
        status: 'archived',
        updated_at: new Date().toISOString(),
        task_type: 'prd.refine',
      },
      runs: [],
      messages: [],
      artifacts: [],
    });
    render(wrap(<TaskDetailPanel taskId="t-1" />));
    await waitFor(() =>
      expect(screen.getByTestId('chat-input')).toHaveTextContent('disabled'),
    );
  });

  it('disables chat input while agent is running (mirrors server FOLLOWUP_ALLOWED)', async () => {
    // Regression for the 409 UX bug: UI used to enable the input whenever
    // status was non-terminal, so users typed a follow-up during
    // agent_running and hit the server's "followup_disallowed" 409.
    mockGetTaskDetail.mockResolvedValueOnce({
      task: {
        id: 't-1',
        title: 'Running task',
        status: 'agent_running',
        updated_at: new Date().toISOString(),
        task_type: 'prd.refine',
      },
      runs: [],
      messages: [],
      artifacts: [],
    });
    render(wrap(<TaskDetailPanel taskId="t-1" />));
    await waitFor(() =>
      expect(screen.getByTestId('chat-input')).toHaveTextContent('disabled'),
    );
  });

  it('disables chat input while workspace is preparing', async () => {
    mockGetTaskDetail.mockResolvedValueOnce({
      task: {
        id: 't-1',
        title: 'Preparing task',
        status: 'preparing',
        updated_at: new Date().toISOString(),
        task_type: 'prd.refine',
      },
      runs: [],
      messages: [],
      artifacts: [],
    });
    render(wrap(<TaskDetailPanel taskId="t-1" />));
    await waitFor(() =>
      expect(screen.getByTestId('chat-input')).toHaveTextContent('disabled'),
    );
  });
});
