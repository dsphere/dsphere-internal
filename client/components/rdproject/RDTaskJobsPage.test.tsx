import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import RDTaskJobsPage from './RDTaskJobsPage';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';

jest.mock('../../contexts/useLanguage');
jest.mock('../../contexts/useNotification');
jest.mock('../../contexts/useAuth');

jest.mock('../uicontrols/StandardCardList', () => ({
  __esModule: true,
  default: ({ children }: any) => <div data-testid="standard-card-list">{children}</div>
}));
jest.mock('../uicontrols/CardListActionButton', () => ({
  __esModule: true,
  default: ({ label }: any) => <button type="button">{label || 'Action'}</button>
}));
jest.mock('../uicontrols/StandardDrawer', () => ({
  __esModule: true,
  default: ({ isOpen, children }: any) => (isOpen ? <div>{children}</div> : null)
}));
jest.mock('../uicontrols/MemberSingleSelect', () => ({
  __esModule: true,
  default: () => <div data-testid="member-single-select" />
}));
jest.mock('../uicontrols/ProductLineMultiSelect', () => ({
  __esModule: true,
  default: () => <div data-testid="product-line-multi-select" />
}));
jest.mock('lucide-react', () => ({
  AlertTriangle: () => <span />,
  Briefcase: () => <span />,
  Check: () => <span />,
  FolderGit2: () => <span />,
  FolderOpen: () => <span />,
  Loader2: () => <span />,
  Play: () => <span />,
  Plus: () => <span />,
  RefreshCcw: () => <span />,
  Sparkles: () => <span />,
  Trash2: () => <span />,
  Upload: () => <span />,
  X: () => <span />
}));

describe('RDTaskJobsPage job folder path display', () => {
  beforeEach(() => {
    (useLanguage as jest.Mock).mockReturnValue({
      t: (key: string) => key
    });
    (useNotification as jest.Mock).mockReturnValue({
      showNotification: jest.fn(),
      showApiError: jest.fn()
    });
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: '6', name: 'Runner User' }
    });

    (window as any).rdtaskJobs = {
      listJobs: jest.fn().mockResolvedValue({
        enabled: true,
        baseDir: 'C:/wrong/base/dir',
        queue: [],
        claimed: [],
        invalid: [],
        completed: [],
        all: []
      }),
      moveJob: jest.fn(),
      deleteJob: jest.fn(),
      createJob: jest.fn(),
      updateJobFields: jest.fn(),
      buildPrompt: jest.fn(),
      startInCursor: jest.fn(),
      listConversationArchives: jest.fn(),
      readConversationArchive: jest.fn(),
      scanProjectRules: jest.fn()
    };
    (window as any).desktopRunner = {
      config: jest.fn().mockResolvedValue({
        jobFolderPath: 'C:/configured/from/technical-center'
      })
    };
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('shows configured jobFolderPath from runner config instead of list baseDir', async () => {
    render(<RDTaskJobsPage />);

    await waitFor(() => {
      expect(screen.getByText('runner-workspace: C:/configured/from/technical-center')).toBeInTheDocument();
    });
  });
});

