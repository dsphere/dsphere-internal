// @jest-environment jsdom
import { describe, test, expect } from '@jest/globals';
import { collapseAssistantStream } from '../taskChatCollapse';
import type { OrchestratorTaskMessage } from '../types';

describe('collapseAssistantStream', () => {
  test('empty / non-array input returns empty array', () => {
    expect(collapseAssistantStream([])).toEqual([]);
    expect(collapseAssistantStream(null as unknown as OrchestratorTaskMessage[])).toEqual([]);
    expect(collapseAssistantStream(undefined as unknown as OrchestratorTaskMessage[])).toEqual([]);
    expect(collapseAssistantStream('nope' as unknown as OrchestratorTaskMessage[])).toEqual([]);
  });

  test('merges empty + full assistant_text frames sharing raw.message.id', () => {
    const mid = '0637c2e4bf36464dbf358d50ce419067';
    const empty = makeMsg({
      id: 1118, seq: 12, msg_type: 'assistant',
      content_json: {
        kind: 'assistant_text', text: '',
        raw: { type: 'assistant', uuid: 'u1', message: { id: mid } },
      },
    });
    const full = makeMsg({
      id: 1119, seq: 13, msg_type: 'assistant',
      content_json: {
        kind: 'assistant_text', text: '你好！我是 Claude',
        raw: { type: 'assistant', uuid: 'u2', message: { id: mid } },
      },
    });
    const out = collapseAssistantStream([empty, full]);
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe(1119);
    expect(out[0].seq).toBe(13);
    expect(out[0].content_json.text).toBe('你好！我是 Claude');
  });

  test('drops final_answer whose text matches preceding assistant_text and merges its metrics', () => {
    const mid = '0637c2e4bf36464dbf358d50ce419067';
    const full = makeMsg({
      id: 1119, seq: 13, msg_type: 'assistant',
      content_json: {
        kind: 'assistant_text', text: '你好！我是 Claude',
        raw: { type: 'assistant', uuid: 'u2', message: { id: mid } },
      },
    });
    const finalAns = makeMsg({
      id: 1120, seq: 14, msg_type: 'result',
      content_json: {
        kind: 'final_answer', text: '你好！我是 Claude',
        metrics: { durationMs: 1234, costUsd: 0.0042 },
        raw: { type: 'result' },
      },
    });
    const out = collapseAssistantStream([full, finalAns]);
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe(1119);
    expect(out[0].content_json.kind).toBe('assistant_text');
    expect(out[0].content_json.metrics).toEqual({ durationMs: 1234, costUsd: 0.0042 });
    expect(full.content_json.metrics).toBeUndefined();
  });

  test('preserves isolated final_answer (cursor path — no preceding assistant_text)', () => {
    const cursorFinal = makeMsg({
      id: 1204, seq: 8, msg_type: 'result',
      content_json: {
        kind: 'final_answer', text: 'cursor reply',
        metrics: { durationMs: 700, isError: true },
        subtype: 'error',
      },
    });
    const out = collapseAssistantStream([cursorFinal]);
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe(1204);
    expect(out[0].content_json.kind).toBe('final_answer');
  });

  test('final_answer with different text does not merge', () => {
    const a = makeMsg({
      id: 1, seq: 1, msg_type: 'assistant',
      content_json: { kind: 'assistant_text', text: 'A' },
    });
    const b = makeMsg({
      id: 2, seq: 2, msg_type: 'result',
      content_json: { kind: 'final_answer', text: 'B', metrics: { costUsd: 0.01 } },
    });
    const out = collapseAssistantStream([a, b]);
    expect(out).toHaveLength(2);
    expect(out[0].content_json.metrics).toBeUndefined();
  });

  test('merges 3 delta frames into one (simulating real Claude multi-delta)', () => {
    const mid = 'mid-multi';
    const raw = (uuid: string) => ({ type: 'assistant', uuid, message: { id: mid } });
    const f1 = makeMsg({
      id: 1, seq: 1, msg_type: 'assistant',
      content_json: { kind: 'assistant_text', text: '你好', raw: raw('u1') },
    });
    const f2 = makeMsg({
      id: 2, seq: 2, msg_type: 'assistant',
      content_json: { kind: 'assistant_text', text: '你好！我是', raw: raw('u2') },
    });
    const f3 = makeMsg({
      id: 3, seq: 3, msg_type: 'assistant',
      content_json: { kind: 'assistant_text', text: '你好！我是 Claude', raw: raw('u3') },
    });
    const finalAns = makeMsg({
      id: 4, seq: 4, msg_type: 'result',
      content_json: { kind: 'final_answer', text: '你好！我是 Claude', metrics: { durationMs: 900 } },
    });
    const out = collapseAssistantStream([f1, f2, f3, finalAns]);
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe(3);
    expect(out[0].content_json.text).toBe('你好！我是 Claude');
    expect(out[0].content_json.metrics).toEqual({ durationMs: 900 });
  });

  test('cross-segment: tool_call between same-mid assistant frames prevents merge', () => {
    const mid = 'mid-split';
    const raw = (uuid: string) => ({ type: 'assistant', uuid, message: { id: mid } });
    const a1 = makeMsg({
      id: 1, seq: 1, msg_type: 'assistant',
      content_json: { kind: 'assistant_text', text: 'before', raw: raw('u1') },
    });
    const tool = makeMsg({
      id: 2, seq: 2, msg_type: 'tool_use',
      content_json: { kind: 'tool_call', name: 'edit', input: {} },
    });
    const a2 = makeMsg({
      id: 3, seq: 3, msg_type: 'assistant',
      content_json: { kind: 'assistant_text', text: 'after', raw: raw('u2') },
    });
    const out = collapseAssistantStream([a1, tool, a2]);
    expect(out).toHaveLength(3);
    expect(out.map((m) => m.id)).toEqual([1, 2, 3]);
  });

  test('assistant_text frames without raw.message.id are treated as independent rows', () => {
    const a1 = makeMsg({
      id: 1, seq: 1, msg_type: 'assistant',
      content_json: { kind: 'assistant_text', text: 'one' },
    });
    const a2 = makeMsg({
      id: 2, seq: 2, msg_type: 'assistant',
      content_json: { kind: 'assistant_text', text: 'two' },
    });
    const out = collapseAssistantStream([a1, a2]);
    expect(out).toHaveLength(2);
  });

  test('legacy row without content_json.kind passes through untouched', () => {
    const legacy = makeMsg({
      id: 1, seq: 1, msg_type: 'assistant',
      content_json: { message: { content: [{ type: 'text', text: 'legacy' }] } as unknown } as never,
    });
    const out = collapseAssistantStream([legacy]);
    expect(out).toHaveLength(1);
    expect(out[0]).toBe(legacy);
  });

  test('immutability: input array and elements are not mutated', () => {
    const mid = 'mid-immut';
    const full = makeMsg({
      id: 1, seq: 1, msg_type: 'assistant',
      content_json: {
        kind: 'assistant_text', text: 'hi',
        raw: { type: 'assistant', uuid: 'u', message: { id: mid } },
      },
    });
    const finalAns = makeMsg({
      id: 2, seq: 2, msg_type: 'result',
      content_json: { kind: 'final_answer', text: 'hi', metrics: { costUsd: 0.01 } },
    });
    const inputBefore = [full, finalAns];
    const snapshot = inputBefore.map((m) => ({ m, content: m.content_json, metrics: m.content_json.metrics }));
    collapseAssistantStream(inputBefore);
    expect(inputBefore).toHaveLength(2);
    expect(inputBefore[0]).toBe(snapshot[0].m);
    expect(inputBefore[1]).toBe(snapshot[1].m);
    expect(inputBefore[0].content_json).toBe(snapshot[0].content);
    expect(inputBefore[1].content_json).toBe(snapshot[1].content);
    expect(inputBefore[0].content_json.metrics).toBeUndefined();
    expect(inputBefore[1].content_json.metrics).toEqual({ costUsd: 0.01 });
  });
});

// Factory: build a minimal OrchestratorTaskMessage with sensible defaults so
// individual tests only specify the fields that matter for their assertion.
export function makeMsg(
  overrides: Partial<OrchestratorTaskMessage> & { id: number; seq: number }
): OrchestratorTaskMessage {
  return {
    id: overrides.id,
    tenant_id: null,
    task_id: 't',
    run_id: 'r',
    seq: overrides.seq,
    msg_type: overrides.msg_type ?? 'assistant',
    content_json: overrides.content_json ?? { kind: 'assistant_text', text: '' },
    created_at: '2026-04-22T00:00:00.000Z',
  };
}
