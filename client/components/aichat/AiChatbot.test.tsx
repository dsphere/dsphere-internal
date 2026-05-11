import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import type { AiChatSession, AiChatHistoryMessage } from '../../services/api/apiClient/apiClientTypes';

jest.mock('../../services/api');
jest.mock('../../contexts/useLanguage');
jest.mock('../../services/aiChatTelemetry', () => ({
    initAiChatTelemetry: jest.fn(),
    trackChatRequestStart: jest.fn(() => Date.now()),
    trackFirstFeedback: jest.fn(),
    trackFinalAnswer: jest.fn(),
    trackSuggestionRender: jest.fn(),
    trackChatError: jest.fn(),
    trackAutocompleteEvent: jest.fn(),
    trackPanelOpen: jest.fn(),
    trackPanelClose: jest.fn(),
    trackHistoryOpen: jest.fn(),
    trackHistoryClose: jest.fn(),
    trackSessionSwitch: jest.fn(),
    trackSessionDelete: jest.fn(),
    trackResendAttempt: jest.fn(),
    trackStopGenerating: jest.fn(),
    trackNewChat: jest.fn(),
    trackRetryAttempt: jest.fn(),
}));

jest.mock('lucide-react', () => ({
    Send: () => <div data-testid="send-icon" />,
    Bot: () => <div data-testid="bot-icon" />,
    User: () => <div data-testid="user-icon" />,
    RefreshCw: () => <div data-testid="refresh-icon" />,
    Loader2: () => <div data-testid="loader-icon" />,
    Sparkles: () => <div data-testid="sparkles-icon" />,
    Eye: () => <div data-testid="eye-icon" />,
    ChevronDown: () => <div data-testid="chevron-down-icon" />,
    X: () => <div data-testid="x-icon" />,
    Minimize2: () => <div data-testid="minimize-icon" />,
    Paperclip: () => <div data-testid="paperclip-icon" />,
    Mic: () => <div data-testid="mic-icon" />,
    FileText: () => <div data-testid="filetext-icon" />,
    Terminal: () => <div data-testid="terminal-icon" />,
    Search: () => <div data-testid="search-icon" />,
    Copy: () => <div data-testid="copy-icon" />,
    RotateCcw: () => <div data-testid="rotateccw-icon" />,
    Maximize2: () => <div data-testid="maximize-icon" />,
    History: () => <div data-testid="history-icon" />,
    Trash2: () => <div data-testid="trash-icon" />,
}));

jest.mock('./AiChatbotMessageBubble', () => ({
    __esModule: true,
    default: ({ message }: { message: { role: string; content: string } }) => (
        <div data-testid={`message-${message.role}`}>{message.content}</div>
    ),
}));

jest.mock('@/components/uicontrols', () => ({
    HiddenFileInput: () => null,
    UiButton: ({ children, onClick, ...props }: any) => (
        <button onClick={onClick} {...props}>
            {children}
        </button>
    ),
}));

jest.mock('@/components/uicontrols/LLMCombox', () => ({
    LLMLogo: () => <div data-testid="llm-logo" />,
}));

import AiChatbot from './AiChatbot';

// Mock scrollIntoView for JSDOM
beforeAll(() => {
    Element.prototype.scrollIntoView = jest.fn();
});

