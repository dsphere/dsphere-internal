import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockListSyncLogs = jest.fn();
const mockSyncSkill = jest.fn();
const mockShowNotification = jest.fn();

jest.mock('../../../../services/api', () => ({
  api: {
    skillMarketplaceExt: {
      listSyncLogs: (...args: any[]) => mockListSyncLogs(...args),
      syncSkill: (...args: any[]) => mockSyncSkill(...args),
    },
  },
}));

jest.mock('../../../../contexts/useNotification', () => ({
  useNotification: () => ({ showNotification: mockShowNotification }),
}));

jest.mock('../../../uicontrols/PlainTextInput', () => ({
  __esModule: true,
  default: (props: any) => <input {...props} />,
}));
jest.mock('../../../uicontrols/UiButton', () => ({
  __esModule: true,
  default: ({ children, ...rest }: any) => <button {...rest}>{children}</button>,
}));

import SyncTabPanel from './SyncTabPanel';

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
}

describe('SyncTabPanel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the empty state when api returns no sync logs', async () => {
    mockListSyncLogs.mockResolvedValueOnce({ data: [], total: 0 });
    render(wrap(<SyncTabPanel />));
    await waitFor(() => {
      expect(screen.getByText(/No sync activity yet/i)).toBeInTheDocument();
    });
  });

  it('renders log rows with success/failure badges', async () => {
    mockListSyncLogs.mockResolvedValueOnce({
      data: [
        {
          id: 1,
          tenant_id: null,
          synced_at: '2026-04-18T00:00:00Z',
          repo_url: 'https://skills.sh/acme/repo/my-skill',
          repo_commit_sha: '',
          skills_added: 0,
          skills_updated: 1,
          skills_removed: 0,
          errors_json: null,
          triggered_by: 'user',
          triggered_by_user_id: 42,
          duration_ms: 1234,
        },
        {
          id: 2,
          tenant_id: null,
          synced_at: '2026-04-18T00:00:00Z',
          repo_url: 'https://skills.sh/acme/repo/broken-skill',
          repo_commit_sha: '',
          skills_added: 0,
          skills_updated: 0,
          skills_removed: 0,
          errors_json: [{ message: 'boom' }],
          triggered_by: 'cron',
          triggered_by_user_id: null,
          duration_ms: 500,
        },
      ],
      total: 2,
    });
    render(wrap(<SyncTabPanel />));
    await waitFor(() => {
      expect(screen.getByText('https://skills.sh/acme/repo/my-skill')).toBeInTheDocument();
    });
    expect(screen.getByText('https://skills.sh/acme/repo/broken-skill')).toBeInTheDocument();
    // success badge
    expect(screen.getByText('ok')).toBeInTheDocument();
    // failure badge
    expect(screen.getByText('failed')).toBeInTheDocument();
    // trigger columns
    expect(screen.getByText('user')).toBeInTheDocument();
    expect(screen.getByText('cron')).toBeInTheDocument();
  });

  it('disables Sync now button until a URL is entered', async () => {
    mockListSyncLogs.mockResolvedValueOnce({ data: [], total: 0 });
    render(wrap(<SyncTabPanel />));
    await waitFor(() => {
      expect(screen.getByText(/Sync now/i)).toBeInTheDocument();
    });
    const btn = screen.getByText(/Sync now/i).closest('button') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);

    fireEvent.change(screen.getByPlaceholderText(/https:\/\/skills.sh/), {
      target: { value: 'https://skills.sh/acme/repo/my-skill' },
    });
    expect((screen.getByText(/Sync now/i).closest('button') as HTMLButtonElement).disabled).toBe(false);
  });
});
