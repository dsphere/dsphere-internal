import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

// ---------------------------------------------------------------------------
// Mocks — important: mock useDsphereWebSocket BEFORE importing AgenticTaskHomePage
// because the hook file uses import.meta which can't be parsed by jest's CJS
// runtime (see hook test header). The mock shields the parser completely.
// ---------------------------------------------------------------------------

const mockUseAuth = jest.fn();
const mockListTasks = jest.fn();
const mockUseDsphereWebSocket = jest.fn();

jest.mock('../../hooks/useDsphereWebSocket', () => ({
  useDsphereWebSocket: (opts: any) => mockUseDsphereWebSocket(opts),
}));

jest.mock('../../contexts/useAuth', () => ({
  useAuth: () => mockUseAuth(),
}));

jest.mock('../../contexts/useLanguage', () => {
  const { translations } = require('../../utils/translations');
  const t = (k: string) => String((translations.en as Record<string, string>)[k] ?? k);
  return {
    useLanguage: () => ({ t }),
  };
});

jest.mock('../../services/api', () => ({
  api: {
    dsphereOrchestrator: {
      listTasks: (...args: any[]) => mockListTasks(...args),
      getTaskDetail: jest.fn().mockRejectedValue(new Error('stub detail')),
    },
  },
}));

// Child components — mock to isolate.
jest.mock('./TaskCard', () => ({
  __esModule: true,
  default: ({ task, onClick }: any) => (
    <button data-testid={`task-card-${task.id}`} onClick={() => onClick(task.id)}>
      {task.title}
    </button>
  ),
}));

jest.mock('./TaskDetailPanel', () => ({
  __esModule: true,
  default: ({ taskId }: any) => (
    <div data-testid="task-detail-panel">taskId={String(taskId)}</div>
  ),
}));

jest.mock('./NewTaskDialog', () => ({
  __esModule: true,
  default: ({ open, onClose }: any) =>
    open ? (
      <div data-testid="new-task-dialog">
        <button data-testid="dialog-close" onClick={onClose}>Close</button>
      </div>
    ) : null,
}));

// uicontrols barrel — lightweight stand-ins.
jest.mock('../uicontrols', () => ({
  __esModule: true,
  PlainTextInput: (props: any) => <input {...props} />,
  UiButton: (props: any) => <button {...props} />,
}));

import AgenticTaskHomePage from './AgenticTaskHomePage';

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/agenticorchestrator']}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('AgenticTaskHomePage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseAuth.mockReturnValue({ user: { id: 1, tenantId: 'T-A' } });
    mockUseDsphereWebSocket.mockReturnValue({ status: 'open', reconnectAttempt: 0 });
  });

  it('shows error placeholder when listTasks fails', async () => {
    mockListTasks.mockRejectedValueOnce(new Error('network boom'));
    render(wrap(<AgenticTaskHomePage />));
    await waitFor(() => {
      expect(screen.getByText(/Could not load tasks/)).toBeInTheDocument();
    });
    expect(screen.getByText(/network boom/)).toBeInTheDocument();
  });

  it('opens NewTaskDialog when + New Task is clicked', async () => {
    mockListTasks.mockRejectedValueOnce(new Error('stub'));
    render(wrap(<AgenticTaskHomePage />));
    await waitFor(() =>
      expect(screen.getAllByText('New Task').length).toBeGreaterThan(0),
    );
    fireEvent.click(screen.getAllByText('New Task')[0]);
    expect(screen.getByTestId('new-task-dialog')).toBeInTheDocument();
  });

  it('calls useDsphereWebSocket with subscribeAll=true and tenantId', () => {
    mockListTasks.mockRejectedValueOnce(new Error('stub'));
    render(wrap(<AgenticTaskHomePage />));
    expect(mockUseDsphereWebSocket).toHaveBeenCalledWith(
      expect.objectContaining({ subscribeAll: true, tenantId: 'T-A' }),
    );
  });

  // Task 8 SP3 E2E-lite: verify AgenticTaskHomePage correctly unwraps the server
  // `{ tasks: [...] }` envelope (matches ListOrchestratorTasksResponse shape).
  it('renders TaskCard list when listTasks returns { tasks: [...] }', async () => {
    mockListTasks.mockResolvedValueOnce({
      tasks: [
        { id: 't-aaa', title: 'First task', status: 'pending', task_type: 'prd.refine' },
        { id: 't-bbb', title: 'Second task', status: 'agent_running', task_type: 'arch.design' },
      ],
    });
    render(wrap(<AgenticTaskHomePage />));
    await waitFor(() => {
      expect(screen.getByTestId('task-card-t-aaa')).toBeInTheDocument();
    });
    expect(screen.getByTestId('task-card-t-bbb')).toBeInTheDocument();
    expect(screen.getByText('First task')).toBeInTheDocument();
    expect(screen.getByText('Second task')).toBeInTheDocument();
  });

  it('shows TaskDetailPanel when a TaskCard is clicked', async () => {
    mockListTasks.mockResolvedValueOnce({
      tasks: [{ id: 't-clk', title: 'Clickable', status: 'pending', task_type: 'prd.refine' }],
    });
    render(wrap(<AgenticTaskHomePage />));
    await waitFor(() => {
      expect(screen.getByTestId('task-card-t-clk')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId('task-card-t-clk'));
    expect(screen.getByTestId('task-detail-panel')).toHaveTextContent('taskId=t-clk');
  });
});
