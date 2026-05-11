import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// -----------------------------------------------------------------------------
// Mocks (must precede the component import)
// -----------------------------------------------------------------------------

const mockListBindings = jest.fn();
const mockUpsertBinding = jest.fn();
const mockDeleteBinding = jest.fn();
const mockShowNotification = jest.fn();

jest.mock('../../../../services/api', () => ({
  api: {
    skillMarketplaceExt: {
      listBindings: (...args: any[]) => mockListBindings(...args),
      upsertBinding: (...args: any[]) => mockUpsertBinding(...args),
      deleteBinding: (...args: any[]) => mockDeleteBinding(...args),
    },
  },
}));

jest.mock('../../../../contexts/useNotification', () => ({
  useNotification: () => ({ showNotification: mockShowNotification }),
}));

// Light uicontrols stubs — BindingsTabPanel imports each control by file path.
jest.mock('../../../uicontrols/PlainTextInput', () => ({
  __esModule: true,
  default: (props: any) => <input {...props} />,
}));
jest.mock('../../../uicontrols/UiButton', () => ({
  __esModule: true,
  default: ({ children, ...rest }: any) => <button {...rest}>{children}</button>,
}));
jest.mock('../../../uicontrols/UiSelect', () => ({
  __esModule: true,
  default: ({ children, ...rest }: any) => <select {...rest}>{children}</select>,
}));

import BindingsTabPanel from './BindingsTabPanel';

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
}

describe('BindingsTabPanel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the empty state when api returns no bindings', async () => {
    mockListBindings.mockResolvedValueOnce({ data: [], total: 0 });
    render(wrap(<BindingsTabPanel />));
    await waitFor(() => {
      expect(screen.getByText(/No bindings yet/i)).toBeInTheDocument();
    });
  });

  it('renders rows when api returns bindings', async () => {
    mockListBindings.mockResolvedValueOnce({
      data: [
        {
          id: 1,
          tenant_id: null,
          task_type: 'prd.refine',
          skill_id: 'skill-alpha',
          skill_name: 'Alpha Skill',
          binding_kind: 'required',
          scope: 'skill',
          priority: 10,
          is_active: 1,
          created_by: 1,
          updated_by: null,
          created_at: '',
          updated_at: '',
          skill_description: null,
        },
      ],
      total: 1,
    });
    render(wrap(<BindingsTabPanel />));
    await waitFor(() => {
      expect(screen.getByText('prd.refine')).toBeInTheDocument();
    });
    expect(screen.getByText('Alpha Skill')).toBeInTheDocument();
    expect(screen.getByText('skill-alpha')).toBeInTheDocument();
    // tenant_id = null renders as italic "global"
    expect(screen.getByText(/global/i)).toBeInTheDocument();
  });

  it('shows the inline add form with task_type / skill_id fields', async () => {
    mockListBindings.mockResolvedValueOnce({ data: [], total: 0 });
    render(wrap(<BindingsTabPanel />));
    await waitFor(() => {
      expect(screen.getByText(/Add \/ update binding/i)).toBeInTheDocument();
    });
    // The inline form is always present (not gated behind a toggle).
    expect(screen.getByPlaceholderText(/task_type/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/skill_id/i)).toBeInTheDocument();
    // Save button exists; disabled until form is filled.
    expect(screen.getByText(/Save binding/i)).toBeInTheDocument();
  });

  it('Save button stays disabled until task_type + skill_id are non-empty', async () => {
    mockListBindings.mockResolvedValueOnce({ data: [], total: 0 });
    render(wrap(<BindingsTabPanel />));
    await waitFor(() => expect(screen.getByText(/Save binding/i)).toBeInTheDocument());
    const save = screen.getByText(/Save binding/i).closest('button') as HTMLButtonElement;
    expect(save).toBeTruthy();
    expect(save.disabled).toBe(true);

    fireEvent.change(screen.getByPlaceholderText(/task_type/i), { target: { value: 'prd.refine' } });
    fireEvent.change(screen.getByPlaceholderText(/skill_id/i), { target: { value: 'skill-x' } });
    // re-query; disabled should now be false
    expect((screen.getByText(/Save binding/i).closest('button') as HTMLButtonElement).disabled).toBe(false);
  });
});