describe('AiChatbot History Management', () => {
    const mockSessions: AiChatSession[] = [
        { session_id: 'session-1', created_at: '2026-05-01T10:00:00Z', updated_at: '2026-05-01T11:00:00Z', message_count: 5 },
        { session_id: 'session-2', created_at: '2026-05-02T09:00:00Z', updated_at: '2026-05-02T10:00:00Z', message_count: 3 },
        { session_id: 'session-3', created_at: '2026-05-03T08:00:00Z', updated_at: '2026-05-03T09:00:00Z', message_count: 8 },
    ];

    const mockHistoryMessages: AiChatHistoryMessage[] = [
        { role: 'user', content: 'Hello', provider: 'deepseek', created_at: '2026-05-01T10:00:00Z' },
        { role: 'assistant', content: 'Hi there!', provider: 'deepseek', created_at: '2026-05-01T10:00:05Z' },
    ];

    const mockModels = [
        { provider: 'deepseek', model_name: 'deepseek-chat', is_active: true, hasKey: true },
    ];

    beforeEach(() => {
        (useLanguage as jest.Mock).mockReturnValue({
            t: (key: string) => key,
            language: 'en',
        });
        (api.getAiConfigs as jest.Mock).mockResolvedValue(mockModels);
        (api.getChatSessions as jest.Mock).mockResolvedValue(mockSessions);
        (api.getChatHistory as jest.Mock).mockResolvedValue(mockHistoryMessages);
        (api.terminateAiChatSession as jest.Mock).mockResolvedValue({
            terminated: true,
            sessionId: 'session-1',
            deletedHistoryCount: 5,
            deletedAttachmentCount: 0,
        });
        (api.getAiChatSuggestions as jest.Mock).mockResolvedValue({ suggestions: [] });

        Object.defineProperty(window, 'localStorage', {
            value: {
                getItem: jest.fn(() => null),
                setItem: jest.fn(),
                removeItem: jest.fn(),
            },
            writable: true,
        });
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    const openHistoryPanel = async () => {
        // Phase 1: History button is now prominent in header (not in More menu)
        const historyButton = screen.getByLabelText('ai.history.toggle');
        fireEvent.click(historyButton);
    };

    test('renders session list from API when history panel is opened', async () => {
        render(<AiChatbot />);

        await waitFor(() => {
            expect(api.getAiConfigs).toHaveBeenCalled();
        });

        await openHistoryPanel();

        await waitFor(() => {
            expect(api.getChatSessions).toHaveBeenCalled();
        });

        await waitFor(() => {
            expect(screen.getByText('ai.history.title')).toBeInTheDocument();
        });

        expect(screen.getByText('5 ai.history.messages')).toBeInTheDocument();
        expect(screen.getByText('3 ai.history.messages')).toBeInTheDocument();
        expect(screen.getByText('8 ai.history.messages')).toBeInTheDocument();
    });

    test('clicking a session loads its history', async () => {
        render(<AiChatbot />);

        await waitFor(() => {
            expect(api.getAiConfigs).toHaveBeenCalled();
        });

        await openHistoryPanel();

        await waitFor(() => {
            expect(api.getChatSessions).toHaveBeenCalled();
        });

        const sessionButtons = screen.getAllByRole('option');
        expect(sessionButtons.length).toBe(3);

        // Click the session load button (not the delete button)
        const sessionLoadButtons = within(sessionButtons[0]).getAllByRole('button');
        const loadButton = sessionLoadButtons.find(btn => !btn.getAttribute('title')?.includes('delete'));
        fireEvent.click(loadButton!);

        await waitFor(() => {
            expect(api.getChatHistory).toHaveBeenCalledWith('session-1');
        });

        expect(window.localStorage.setItem).toHaveBeenCalledWith(
            'dsphere_ai_last_session',
            'session-1'
        );
    });

    test('terminating a session removes it from the list and refreshes', async () => {
        render(<AiChatbot />);

        await waitFor(() => {
            expect(api.getAiConfigs).toHaveBeenCalled();
        });

        await openHistoryPanel();

        await waitFor(() => {
            expect(api.getChatSessions).toHaveBeenCalled();
        });

        const deleteButtons = screen.getAllByTitle('ai.history.delete');
        expect(deleteButtons.length).toBe(3);

        (api.getChatSessions as jest.Mock).mockResolvedValueOnce(
            mockSessions.filter(s => s.session_id !== 'session-1')
        );

        fireEvent.click(deleteButtons[0]);

        await waitFor(() => {
            expect(api.terminateAiChatSession).toHaveBeenCalledWith('session-1');
        });

        await waitFor(() => {
            expect(api.getChatSessions).toHaveBeenCalledTimes(2);
        });
    });

    test('shows empty state when no sessions exist', async () => {
        (api.getChatSessions as jest.Mock).mockResolvedValueOnce([]);

        render(<AiChatbot />);

        await waitFor(() => {
            expect(api.getAiConfigs).toHaveBeenCalled();
        });

        await openHistoryPanel();

        await waitFor(() => {
            expect(api.getChatSessions).toHaveBeenCalled();
        });

        expect(screen.getByText('ai.history.empty')).toBeInTheDocument();
    });

    test('shows error state and retry button when fetch fails', async () => {
        (api.getChatSessions as jest.Mock).mockRejectedValueOnce(new Error('Network error'));

        render(<AiChatbot />);

        await waitFor(() => {
            expect(api.getAiConfigs).toHaveBeenCalled();
        });

        await openHistoryPanel();

        await waitFor(() => {
            expect(screen.getByText('ai.history.fetchError')).toBeInTheDocument();
        });

        const retryButton = screen.getByText('ai.history.retry');
        expect(retryButton).toBeInTheDocument();

        (api.getChatSessions as jest.Mock).mockResolvedValueOnce(mockSessions);

        fireEvent.click(retryButton);

        await waitFor(() => {
            expect(api.getChatSessions).toHaveBeenCalledTimes(2);
        });
    });

    test('active session is highlighted in the list', async () => {
        (window.localStorage.getItem as jest.Mock).mockImplementation((key: string) => {
            if (key === 'dsphere_ai_last_session') return 'session-2';
            return null;
        });

        render(<AiChatbot />);

        await waitFor(() => {
            expect(api.getAiConfigs).toHaveBeenCalled();
        });

        await openHistoryPanel();

        await waitFor(() => {
            expect(api.getChatSessions).toHaveBeenCalled();
        });

        const sessionItems = screen.getAllByRole('option');
        const activeItem = sessionItems.find(item => item.getAttribute('aria-selected') === 'true');
        expect(activeItem).toBeTruthy();
    });

    test('closing history panel hides the session list', async () => {
        render(<AiChatbot />);

        await waitFor(() => {
            expect(api.getAiConfigs).toHaveBeenCalled();
        });

        await openHistoryPanel();

        await waitFor(() => {
            expect(screen.getByText('ai.history.title')).toBeInTheDocument();
        });

        const closeButton = screen.getByLabelText('ai.history.close');
        fireEvent.click(closeButton);

        await waitFor(() => {
            expect(screen.queryByText('ai.history.title')).not.toBeInTheDocument();
        });
    });
});
