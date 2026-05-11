import type { OrchestratorTaskMessage, OrchestratorMessageContent, OrchestratorMessageMetrics } from './types';

// Narrow the `unknown`-typed raw field safely.
function extractUpstreamMessageId(content: OrchestratorMessageContent | undefined | null): string | null {
  const raw = content && typeof content === 'object' ? (content as { raw?: unknown }).raw : null;
  if (!raw || typeof raw !== 'object') return null;
  const msg = (raw as { message?: unknown }).message;
  if (!msg || typeof msg !== 'object') return null;
  const id = (msg as { id?: unknown }).id;
  return typeof id === 'string' && id.length > 0 ? id : null;
}

function mergeMetrics(
  base: OrchestratorMessageMetrics | undefined,
  incoming: OrchestratorMessageMetrics | undefined
): OrchestratorMessageMetrics | undefined {
  if (!incoming || typeof incoming !== 'object') return base;
  if (!base || typeof base !== 'object') return { ...incoming };
  return { ...base, ...incoming };  // incoming (final_answer) wins on overlap
}

/**
 * Collapse the 3-frame-per-reply noise that Claude Code stream-json produces
 * (empty assistant_text + full assistant_text + duplicate final_answer) into
 * one logical bubble. Pure: no mutation, no state, safe on malformed rows.
 *
 * See docs/superpowers/specs/2026-04-22-dsphere-chat-triple-render-design.md
 * for the full algorithm and rationale.
 */
export function collapseAssistantStream(
  messages: OrchestratorTaskMessage[]
): OrchestratorTaskMessage[] {
  if (!Array.isArray(messages) || messages.length === 0) return [];
  const out: OrchestratorTaskMessage[] = [];
  for (const msg of messages) {
    const kind = msg?.content_json?.kind;

    if (kind === 'assistant_text') {
      const mid = extractUpstreamMessageId(msg.content_json);
      const last = out[out.length - 1];
      const lastIsSameStream =
        last !== undefined
        && last.content_json?.kind === 'assistant_text'
        && mid !== null
        && extractUpstreamMessageId(last.content_json) === mid;
      if (lastIsSameStream) {
        // Claude Code only attaches metrics to the final_answer frame; intermediate
        // assistant_text deltas never carry metrics, so overwriting rather than merging
        // is safe in practice.
        out[out.length - 1] = msg;
        continue;
      }
      out.push(msg);
      continue;
    }

    if (kind === 'final_answer') {
      const last = out[out.length - 1];
      const lastText = last?.content_json?.text;
      const incomingText = msg.content_json?.text;
      const mergeable =
        last !== undefined
        && last.content_json?.kind === 'assistant_text'
        && typeof lastText === 'string'
        && typeof incomingText === 'string'
        && lastText === incomingText;
      if (mergeable) {
        out[out.length - 1] = {
          ...last,
          content_json: {
            ...last.content_json,
            metrics: mergeMetrics(last.content_json.metrics, msg.content_json.metrics),
          },
        };
        continue;
      }
      out.push(msg);
      continue;
    }

    out.push(msg);
  }
  return out;
}
