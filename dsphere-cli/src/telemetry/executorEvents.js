/**
 * Structured event emission for executor phases: relay, domcleaner, bridge,
 * deferred extractor, and planner. Provides dual output: human-readable log
 * lines + OTel span events/attributes when tracing is active.
 *
 * Usage:
 *   const emitter = createExecutorEventEmitter({ logger: (msg) => console.log(msg) });
 *   emitter.bridgePollStart({ taskId, correlationId });
 *   // ... later
 *   emitter.bridgePollEnd({ taskId, correlationId, status: 'completed', durationMs: 4200 });
 */

import { getTracer } from './cliTracer.js';
import { SpanStatusCode, context, trace } from '@opentelemetry/api';

const safeStr = (v, maxLen = 500) => String(v || '').slice(0, maxLen);

const activeSpan = () => trace.getSpan(context.active()) || null;

const addSpanEvent = (name, attrs = {}) => {
    const span = activeSpan();
    if (!span) return;
    span.addEvent(name, attrs);
};

const setSpanAttrs = (attrs = {}) => {
    const span = activeSpan();
    if (!span) return;
    for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) span.setAttribute(k, v);
    }
};

/**
 * @param {{ logger?: (msg: string) => void }} opts
 */
export const createExecutorEventEmitter = ({ logger } = {}) => {
    const log = typeof logger === 'function' ? logger : () => {};

    return {
        // ── Correlation ────────────────────────────────────
        setCorrelation({ taskSessionId, automationSessionId, wsRequestId } = {}) {
            const attrs = {};
            if (taskSessionId) attrs['correlation.task_session_id'] = safeStr(taskSessionId);
            if (automationSessionId) attrs['correlation.automation_session_id'] = safeStr(automationSessionId);
            if (wsRequestId) attrs['correlation.ws_request_id'] = safeStr(wsRequestId);
            setSpanAttrs(attrs);
        },

        // ── Bridge poll ────────────────────────────────────
        bridgePollStart({ taskId, correlationId } = {}) {
            log(`bridge_poll_start taskId=${safeStr(taskId)} correlationId=${safeStr(correlationId)}`);
            addSpanEvent('bridge_poll_start', {
                'bridge.task_id': safeStr(taskId),
                'correlation.id': safeStr(correlationId)
            });
        },

        bridgePollEnd({ taskId, correlationId, status, durationMs } = {}) {
            log(
                `bridge_poll_end taskId=${safeStr(taskId)} status=${safeStr(status)} `
                + `durationMs=${Number(durationMs) || 0}`
            );
            addSpanEvent('bridge_poll_end', {
                'bridge.task_id': safeStr(taskId),
                'bridge.status': safeStr(status),
                'bridge.duration_ms': Number(durationMs) || 0,
                'correlation.id': safeStr(correlationId)
            });
        },

        // ── Planner request ────────────────────────────────
        plannerRequestStart({ agentType, operationModule, promptChars } = {}) {
            log(
                `planner_request_start agentType=${safeStr(agentType)} `
                + `operationModule=${safeStr(operationModule)} promptChars=${Number(promptChars) || 0}`
            );
            addSpanEvent('planner_request_start', {
                'planner.agent_type': safeStr(agentType),
                'planner.operation_module': safeStr(operationModule),
                'planner.prompt_chars': Number(promptChars) || 0
            });
        },

        plannerRequestEnd({ agentType, ok, answerChars, durationMs, error } = {}) {
            log(
                `planner_request_end agentType=${safeStr(agentType)} ok=${Boolean(ok)} `
                + `answerChars=${Number(answerChars) || 0} durationMs=${Number(durationMs) || 0}`
                + (error ? ` error=${safeStr(error, 300)}` : '')
            );
            addSpanEvent('planner_request_end', {
                'planner.agent_type': safeStr(agentType),
                'planner.ok': Boolean(ok),
                'planner.answer_chars': Number(answerChars) || 0,
                'planner.duration_ms': Number(durationMs) || 0,
                ...(error ? { 'planner.error': safeStr(error, 300) } : {})
            });
        },

        // ── DOM cleaner ────────────────────────────────────
        domCleanerStart({ model, attempt } = {}) {
            log(`domcleaner_start model=${safeStr(model)} attempt=${Number(attempt) || 0}`);
            addSpanEvent('domcleaner_start', {
                'domcleaner.model': safeStr(model),
                'domcleaner.attempt': Number(attempt) || 0
            });
        },

        domCleanerEnd({ ok, attempt, outputChars, durationMs } = {}) {
            log(
                `domcleaner_end ok=${Boolean(ok)} attempt=${Number(attempt) || 0} `
                + `outputChars=${Number(outputChars) || 0} durationMs=${Number(durationMs) || 0}`
            );
            addSpanEvent('domcleaner_end', {
                'domcleaner.ok': Boolean(ok),
                'domcleaner.attempt': Number(attempt) || 0,
                'domcleaner.output_chars': Number(outputChars) || 0,
                'domcleaner.duration_ms': Number(durationMs) || 0
            });
        },

        // ── Relay script validation ────────────────────────
        relayScriptValidation({ ok, validationErrors, rowCount, columnCount } = {}) {
            log(
                `relay_script_validation ok=${Boolean(ok)} rows=${Number(rowCount) || 0} `
                + `columns=${Number(columnCount) || 0}`
                + (validationErrors ? ` errors=${safeStr(JSON.stringify(validationErrors), 400)}` : '')
            );
            addSpanEvent('relay_script_validation', {
                'relay.validation_ok': Boolean(ok),
                'relay.row_count': Number(rowCount) || 0,
                'relay.column_count': Number(columnCount) || 0
            });
        },

        // ── Deferred extractor execution ───────────────────
        deferredExtractorStart({ taskSessionId, scriptChars } = {}) {
            log(
                `deferred_extractor_start taskSessionId=${safeStr(taskSessionId)} `
                + `scriptChars=${Number(scriptChars) || 0}`
            );
            addSpanEvent('deferred_extractor_start', {
                'extractor.task_session_id': safeStr(taskSessionId),
                'extractor.script_chars': Number(scriptChars) || 0
            });
        },

        deferredExtractorEnd({ ok, applied, rowCount, columnCount, durationMs, error } = {}) {
            log(
                `deferred_extractor_end ok=${Boolean(ok)} applied=${Boolean(applied)} `
                + `rows=${Number(rowCount) || 0} columns=${Number(columnCount) || 0} `
                + `durationMs=${Number(durationMs) || 0}`
                + (error ? ` error=${safeStr(error, 300)}` : '')
            );
            addSpanEvent('deferred_extractor_end', {
                'extractor.ok': Boolean(ok),
                'extractor.applied': Boolean(applied),
                'extractor.row_count': Number(rowCount) || 0,
                'extractor.column_count': Number(columnCount) || 0,
                'extractor.duration_ms': Number(durationMs) || 0,
                ...(error ? { 'extractor.error': safeStr(error, 300) } : {})
            });
        },

        // ── Generic silent window marker ───────────────────
        silentWindowStart({ phase, taskId } = {}) {
            log(`silent_window_start phase=${safeStr(phase)} taskId=${safeStr(taskId)}`);
            addSpanEvent('silent_window_start', {
                'silent_window.phase': safeStr(phase),
                'silent_window.task_id': safeStr(taskId)
            });
        },

        silentWindowEnd({ phase, taskId, durationMs } = {}) {
            log(
                `silent_window_end phase=${safeStr(phase)} taskId=${safeStr(taskId)} `
                + `durationMs=${Number(durationMs) || 0}`
            );
            addSpanEvent('silent_window_end', {
                'silent_window.phase': safeStr(phase),
                'silent_window.task_id': safeStr(taskId),
                'silent_window.duration_ms': Number(durationMs) || 0
            });
        }
    };
};
