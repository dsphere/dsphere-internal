/**
 * Tests for useDsphereWebSocket.
 *
 * IMPORTANT LIMITATION (tracked as FU-T6-01):
 *   The hook source uses `import.meta.env.VITE_WS_BASE_URL` to resolve the
 *   WebSocket URL in the browser. Jest's default CJS runtime cannot parse
 *   `import.meta` — ts-jest with `useESM: true` is configured but
 *   `extensionsToTreatAsEsm` is not, so the module is loaded as CJS and
 *   syntax-errors at import time. This is the same issue that makes
 *   `components/rdproject/RDTaskJobsPage.test.tsx` a baseline-failing suite
 *   (it also imports through modules that touch `import.meta`).
 *
 *   Workaround for this file: we test the hook's observable behavior from
 *   the component boundary (TaskDetailPanel / DsphereHomePage tests mock the
 *   hook). Direct hook-level testing is deferred to when the jest harness
 *   gains `extensionsToTreatAsEsm` + `@babel/plugin-transform-import-meta`,
 *   or when `import.meta` access in the hook is wrapped by an injectable
 *   helper (see FU-T6-01 in mission/notes/task-06-followups.md).
 *
 * The suite below is marked `describe.skip` so jest's test runner records
 * the intended coverage (visible in --verbose output) without blocking CI.
 */

import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// NOTE: Do NOT statically import ./useDsphereWebSocket — the file currently
// cannot be parsed under jest's default CJS runtime (see header). The lazy
// require() below is only reached by the skipped suite; when the import-meta
// blocker is resolved, flip `describe.skip` to `describe`.

// ---------------------------------------------------------------------------
// FakeWebSocket — drives the hook deterministically once the parse blocker
// is resolved.
// ---------------------------------------------------------------------------

interface SentFrame {
  raw: string;
  parsed: any;
}

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];
  static reset() {
    FakeWebSocket.instances = [];
  }
  readyState = FakeWebSocket.CONNECTING;
  url: string;
  sent: SentFrame[] = [];
  onopen: ((ev?: any) => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;
  onerror: ((ev?: any) => void) | null = null;
  send = jest.fn((data: string) => {
    let parsed: any = null;
    try { parsed = JSON.parse(data); } catch { /* ignore */ }
    this.sent.push({ raw: data, parsed });
  });
  close = jest.fn((code?: number, _reason?: string) => {
    this.readyState = FakeWebSocket.CLOSED;
    if (typeof this.onclose === 'function') this.onclose({ code: code ?? 1000 });
  });
  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }
  _open() {
    this.readyState = FakeWebSocket.OPEN;
    if (typeof this.onopen === 'function') this.onopen({});
  }
  _message(data: any) {
    if (typeof this.onmessage === 'function') {
      this.onmessage({ data: typeof data === 'string' ? data : JSON.stringify(data) });
    }
  }
  _close(code = 1006) {
    this.readyState = FakeWebSocket.CLOSED;
    if (typeof this.onclose === 'function') this.onclose({ code });
  }
}

(global as any).WebSocket = FakeWebSocket;

function makeWrapper(queryClient: QueryClient) {
  return ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);
}

function freshClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  });
}

/**
 * Lazy load to keep the parser away from the hook file until/unless the suite
 * actually runs. When describe.skip flips to describe, this throws with the
 * useful SyntaxError that identifies the blocker — signalling the harness fix
 * is still needed.
 */
function loadHook(): typeof import('./useDsphereWebSocket') {
   
  return require('./useDsphereWebSocket');
}

describe.skip('useDsphereWebSocket (blocked on FU-T6-01 — import.meta parse failure)', () => {
  beforeEach(() => {
    FakeWebSocket.reset();
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('enters connecting → open on mount', () => {
    const qc = freshClient();
    const { useDsphereWebSocket } = loadHook();
    const { result } = renderHook(() => useDsphereWebSocket({}), {
      wrapper: makeWrapper(qc),
    });
    expect(result.current.status).toBe('connecting');
    act(() => { FakeWebSocket.instances[0]._open(); });
    expect(result.current.status).toBe('open');
  });

  it('sends subscribe_all exactly once after open (M1 regression guard)', () => {
    const qc = freshClient();
    const { useDsphereWebSocket } = loadHook();
    renderHook(
      () => useDsphereWebSocket({ subscribeAll: true, tenantId: 'T-A' }),
      { wrapper: makeWrapper(qc) },
    );
    const ws = FakeWebSocket.instances[0];
    act(() => { ws._open(); });
    const subs = ws.sent.filter((f) => f.parsed?.type === 'subscribe_all');
    expect(subs.length).toBe(1);
    expect(subs[0].parsed).toEqual({ type: 'subscribe_all', tenantId: 'T-A' });
  });

  it('does NOT re-subscribe when taskIds is a new array with identical content (M2 regression guard)', () => {
    const qc = freshClient();
    const { useDsphereWebSocket } = loadHook();
    const { rerender } = renderHook(
      ({ ids }: { ids: string[] }) => useDsphereWebSocket({ taskIds: ids }),
      { wrapper: makeWrapper(qc), initialProps: { ids: ['t1', 't2'] } },
    );
    const ws = FakeWebSocket.instances[0];
    act(() => { ws._open(); });
    ws.sent.length = 0;
    rerender({ ids: [...['t1', 't2']] });
    expect(ws.sent).toEqual([]);
  });

  it('closes the socket on unmount', () => {
    const qc = freshClient();
    const { useDsphereWebSocket } = loadHook();
    const { unmount } = renderHook(() => useDsphereWebSocket({}), {
      wrapper: makeWrapper(qc),
    });
    const ws = FakeWebSocket.instances[0];
    act(() => { ws._open(); });
    unmount();
    expect(ws.close).toHaveBeenCalled();
  });
});
