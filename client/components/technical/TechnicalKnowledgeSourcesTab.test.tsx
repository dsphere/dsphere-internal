import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

// ---------------------------------------------------------------------------
// Mocks — declared with "mock" prefix so jest.mock factory captures them
// after hoisting (jest hoists jest.mock above imports).
// ---------------------------------------------------------------------------

const mockShowNotification = jest.fn();
const mockUseAuth = jest.fn();
const mockListSources = jest.fn();

jest.mock('../../contexts/useAuth', () => ({
  useAuth: () => mockUseAuth(),
}));
jest.mock('../../contexts/useLanguage', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));
jest.mock('../../contexts/useNotification', () => ({
  useNotification: () => ({ showNotification: mockShowNotification }),
}));
jest.mock('../../services/api', () => ({
  api: {
    dsphereKnowledgeSources: {
      list: (...args: any[]) => mockListSources(...args),
      create: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    },
  },
}));

// Lightweight stand-ins for the uicontrols imported by the tab. Each renders
// only what the test needs to assert against; the goal is to isolate the tab
// component from drawer/animation logic.
jest.mock('../uicontrols/StandardCardList', () => ({
  __esModule: true,
  default: ({ title, headerActions, children }: any) => (
    <div data-testid="card-list">
      <div data-testid="card-list-title">{title}</div>
      <div data-testid="card-list-header-actions">{headerActions || null}</div>
      {children}
    </div>
  ),
}));
jest.mock('../uicontrols/StandardDrawer', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../uicontrols/ConfirmDialog', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../uicontrols/PlainTextInput', () => ({
  __esModule: true,
  default: (props: any) => <input {...props} />,
}));
jest.mock('../uicontrols/ComboBox', () => ({
  __esModule: true,
  default: (props: any) => <select {...props}>{(props.options || []).map((o: any) => (
    <option key={o.value} value={o.value}>{o.label}</option>
  ))}</select>,
}));
jest.mock('../uicontrols/CardListActionButton', () => ({
  __esModule: true,
  default: ({ label, onClick }: any) => (
    <button data-testid="action-new" onClick={onClick}>{label}</button>
  ),
}));

import TechnicalKnowledgeSourcesTab from './TechnicalKnowledgeSourcesTab';

const SAMPLE_ROWS = [
  {
    id: 1,
    tenant_id: null,
    name: 'llm-wiki',
    source_type: 'git' as const,
    config_json: { git_url: 'git@github.com:org/llm-wiki.git', branch: 'main' },
    sync_policy_json: null,
    scope: 'global' as const,
    is_active: 1,
    created_at: '2026-04-19T10:00:00Z',
    updated_at: '2026-04-20T10:00:00Z',
  },
  {
    id: 2,
    tenant_id: 'T-A',
    name: 'tenant-notes',
    source_type: 'git' as const,
    config_json: { git_url: 'git@github.com:tenant-a/notes.git', branch: 'develop' },
    sync_policy_json: null,
    scope: 'workspace' as const,
    is_active: 1,
    created_at: '2026-04-18T10:00:00Z',
    updated_at: '2026-04-19T10:00:00Z',
  },
];

describe('TechnicalKnowledgeSourcesTab', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockListSources.mockResolvedValue({ data: SAMPLE_ROWS, total: SAMPLE_ROWS.length });
  });

  it('renders rows from the mocked API', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 1, role: 'Member' } });
    render(<TechnicalKnowledgeSourcesTab />);
    await waitFor(() => {
      expect(screen.getByText('llm-wiki')).toBeInTheDocument();
      expect(screen.getByText('tenant-notes')).toBeInTheDocument();
    });
    // tenant pill: global vs scoped (translation keys passed through as-is)
    expect(screen.getByText('technical.knowledgeSources.tenant.global')).toBeInTheDocument();
    expect(screen.getByText('technical.knowledgeSources.tenant.scoped')).toBeInTheDocument();
  });

  it('hides the New button for non-admin users', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 2, role: 'Member' } });
    render(<TechnicalKnowledgeSourcesTab />);
    await waitFor(() => expect(screen.getByText('llm-wiki')).toBeInTheDocument());
    expect(screen.queryByTestId('action-new')).not.toBeInTheDocument();
    // Edit / Delete buttons should also be absent for non-admin readers.
    expect(screen.queryByText('common.edit')).not.toBeInTheDocument();
    expect(screen.queryByText('common.delete')).not.toBeInTheDocument();
  });

  it('shows the New button and per-row actions for admin users', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 3, role: 'Admin' } });
    render(<TechnicalKnowledgeSourcesTab />);
    await waitFor(() => expect(screen.getByText('llm-wiki')).toBeInTheDocument());
    expect(screen.getByTestId('action-new')).toBeInTheDocument();
    // Two rows × (Edit + Delete) = 2 of each.
    expect(screen.getAllByText('common.edit')).toHaveLength(2);
    expect(screen.getAllByText('common.delete')).toHaveLength(2);
  });

  it('shows the New button when the role grants PAGE_TECHNICAL_CENTER_KNOWLEDGE_SOURCES_MANAGE', async () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: 4,
        role: 'Member',
        permissions: ['PAGE_TECHNICAL_CENTER_KNOWLEDGE_SOURCES_MANAGE'],
      },
    });
    render(<TechnicalKnowledgeSourcesTab />);
    await waitFor(() => expect(screen.getByText('llm-wiki')).toBeInTheDocument());
    expect(screen.getByTestId('action-new')).toBeInTheDocument();
  });
});
