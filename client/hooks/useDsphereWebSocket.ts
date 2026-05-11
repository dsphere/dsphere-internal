/**
 * useDsphereWebSocket — subscribe to the V3 Agent Orchestrator event stream.
 *
 * Server contract (see server/modules/dsphere_cli/orchestrator/dspherecli.orchestrator.ws.js):
 *   - Endpoint: /ws/dsphere (same origin unless VITE_WS_BASE_URL overrides)
 *   - Auth: session cookie (same one the REST stack uses). The hub enforces
 *     tenant scoping on subscribe_all fan-out from the authenticated session
 *     — the client-supplied tenantId is only honoured in dev (auth disabled).
 *   - Client → server: { type: 'subscribe', taskId } |
 *                      { type: 'unsubscribe', taskId } |
 *                      { type: 'subscribe_all', tenantId? }
 *   - Server → client: WsTaskEvent envelopes (task.status_changed /
 *                      task.agent.message / task.preparing.progress) or
 *                      a terminal { type: 'error', code } frame.
 *   - The hub pings every 30s; the browser WebSocket API auto-pongs, so the
 *     client does NOT need a keepalive timer.
 *
 * Reconnect strategy:
 *   - Exponential backoff 1s → 2s → 4s → … capped at 30s (and at 6 attempts
 *     so a 401 / misconfigured env doesn't spin forever). Reset on OPEN.
 *   - Subscriptions are replayed after each successful reconnect so the
 *     caller never has to re-subscribe explicitly.
 *
 * Default event handling:
 *   - If `onEvent` is omitted, React Query caches are invalidated on a
 *     narrow set of keys that match the Task 7/8 hook plan:
 *       ['agenticorchestrator', 'tasks']                  — list page
 *       ['agenticorchestrator', 'task', taskId]           — detail header
 *       ['agenticorchestrator', 'task', taskId, 'messages']
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type {
  WsClientMessage,
  WsErrorFrame,
  WsInboundFrame,
  WsTaskEvent,
} from '../components/agenticorchestrator/types';

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export type DsphereWsStatus = 'idle' | 'connecting' | 'open' | 'closed' | 'error';

export interface UseDsphereWebSocketOptions {
  /**
   * Subscribe to specific task event streams. The hook diffs old vs new on
   * every render; adding taskIds sends `subscribe`, removing sends
   * `unsubscribe`. Array identity changes are ignored — only the set of
   * string values matters.
   */
  taskIds?: string[];
  /**
   * Subscribe to every event for the current tenant (task list page). Sent
   * as `{ type: 'subscribe_all', tenantId }`. The server ignores the
   * client-supplied tenantId whenever auth is active; it is still sent so
   * that dev/integration runs without a cookie keep working.
   */
  subscribeAll?: boolean;
  /** Auth tenantId — forwarded on subscribe_all for dev parity. */
  tenantId?: string | null;
  /** Custom event handler. Replaces the default React Query invalidation. */
  onEvent?: (event: WsTaskEvent) => void;
  /** Notified when the server sends a top-level `{ type: 'error', code }`. */
  onError?: (frame: WsErrorFrame) => void;
  /**
   * Disable entirely (tests, SSR, or pages that don't need the stream).
   * When false the hook reports `status: 'idle'` and does no network work.
   */
  enabled?: boolean;
}

export interface UseDsphereWebSocketResult {
  status: DsphereWsStatus;
  /** Number of reconnect attempts since the last successful OPEN. */
  reconnectAttempt: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const BASE_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 30_000;
/**
 * Cap reconnect attempts per-failure so a misconfigured env (401, wrong
 * origin) doesn't loop forever. Once exhausted we surface `status: 'error'`
 * and stop — the caller can re-mount to retry.
 */
const MAX_RECONNECT_ATTEMPTS = 6;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Build the /ws/dsphere URL. Dev environments where the Vite dev server
 * (client) and the API server run on different ports can override via
 * `VITE_WS_BASE_URL` (e.g. `ws://localhost:8443`); otherwise the hook
 * assumes same-origin, which matches the `/api` default in base.ts.
 */
function resolveWsUrl(): string {
  const envBase = String(
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_WS_BASE_URL) || '',
  ).trim();
  if (envBase) return `${envBase.replace(/\/$/, '')}/ws/dsphere`;

