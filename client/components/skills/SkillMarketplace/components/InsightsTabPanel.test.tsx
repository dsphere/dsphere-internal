import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGetInsights = jest.fn();

jest.mock('../../../../services/api', () => ({
  api: {
    skillMarketplaceExt: {
      getInsights: (...args: any[]) => mockGetInsights(...args),
    },
  },
}));

jest.mock('../../../uicontrols/PlainTextInput', () => ({
  __esModule: true,
  default: (props: any) => <input {...props} />,
}));
jest.mock('../../../uicontrols/UiButton', () => ({
  __esModule: true,
  default: ({ children, ...rest }: any) => <button {...rest}>{children}</button>,
}));

import InsightsTabPanel from './InsightsTabPanel';

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
}

describe('InsightsTabPanel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the empty state when api returns no rows', async () => {
    mockGetInsights.mockResolvedValueOnce({ data: [], total: 0 });
    render(wrap(<InsightsTabPanel />));
    await waitFor(() => {
      expect(screen.getByText(/No usage recorded in this range/i)).toBeInTheDocument();
    });
  });

  it('renders table rows with total_uses / distinct_tasks when api returns data', async () => {
    mockGetInsights.mockResolvedValueOnce({
      data: [
        {
          skill_id: 'sk-alpha',
          skill_name: 'Alpha Skill',
          total_uses: 42,
          distinct_tasks: 7,
          last_used_at: '2026-04-18T00:00:00Z',
        },
        {
          skill_id: 'sk-beta',
          skill_name: null,
          total_uses: 1,
          distinct_tasks: 1,
          last_used_at: null,
        },
      ],
      total: 2,
    });
    render(wrap(<InsightsTabPanel />));
    await waitFor(() => {
      expect(screen.getByText('Alpha Skill')).toBeInTheDocument();
    });
    expect(screen.getByText('sk-alpha')).toBeInTheDocument();
    // skill_name null -> fallback to skill_id renders in two cells (name + id)
    expect(screen.getAllByText('sk-beta').length).toBeGreaterThan(0);
    // total_uses rendered as-is
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    // last_used_at null renders as "-"
    expect(screen.getByText('-')).toBeInTheDocument();
  });

  it('shows date range inputs and a refresh button', async () => {
    mockGetInsights.mockResolvedValueOnce({ data: [], total: 0 });
    render(wrap(<InsightsTabPanel />));
    await waitFor(() => {
      expect(screen.getByText(/From/)).toBeInTheDocument();
    });
    expect(screen.getByText(/To/)).toBeInTheDocument();
    expect(screen.getByText(/Refresh/)).toBeInTheDocument();
  });
});
