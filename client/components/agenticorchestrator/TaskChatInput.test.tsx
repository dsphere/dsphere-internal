import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

const mockShowNotification = jest.fn();
const mockSendFollowUp = jest.fn();

jest.mock('../uicontrols', () => ({
  __esModule: true,
  UiButton: (props: any) => <button {...props} />,
}));

jest.mock('../../contexts/useNotification', () => ({
  useNotification: () => ({ showNotification: mockShowNotification }),
}));

jest.mock('../../services/api', () => ({
  api: {
    dsphereOrchestrator: {
      sendFollowUp: (...args: any[]) => mockSendFollowUp(...args),
    },
  },
}));

jest.mock('../../contexts/useLanguage', () => {
  const { translations } = require('../../utils/translations');
  const t = (k: string) => String((translations.en as Record<string, string>)[k] ?? k);
  return {
    useLanguage: () => ({ t }),
  };
});

import TaskChatInput from './TaskChatInput';

describe('TaskChatInput', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('disables the textarea and send button when disabled=true', () => {
    render(<TaskChatInput taskId="t-1" disabled={true} statusLabel="archived" />);
    const textarea = screen.getByPlaceholderText(/task is archived/i);
    expect(textarea).toBeDisabled();
    const button = screen.getByRole('button');
    expect(button).toBeDisabled();
  });

  it('submits on Ctrl+Enter when there is non-empty text', async () => {
    mockSendFollowUp.mockResolvedValueOnce({ ok: true, run_id: 'r-x' });
    render(<TaskChatInput taskId="t-1" />);
    const textarea = screen.getByPlaceholderText(/send a follow-up/i) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'hello' } });
    fireEvent.keyDown(textarea, { key: 'Enter', ctrlKey: true });
    await waitFor(() => {
      expect(mockSendFollowUp).toHaveBeenCalledWith('t-1', 'hello');
    });
  });

  it('submits on Cmd+Enter (metaKey)', async () => {
    mockSendFollowUp.mockResolvedValueOnce({ ok: true, run_id: 'r-x' });
    render(<TaskChatInput taskId="t-2" />);
    const textarea = screen.getByPlaceholderText(/send a follow-up/i) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'followup' } });
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });
    await waitFor(() => {
      expect(mockSendFollowUp).toHaveBeenCalledWith('t-2', 'followup');
    });
  });

  it('does NOT submit when text is whitespace only', async () => {
    render(<TaskChatInput taskId="t-1" />);
    const textarea = screen.getByPlaceholderText(/send a follow-up/i) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '   ' } });
    fireEvent.keyDown(textarea, { key: 'Enter', ctrlKey: true });
    // Wait a microtask tick; nothing should have been called.
    await new Promise((r) => setTimeout(r, 0));
    expect(mockSendFollowUp).not.toHaveBeenCalled();
  });

  it('shows an error notification when submit fails and preserves text', async () => {
    mockSendFollowUp.mockRejectedValueOnce(new Error('server down'));
    render(<TaskChatInput taskId="t-1" />);
    const textarea = screen.getByPlaceholderText(/send a follow-up/i) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'preserve me' } });
    fireEvent.keyDown(textarea, { key: 'Enter', ctrlKey: true });
    await waitFor(() => {
      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.stringContaining('server down'),
        'error',
      );
    });
    // Textarea value should still contain the user-typed text.
    expect((screen.getByPlaceholderText(/send a follow-up/i) as HTMLTextAreaElement).value).toBe(
      'preserve me',
    );
  });

  it('shows queued hint when follow-up is buffered (run_id=null)', async () => {
    mockSendFollowUp.mockResolvedValueOnce({ ok: true, run_id: null });
    render(<TaskChatInput taskId="t-3" />);
    const textarea = screen.getByPlaceholderText(/send a follow-up/i) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'buffered prompt' } });
    fireEvent.keyDown(textarea, { key: 'Enter', ctrlKey: true });
    await waitFor(() => {
      expect(mockSendFollowUp).toHaveBeenCalledWith('t-3', 'buffered prompt');
    });
    expect(mockShowNotification).toHaveBeenCalledWith(
      expect.stringContaining('Follow-up queued'),
      'info',
    );
    expect((screen.getByPlaceholderText(/send a follow-up/i) as HTMLTextAreaElement).value).toBe('');
  });
});
