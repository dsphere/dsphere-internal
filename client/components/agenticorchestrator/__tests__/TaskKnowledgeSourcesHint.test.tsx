// @jest-environment jsdom
import React from 'react';
import '@testing-library/jest-dom';
import { describe, test, expect, jest, beforeEach } from '@jest/globals';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockList = jest.fn();

jest.mock('../../../services/api', () => ({
  api: {
    dsphereKnowledgeSources: { list: (...a: any[]) => mockList(...a) },
  },
}));

jest.mock('../../../contexts/useLanguage', () => {
  const { translations } = require('../../../utils/translations');
  const t = (k: string) => String((translations.en as Record<string, string>)[k] ?? k);
  return {
    useLanguage: () => ({ t }),
  };
});

import TaskKnowledgeSourcesHint from '../TaskKnowledgeSourcesHint';

const wrap = (ui: React.ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
};

beforeEach(() => { mockList.mockReset(); });

describe('TaskKnowledgeSourcesHint', () => {
  test('renders empty-state hint with configure link when no sources', async () => {
    mockList.mockResolvedValue({ data: [], total: 0 });
    wrap(<TaskKnowledgeSourcesHint />);
    const empty = await screen.findByTestId('task-knowledge-empty');
    expect(empty.textContent).toMatch(/No knowledge sources are configured/i);
    const link = empty.querySelector('a[href="/technical-center/knowledge-sources"]');
    expect(link).not.toBeNull();
  });

  test('renders count and expands to list sources', async () => {
    mockList.mockResolvedValue({
      data: [
        { id: 1, name: 'llm-wiki', source_type: 'git', scope: 'global',
          tenant_id: null, is_active: 1,
          config_json: { git_url: 'git@git.example.com:internal/llm-wiki.git', branch: 'master' },
          sync_policy_json: null },
        { id: 2, name: 'past-prd', source_type: 'internal_db', scope: 'global',
          tenant_id: null, is_active: 1, config_json: null, sync_policy_json: null },
      ],
      total: 2,
    });
    wrap(<TaskKnowledgeSourcesHint />);
    const hint = await screen.findByTestId('task-knowledge-hint');
    expect(hint.textContent).toMatch(/Linked:\s*2 knowledge source/);
    // Collapsed by default — source names not visible
    expect(hint.textContent).not.toMatch(/llm-wiki/);

    fireEvent.click(screen.getByRole('button', { name: /Linked:/i }));
    await waitFor(() => {
      expect(hint.textContent).toMatch(/llm-wiki/);
      expect(hint.textContent).toMatch(/past-prd/);
      expect(hint.textContent).toMatch(/git@git\.example\.com/);
    });
    // Management link visible after expand
    const manageLink = hint.querySelector('a[href="/technical-center/knowledge-sources"]');
    expect(manageLink).not.toBeNull();
  });

  test('skips rows with is_active=0 (soft-deleted)', async () => {
    mockList.mockResolvedValue({
      data: [
        { id: 1, name: 'active-src', source_type: 'git', scope: 'global',
          tenant_id: null, is_active: 1, config_json: { git_url: 'g' }, sync_policy_json: null },
        { id: 2, name: 'deleted-src', source_type: 'git', scope: 'global',
          tenant_id: null, is_active: 0, config_json: { git_url: 'g' }, sync_policy_json: null },
      ],
      total: 2,
    });
    wrap(<TaskKnowledgeSourcesHint />);
    const hint = await screen.findByTestId('task-knowledge-hint');
    expect(hint.textContent).toMatch(/Linked:\s*1 knowledge source/);
  });
});
