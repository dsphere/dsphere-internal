import { config } from '../config.js';

let bootstrapped = false;

/**
 * Register a global TracerProvider when `config.otelEnabled`.
 * Uses dynamic import so SDK packages are not loaded when telemetry is off.
 */
export async function bootstrapOpenTelemetry() {
    if (bootstrapped) return;
    bootstrapped = true;
    if (!config.otelEnabled) return;

    try {
        const { NodeTracerProvider } = await import('@opentelemetry/sdk-trace-node');
        const { SimpleSpanProcessor, BatchSpanProcessor, ConsoleSpanExporter } = await import(
            '@opentelemetry/sdk-trace-base'
        );

        const exporterKind = String(config.otelExporter || 'console').trim().toLowerCase();
        let exporter;
        if (exporterKind === 'otlp') {
            const { OTLPTraceExporter } = await import('@opentelemetry/exporter-trace-otlp-http');
            exporter = new OTLPTraceExporter({
                url: String(config.otelOtlpEndpoint || 'http://127.0.0.1:4318/v1/traces').trim()
            });
        } else {
            exporter = new ConsoleSpanExporter();
        }

        const spanProcessor = exporterKind === 'otlp'
            ? new BatchSpanProcessor(exporter)
            : new SimpleSpanProcessor(exporter);
        const provider = new NodeTracerProvider({ spanProcessors: [spanProcessor] });
        provider.register();
    } catch (err) {
        console.warn('[Runner] OpenTelemetry bootstrap failed:', err?.message || err);
    }
}
