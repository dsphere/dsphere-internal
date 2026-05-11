import { trace, SpanStatusCode } from '@opentelemetry/api';

const TRACER_NAME = 'dsphere-cli';

export const getTracer = () => trace.getTracer(TRACER_NAME);

/**
 * @template T
 * @param {string} spanName
 * @param {Record<string, string | number | boolean | undefined>} [attributes]
 * @param {(span: import('@opentelemetry/api').Span) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export const withSpan = async (spanName, attributes, fn) => {
    const tracer = getTracer();
    const attrs = attributes && typeof attributes === 'object' ? attributes : {};
    return tracer.startActiveSpan(spanName, { attributes: attrs }, async (span) => {
        try {
            const result = await fn(span);
            span.setStatus({ code: SpanStatusCode.OK });
            return result;
        } catch (err) {
            span.setStatus({
                code: SpanStatusCode.ERROR,
                message: String(err?.message || err)
            });
            span.recordException(err);
            throw err;
        } finally {
            span.end();
        }
    });
};
