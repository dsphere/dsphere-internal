import React from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

// Stub the uicontrols barrel so TaskChatStream doesn't drag in the api
// service graph (which has `.js` imports jest's resolver can't follow).
jest.mock('../uicontrols', () => ({
  __esModule: true,
  UiButton: (props: any) => <button {...props} />,
}));

// Brand meta — lightweight stub that reflects the real agent → displayName map
// for the two V1 agents. Keep in sync with VibeAgentBrand.ts.
jest.mock('../uicontrols/VibeAgentBrand', () => ({
  __esModule: true,
  getVibeAgentBrandMeta: (agentType: string) => {
    const map: Record<string, { displayName: string; initials: string; className: string; logoUrl: string }> = {
      claude_code: { displayName: 'Claude Code', initials: 'CC', className: 'cc', logoUrl: '' },
      cursor: { displayName: 'Cursor', initials: 'CU', className: 'cu', logoUrl: '' },
    };
    return map[String(agentType || '').toLowerCase()] || { displayName: 'Agent', initials: 'AG', className: '', logoUrl: '' };
  },
}));

jest.mock('../../contexts/useLanguage', () => {
  const { translations } = require('../../utils/translations');
  const t = (k: string) => String((translations.en as Record<string, string>)[k] ?? k);
  return {
    useLanguage: () => ({ t }),
  };
});

import TaskChatStream from './TaskChatStream';
import type { OrchestratorTaskMessage } from './types';