  if (typeof window === 'undefined') {
    // SSR / jsdom without window.location — callers should set enabled:false.
    return '';
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/dsphere`;
}

function backoffDelay(attempt: number): number {
  // attempt=0 → 1s, attempt=1 → 2s, attempt=2 → 4s, capped.
  return Math.min(BASE_BACKOFF_MS * 2 ** attempt, MAX_BACKOFF_MS);
}

function isTaskEvent(frame: WsInboundFrame): frame is WsTaskEvent {
  return (
    frame.type === 'task.status_changed' ||
    frame.type === 'task.agent.message' ||
    frame.type === 'task.preparing.progress'
  );
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useDsphereWebSocket(
  options: UseDsphereWebSocketOptions = {},
): UseDsphereWebSocketResult {
  const {
    taskIds = [],
    subscribeAll = false,
    tenantId = null,
    onEvent,
    onError,
    enabled = true,
  } = options;

  const queryClient = useQueryClient();

  const [status, setStatus] = useState<DsphereWsStatus>('idle');
  const [reconnectAttempt, setReconnectAttempt] = useState(0);

  // Stable handler refs so the connect loop doesn't depend on caller identity.
  const onEventRef = useRef<UseDsphereWebSocketOptions['onEvent']>(onEvent);
  const onErrorRef = useRef<UseDsphereWebSocketOptions['onError']>(onError);
  useEffect(() => { onEventRef.current = onEvent; }, [onEvent]);
  useEffect(() => { onErrorRef.current = onError; }, [onError]);

  /**
   * Current subscription set, memoised so that a new array reference with
   * identical contents does not retrigger the subscription effect. Keyed on
   * a deterministic content signature (sorted + joined) so a fresh array
   * with the same ids re-uses the previous memo result — no render-phase
   * ref mutation required.
   */
  const taskIdsKey = useMemo(
    () => (taskIds ? [...taskIds].sort().join('|') : ''),
    [taskIds],
  );
   
  const effectiveTaskIds = useMemo(
    () => (taskIds ? [...taskIds].sort() : []),
    [taskIdsKey],
  );

  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptRef = useRef(0);
  const pendingRef = useRef<WsClientMessage[]>([]);
  const activeSubsRef = useRef<Set<string>>(new Set());
  const activeSubscribeAllRef = useRef<boolean>(false);
  const manuallyClosedRef = useRef<boolean>(false);

  // Default onEvent — React Query invalidation on relevant keys.
  const defaultOnEvent = useCallback((ev: WsTaskEvent) => {
    if (ev.type === 'task.status_changed') {
      queryClient.invalidateQueries({ queryKey: ['agenticorchestrator', 'tasks'] });
      queryClient.invalidateQueries({ queryKey: ['agenticorchestrator', 'task', ev.taskId] });
    } else if (ev.type === 'task.agent.message') {
      queryClient.invalidateQueries({ queryKey: ['agenticorchestrator', 'task', ev.taskId, 'messages'] });
    }
    // task.preparing.progress currently only drives transient UI; no cache
    // invalidation is needed. SP2 may add a dedicated query key.
  }, [queryClient]);

  const sendOrBuffer = useCallback((msg: WsClientMessage) => {
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try { ws.send(JSON.stringify(msg)); } catch { /* next reconnect will replay */ }
    } else {
      pendingRef.current.push(msg);
    }
  }, []);

  const flushPending = useCallback(() => {
    const ws = socketRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const queue = pendingRef.current;
    pendingRef.current = [];
    for (const msg of queue) {
      try { ws.send(JSON.stringify(msg)); } catch { pendingRef.current.push(msg); }
    }
  }, []);

  /**
   * Connect (or reconnect) to the hub. Only one socket is in flight at a
   * time — the cleanup function closes the previous socket before opening
   * a new one.
   */
  const connect = useCallback(() => {
    if (!enabled) return;
    const url = resolveWsUrl();
    if (!url) return;

    setStatus('connecting');
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      setStatus('error');
      return;
    }
    socketRef.current = ws;

    ws.onopen = () => {
      setStatus('open');
      attemptRef.current = 0;
      setReconnectAttempt(0);

      // Drop any frames buffered during CONNECTING — they are subscribes
      // that will be re-sent below via the activeSubs/activeSubscribeAll
      // replay path. Without this clear, `flushPending()` at the end would
      // emit a duplicate subscribe frame for every taskId on first connect.
      pendingRef.current = [];

      // Replay current subscription state after (re)connect.
      if (activeSubscribeAllRef.current) {
        const payload: WsClientMessage = { type: 'subscribe_all' };
        if (tenantId) payload.tenantId = tenantId;
        sendOrBuffer(payload);
      }
      for (const id of activeSubsRef.current) {
        sendOrBuffer({ type: 'subscribe', taskId: id });
      }
      flushPending();
    };

    ws.onmessage = (ev) => {
      let frame: WsInboundFrame;
      try {
        frame = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (!frame || typeof (frame as { type?: unknown }).type !== 'string') return;

      if (frame.type === 'error') {
        onErrorRef.current?.(frame as WsErrorFrame);
        return;
      }
      if (isTaskEvent(frame)) {
        const handler = onEventRef.current;
        if (handler) handler(frame);
        else defaultOnEvent(frame);
      }
    };

    ws.onerror = () => {
      // `onclose` will run next and drive the reconnect; just mark state.
      setStatus('error');
    };

    ws.onclose = () => {
      socketRef.current = null;
      if (manuallyClosedRef.current) {
        setStatus('closed');
        return;
      }
      if (attemptRef.current >= MAX_RECONNECT_ATTEMPTS) {
        setStatus('error');
        return;
      }
      const delay = backoffDelay(attemptRef.current);
      attemptRef.current += 1;
      setReconnectAttempt(attemptRef.current);
      setStatus('closed');
      reconnectTimerRef.current = setTimeout(() => {
        reconnectTimerRef.current = null;
        connect();
      }, delay);
    };
  }, [enabled, tenantId, sendOrBuffer, flushPending, defaultOnEvent]);

  // Primary lifecycle: open socket on mount / enabled flip; close on unmount.
  useEffect(() => {
    if (!enabled) {
      setStatus('idle');
      return;
    }
    manuallyClosedRef.current = false;
    attemptRef.current = 0;
    setReconnectAttempt(0);
    connect();
    return () => {
      manuallyClosedRef.current = true;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      const ws = socketRef.current;
      socketRef.current = null;
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        try { ws.close(1000, 'client unmount'); } catch { /* ignore */ }
      }
      pendingRef.current = [];
      // Clear tracked subscriptions — a fresh mount starts clean.
      activeSubsRef.current = new Set();
      activeSubscribeAllRef.current = false;
    };
  }, [enabled, connect]);

  // subscribe_all lifecycle — send / revoke without reconnecting.
  useEffect(() => {
    if (!enabled) return;
    const prev = activeSubscribeAllRef.current;
    if (subscribeAll && !prev) {
      activeSubscribeAllRef.current = true;
      const payload: WsClientMessage = { type: 'subscribe_all' };
      if (tenantId) payload.tenantId = tenantId;
      sendOrBuffer(payload);
    } else if (!subscribeAll && prev) {
      activeSubscribeAllRef.current = false;
      // The server has no first-class unsubscribe_all; closing the socket
      // is the only way to revoke. For now we stop replaying on reconnect
      // and rely on the caller unmounting if full revocation is needed.
    }
  }, [enabled, subscribeAll, tenantId, sendOrBuffer]);

  // Per-task subscribe diff — runs whenever the underlying set changes.
  useEffect(() => {
    if (!enabled) return;
    const current = activeSubsRef.current;
    const next = new Set(effectiveTaskIds);
    for (const id of next) {
      if (!current.has(id)) sendOrBuffer({ type: 'subscribe', taskId: id });
    }
    for (const id of current) {
      if (!next.has(id)) sendOrBuffer({ type: 'unsubscribe', taskId: id });
    }
    activeSubsRef.current = next;
  }, [enabled, effectiveTaskIds, sendOrBuffer]);

  return { status, reconnectAttempt };
}
