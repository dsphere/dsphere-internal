export interface ChatAttachmentMeta {
    id: number;
    ossObjectKey: string;
    originalFileName: string;
    mimeType: string;
}

export interface MessageContentJson {
    userText?: string;
    attachmentIds?: number[];
    attachments?: ChatAttachmentMeta[];
}

export interface Message {
    role: 'user' | 'assistant';
    content: string;
    contentJson?: MessageContentJson;
    cliRelayClientRequestId?: string;
    durationMs?: number;
    modelName?: string;
    timestamp?: number;
    cliRelayMessageKind?: 'placeholder' | 'event' | 'final';
}

export interface AiChatResponse {
    content?: string;
    provider?: string;
    modelName?: string;
    toolCallCount?: number;
}

export interface Suggestion {
    id: number;
    text: string;
    module: string;
    weight: number;
}

export interface SuggestionCache {
    suggestions: Suggestion[];
    fetchedAt: number;
    language: string;
}

export interface AiModelConfig {
    key: string;
    provider: string;
    modelName: string;
    isActive: boolean;
    hasKey: boolean;
}

export interface InFlightMessage {
    toolProgress: string[];
    isStreaming: boolean;
}

export interface AiChatbotProps {
    onClose?: () => void;
    onCollapsePanel?: () => void;
    onExpand?: () => void;
    variant?: 'floating' | 'docked';
    onDragStart?: (e: React.MouseEvent) => void;
    prefillRequest?: { text: string; token: number } | null;
}