function makeMsg(overrides: Partial<OrchestratorTaskMessage>): OrchestratorTaskMessage {
  return {
    id: 1,
    tenant_id: null,
    task_id: 't-1',
    run_id: 'r-1',
    seq: 0,
    msg_type: 'assistant',
    content_json: {},
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

beforeEach(() => {
  (Element.prototype as any).scrollIntoView = jest.fn();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('TaskChatStream — scaffolding', () => {
  it('shows empty placeholder when no messages and not loading', () => {
    render(<TaskChatStream taskId="t-1" messages={[]} isLoading={false} />);
    expect(screen.getByText('No messages yet')).toBeInTheDocument();
  });

  it('shows loading indicator when isLoading=true and no messages', () => {
    render(<TaskChatStream taskId="t-1" messages={[]} isLoading={true} />);
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it('does not render msg_type=progress rows in the chat stream', () => {
    // Workspace-prep milestones are surfaced via task.preparing.progress WS
    // event in TaskDetailPanel's header — showing them as history rows leaves
    // stale spinning icons on every follow-up.
    const messages = [
      makeMsg({ id: 1, seq: 1, msg_type: 'progress', content_json: { step: 'clone_skills' } }),
      makeMsg({ id: 2, seq: 2, msg_type: 'progress', content_json: { step: 'write_meta' } }),
      makeMsg({ id: 3, seq: 3, msg_type: 'assistant', content_json: { type: 'assistant', text: 'hi' } }),
    ];
    render(<TaskChatStream taskId="t-1" messages={messages} />);
    expect(screen.getByText('hi')).toBeInTheDocument();
    expect(screen.queryByText('clone_skills')).not.toBeInTheDocument();
    expect(screen.queryByText('write_meta')).not.toBeInTheDocument();
  });

  it('calls scrollIntoView when message list grows', () => {
    const spy = (Element.prototype as any).scrollIntoView as jest.Mock;
    const first = [makeMsg({ id: 1, seq: 1, content_json: { type: 'assistant', text: 'one' } })];
    const { rerender } = render(<TaskChatStream taskId="t-1" messages={first} />);
    spy.mockClear();
    const next = [
      ...first,
      makeMsg({ id: 2, seq: 2, content_json: { type: 'assistant', text: 'two' } }),
    ];
    rerender(<TaskChatStream taskId="t-1" messages={next} />);
    expect(spy).toHaveBeenCalled();
  });
});

describe('TaskChatStream — canonical routing (content_json.kind)', () => {
  it('renders assistant_text with agent badge (Claude Code)', () => {
    const messages = [
      makeMsg({
        id: 101,
        seq: 1,
        msg_type: 'assistant',
        content_json: {
          kind: 'assistant_text',
          agentType: 'claude_code',
          text: 'Hi from canonical Claude',
        },
      }),
    ];
    render(<TaskChatStream taskId="t-1" messages={messages} />);
    expect(screen.getByText('Hi from canonical Claude')).toBeInTheDocument();
    expect(screen.getByText('Claude Code')).toBeInTheDocument();
  });

  it('renders tool_call with tool name + badge', () => {
    const messages = [
      makeMsg({
        id: 102,
        seq: 1,
        msg_type: 'tool_use',
        content_json: {
          kind: 'tool_call',
          agentType: 'claude_code',
          name: 'Read',
          input: { file_path: '/x' },
        },
      }),
    ];
    render(<TaskChatStream taskId="t-1" messages={messages} />);
    expect(screen.getByText('tool: Read')).toBeInTheDocument();
  });

  it('renders tool_result with joined text body', () => {
    const messages = [
      makeMsg({
        id: 103,
        seq: 1,
        msg_type: 'tool_result',
        content_json: {
          kind: 'tool_result',
          agentType: 'claude_code',
          text: 'file contents here',
        },
      }),
    ];
    render(<TaskChatStream taskId="t-1" messages={messages} />);
    expect(screen.getByText(/file contents here/)).toBeInTheDocument();
    expect(screen.getByText(/tool result/i)).toBeInTheDocument();
  });

  it('renders system_info centered with subtype label', () => {
    const messages = [
      makeMsg({
        id: 104,
        seq: 1,
        msg_type: 'system',
        content_json: {
          kind: 'system_info',
          agentType: 'claude_code',
          subtype: 'init',
        },
      }),
    ];
    render(<TaskChatStream taskId="t-1" messages={messages} />);
    expect(screen.getByText(/system . init/)).toBeInTheDocument();
  });

  it('renders final_answer with metrics and Cursor badge', () => {
    const messages = [
      makeMsg({
        id: 105,
        seq: 1,
        msg_type: 'result',
        content_json: {
          kind: 'final_answer',
          agentType: 'cursor',
          text: 'Patch applied',
          subtype: 'success',
          metrics: { durationMs: 4500, costUsd: 0.01 },
        },
      }),
    ];
    render(<TaskChatStream taskId="t-1" messages={messages} />);
    expect(screen.getByText('Patch applied')).toBeInTheDocument();
    expect(screen.getByText(/result . success/)).toBeInTheDocument();
    expect(screen.getByText('Cursor')).toBeInTheDocument();
    expect(screen.getByText(/4\.5s/)).toBeInTheDocument();
  });

  it('renders raw canonical frame as JSON without crashing', () => {
    const messages = [
      makeMsg({
        id: 106,
        seq: 1,
        msg_type: 'system',
        content_json: {
          kind: 'raw',
          agentType: 'claude_code',
          raw: { some: 'payload', n: 7 },
        },
      }),
    ];
    render(<TaskChatStream taskId="t-1" messages={messages} />);
    // safeStringify serializes the `raw` payload.
    expect(screen.getByText(/"payload"/)).toBeInTheDocument();
  });
});

describe('TaskChatStream — legacy fallback (rows without content_json.kind)', () => {
  // This is the regression guard for FU-T8-UI-CHAT-RAW-JSON: rows written by
  // the pre-iteration daemon (no .kind) must still render the real answer
  // without leaking SDK metadata (num_turns / modelUsage / session_id).
  it('renders a result bubble from legacy SDK shape and does NOT leak raw JSON keys', () => {
    const messages = [
      makeMsg({
        id: 201,
        seq: 1,
        msg_type: 'result',
        content_json: {
          type: 'result',
          subtype: 'success',
          is_error: false,
          num_turns: 4,
          session_id: 'sess-123',
          duration_ms: 32296,
          total_cost_usd: 0.19042395,
          result: 'Final answer body from the model.',
          modelUsage: { 'MiniMax-M2.7-highspeed': { costUSD: 0.19042395 } },
        } as any,
      }),
    ];
    render(<TaskChatStream taskId="t-1" messages={messages} />);
    expect(screen.getByText('Final answer body from the model.')).toBeInTheDocument();
    expect(screen.queryByText(/"num_turns"/)).toBeNull();
    expect(screen.queryByText(/modelUsage/)).toBeNull();
    expect(screen.queryByText(/session_id/)).toBeNull();
  });

  it('renders a legacy assistant bubble (SDK wire shape) via fallback', () => {
    const messages = [
      makeMsg({
        id: 202,
        seq: 1,
        msg_type: 'assistant',
        content_json: {
          type: 'assistant',
          message: { content: [{ type: 'text', text: 'Hello there' }] },
        },
      }),
    ];
    render(<TaskChatStream taskId="t-1" messages={messages} />);
    expect(screen.getByText('Hello there')).toBeInTheDocument();
  });

  it('renders a legacy tool_result bubble (SDK wire shape) via fallback', () => {
    const messages = [
      makeMsg({
        id: 203,
        seq: 1,
        msg_type: 'tool_result',
        content_json: {
          type: 'user',
          message: {
            content: [
              {
                type: 'tool_result',
                tool_use_id: 'tu-1',
                content: [{ type: 'text', text: 'legacy file contents' }],
              },
            ],
          },
        } as any,
      }),
    ];
    render(<TaskChatStream taskId="t-1" messages={messages} />);
    expect(screen.getByText(/legacy file contents/)).toBeInTheDocument();
  });
});
