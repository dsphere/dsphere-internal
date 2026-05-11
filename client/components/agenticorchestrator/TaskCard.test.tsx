import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';

jest.mock('../../contexts/useLanguage', () => {
  const { translations } = require('../../utils/translations');
  const t = (k: string) => String((translations.en as Record<string, string>)[k] ?? k);
  return {
    useLanguage: () => ({ t }),
  };
});

import TaskCard from './TaskCard';
import type { OrchestratorTask, OrchestratorTaskStatus } from './types';

function makeTask(overrides: Partial<OrchestratorTask> = {}): OrchestratorTask {
  return {
    id: 't-1',
    tenant_id: null,
    workflow_instance_id: null,
    parent_task_id: null,
    user_id: 1,
    task_type: 'prd.refine',
    title: 'Sample task',
    spec_json: {},
    status: 'pending',
    current_run_id: null,
    workspace_path: null,
    interaction_mode: 'web',
    runner_location: 'local',
    runner_ref: 'stub',
    workspace_spec_json: null,
    environment_ref: null,
    agent_type: 'claude_code',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

describe('TaskCard', () => {
  it('renders title and task type label', () => {
    render(<TaskCard task={makeTask({ title: 'Refine PRD for billing' })} onClick={jest.fn()} />);
    expect(screen.getByText('Refine PRD for billing')).toBeInTheDocument();
    expect(screen.getByText('PRD Refine')).toBeInTheDocument();
  });

  it('renders status label for each known status', () => {
    const cases: Array<[OrchestratorTaskStatus, string]> = [
      ['pending', 'Pending'],
      ['preparing', 'Preparing'],
      ['agent_running', 'Running'],
      ['archived', 'Archived'],
      ['failed', 'Failed'],
    ];
    for (const [status, label] of cases) {
      const { unmount } = render(
        <TaskCard task={makeTask({ status })} onClick={jest.fn()} />,
      );
      expect(screen.getByText(label)).toBeInTheDocument();
      unmount();
    }
  });

  it('applies selected highlight class when selected=true', () => {
    const { container } = render(
      <TaskCard task={makeTask()} selected={true} onClick={jest.fn()} />,
    );
    const root = container.querySelector('button');
    expect(root?.className).toContain('bg-indigo-50');
  });

  it('does not apply selected class when selected=false', () => {
    const { container } = render(
      <TaskCard task={makeTask()} selected={false} onClick={jest.fn()} />,
    );
    const root = container.querySelector('button');
    expect(root?.className).not.toContain('bg-indigo-50');
  });

  it('calls onClick with task.id when clicked', () => {
    const onClick = jest.fn();
    render(<TaskCard task={makeTask({ id: 't-42' })} onClick={onClick} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledWith('t-42');
  });

  it('renders unknown task_type verbatim as fallback label', () => {
    render(
      <TaskCard task={makeTask({ task_type: 'weird.custom.type' as any })} onClick={jest.fn()} />,
    );
    expect(screen.getByText('weird.custom.type')).toBeInTheDocument();
  });
});
