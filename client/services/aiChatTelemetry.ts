/**
 * AI Chat Telemetry Service
 * Tracks UX metrics for the AI assistant to measure optimization impact.
 * Phase 0 of AI Assistant UX Optimization Plan.
 */

export interface AiChatMetricEvent {
  eventType: string;
  sessionId?: string;
  durationMs?: number;
  errorCategory?: string;
  modelProvider?: string;
  metadata?: Record<string, unknown>;
  timestamp: number;
}

export type AiChatErrorCategory =
  | 'PROVIDER_UNREACHABLE'
  | 'FORBIDDEN'
  | 'DLP_BLOCKED'
  | 'VALIDATION_ERROR'
  | 'QUOTA_EXCEEDED'
  | 'TIMEOUT'
  | 'UNKNOWN';

const EVENT_QUEUE: AiChatMetricEvent[] = [];
const MAX_QUEUE_SIZE = 100;
const FLUSH_INTERVAL_MS = 30000;

let flushTimer: ReturnType<typeof setInterval> | null = null;

function normalizeErrorCategory(error: unknown): AiChatErrorCategory {
  if (!error) return 'UNKNOWN';
  
  const errorObj = error as { code?: string; message?: string; status?: number };
  const code = String(errorObj.code || '').toUpperCase();
  const message = String(errorObj.message || '').toLowerCase();
  const status = errorObj.status;

  if (code === 'DLP_BLOCKED' || message.includes('dlp')) return 'DLP_BLOCKED';
  if (code === 'FORBIDDEN' || status === 403) return 'FORBIDDEN';
  if (code === 'AI_PROVIDER_UNREACHABLE' || status === 502 || message.includes('unreachable')) return 'PROVIDER_UNREACHABLE';
  if (code === 'STORAGE_QUOTA_EXCEEDED' || message.includes('quota')) return 'QUOTA_EXCEEDED';
  if (code === 'VALIDATION_ERROR' || status === 400) return 'VALIDATION_ERROR';
  if (message.includes('timeout') || code === 'TIMEOUT') return 'TIMEOUT';
  
  return 'UNKNOWN';
}

function enqueueEvent(event: AiChatMetricEvent): void {
  EVENT_QUEUE.push(event);
  if (EVENT_QUEUE.length > MAX_QUEUE_SIZE) {
    EVENT_QUEUE.shift();
  }
}

async function flushEvents(): Promise<void> {
  if (EVENT_QUEUE.length === 0) return;
  
  const batch = EVENT_QUEUE.splice(0, EVENT_QUEUE.length);
  try {
    await fetch('/api/ai/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: batch }),
    });
  } catch (e) {
    console.debug('[aiChatTelemetry] flush failed, re-queuing', e);
    batch.forEach(ev => enqueueEvent(ev));
  }
}

export function initAiChatTelemetry(): void {
  if (flushTimer) return;
  flushTimer = setInterval(() => void flushEvents(), FLUSH_INTERVAL_MS);
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', () => void flushEvents());
  }
}

export function trackAiChatEvent(
  eventType: string,
  data?: Partial<Omit<AiChatMetricEvent, 'eventType' | 'timestamp'>>
): void {
  enqueueEvent({
    eventType,
    timestamp: Date.now(),
    ...data,
  });
}

export function trackChatRequestStart(sessionId: string, modelProvider?: string): number {
  const startTime = Date.now();
  trackAiChatEvent('chat_request_start', { sessionId, modelProvider });
  return startTime;
}

export function trackFirstFeedback(sessionId: string, startTime: number): void {
  const durationMs = Date.now() - startTime;
  trackAiChatEvent('first_visible_feedback', { sessionId, durationMs });
}

export function trackFinalAnswer(sessionId: string, startTime: number, modelProvider?: string): void {
  const durationMs = Date.now() - startTime;
  trackAiChatEvent('final_answer_received', { sessionId, durationMs, modelProvider });
}

export function trackSuggestionRender(sessionId: string | null, startTime: number, count: number): void {
  const durationMs = Date.now() - startTime;
  trackAiChatEvent('suggestion_render', { sessionId: sessionId || undefined, durationMs, metadata: { count } });
}

export function trackChatError(
  sessionId: string,
  error: unknown,
  wasRetry: boolean = false
): void {
  const errorCategory = normalizeErrorCategory(error);
  trackAiChatEvent('chat_error', {
    sessionId,
    errorCategory,
    metadata: { wasRetry, rawMessage: String((error as Error)?.message || '').slice(0, 200) },
  });
}

export function trackRetryAttempt(sessionId: string, success: boolean): void {
  trackAiChatEvent('chat_retry', { sessionId, metadata: { success } });
}

export function trackAutocompleteEvent(
  eventType: 'shown' | 'accepted' | 'dismissed' | 'sent_after_accept',
  sessionId?: string,
  metadata?: Record<string, unknown>
): void {
  trackAiChatEvent(`autocomplete_${eventType}`, { sessionId, metadata });
}

export function trackPanelOpen(sessionId?: string, source?: 'bubble' | 'hotkey' | 'prefill'): void {
  trackAiChatEvent('panel_open', { sessionId, metadata: { source } });
}

export function trackPanelClose(sessionId?: string, method?: 'button' | 'escape' | 'backdrop'): void {
  trackAiChatEvent('panel_close', { sessionId, metadata: { method } });
}

export function trackHistoryOpen(sessionId?: string): void {
  trackAiChatEvent('history_panel_open', { sessionId });
}

export function trackHistoryClose(sessionId?: string): void {
  trackAiChatEvent('history_panel_close', { sessionId });
}

export function trackSessionSwitch(fromSessionId?: string, toSessionId?: string): void {
  trackAiChatEvent('session_switch', {
    sessionId: toSessionId,
    metadata: { fromSessionId, toSessionId },
  });
}

export function trackSessionDelete(sessionId: string, wasActive: boolean): void {
  trackAiChatEvent('session_delete', { sessionId, metadata: { wasActive } });
}

export function trackResendAttempt(sessionId: string, method: 'one_click' | 'edit_then_send'): void {
  trackAiChatEvent('resend_attempt', { sessionId, metadata: { method } });
}

export function trackStopGenerating(sessionId?: string): void {
  trackAiChatEvent('stop_generating', { sessionId });
}

export function trackNewChat(previousSessionId?: string): void {
  trackAiChatEvent('new_chat', { metadata: { previousSessionId } });
}

export { flushEvents as forceFlushTelemetry };
