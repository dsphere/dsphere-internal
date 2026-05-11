import logger from '../../../utils/logger.js';

class Counter {
    constructor(name, labels = []) {
        this.name = name;
        this.labels = labels;
        this.values = new Map();
    }

    inc(labelValues = {}, value = 1) {
        const key = this.getLabelKey(labelValues);
        const current = this.values.get(key) || 0;
        this.values.set(key, current + value);
    }

    get(labelValues = {}) {
        const key = this.getLabelKey(labelValues);
        return this.values.get(key) || 0;
    }

    getLabelKey(labelValues) {
        return JSON.stringify(labelValues);
    }

    reset() {
        this.values.clear();
    }

    toJSON() {
        const result = [];
        for (const [key, value] of this.values) {
            result.push({
                labels: JSON.parse(key),
                value,
            });
        }
        return { name: this.name, type: 'counter', values: result };
    }
}

class Histogram {
    constructor(name, labels = [], buckets = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]) {
        this.name = name;
        this.labels = labels;
        this.buckets = buckets;
        this.observations = new Map();
    }

    observe(labelValues = {}, value) {
        const key = this.getLabelKey(labelValues);
        
        if (!this.observations.has(key)) {
            this.observations.set(key, {
                count: 0,
                sum: 0,
                buckets: this.buckets.map(b => ({ le: b, count: 0 })),
            });
        }
        
        const obs = this.observations.get(key);
        obs.count++;
        obs.sum += value;
        
        for (const bucket of obs.buckets) {
            if (value <= bucket.le) {
                bucket.count++;
            }
        }
    }

    getLabelKey(labelValues) {
        return JSON.stringify(labelValues);
    }

    reset() {
        this.observations.clear();
    }

    toJSON() {
        const result = [];
        for (const [key, obs] of this.observations) {
            result.push({
                labels: JSON.parse(key),
                count: obs.count,
                sum: obs.sum,
                mean: obs.count > 0 ? obs.sum / obs.count : 0,
                buckets: obs.buckets,
            });
        }
        return { name: this.name, type: 'histogram', values: result };
    }
}

class GatewayMetrics {
    constructor() {
        this.requestCount = new Counter('llm_gateway_requests_total', ['model', 'provider', 'status']);
        this.latency = new Histogram('llm_gateway_latency_ms', ['model', 'provider'], 
            [10, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 30000]);
        this.tokenUsage = new Counter('llm_gateway_tokens_total', ['model', 'direction']);
        this.dlpBlocks = new Counter('llm_gateway_dlp_blocks_total', ['detector']);
        this.policyBlocks = new Counter('llm_gateway_policy_blocks_total', ['policy_type']);
        this.errors = new Counter('llm_gateway_errors_total', ['error_code', 'provider']);
        this.failovers = new Counter('llm_gateway_failovers_total', ['from_provider', 'to_provider']);
    }

    recordRequest(data) {
        const { model, provider, status, latencyMs, inputTokens, outputTokens, errorCode } = data;

        this.requestCount.inc({ model, provider, status });

        if (latencyMs !== undefined) {
            this.latency.observe({ model, provider }, latencyMs);
        }

        if (inputTokens) {
            this.tokenUsage.inc({ model, direction: 'input' }, inputTokens);
        }
        if (outputTokens) {
            this.tokenUsage.inc({ model, direction: 'output' }, outputTokens);
        }

        if (status === 'error' && errorCode) {
            this.errors.inc({ error_code: errorCode, provider });
        }

        logger.info('llm_gateway_request', {
            model,
            provider,
            status,
            latencyMs,
            inputTokens,
            outputTokens,
            errorCode,
        });
    }

    recordDLPBlock(detector) {
        this.dlpBlocks.inc({ detector });
        logger.info('llm_gateway_dlp_block', { detector });
    }

    recordPolicyBlock(policyType) {
        this.policyBlocks.inc({ policy_type: policyType });
        logger.info('llm_gateway_policy_block', { policyType });
    }

    recordFailover(fromProvider, toProvider, reason) {
        this.failovers.inc({ from_provider: fromProvider, to_provider: toProvider });
        logger.info('llm_gateway_failover', { fromProvider, toProvider, reason });
    }

    getMetrics() {
        return {
            requestCount: this.requestCount.toJSON(),
            latency: this.latency.toJSON(),
            tokenUsage: this.tokenUsage.toJSON(),
            dlpBlocks: this.dlpBlocks.toJSON(),
            policyBlocks: this.policyBlocks.toJSON(),
            errors: this.errors.toJSON(),
            failovers: this.failovers.toJSON(),
        };
    }

    getSummary() {
        const requestMetrics = this.requestCount.toJSON();
        const latencyMetrics = this.latency.toJSON();
        
        let totalRequests = 0;
        let successRequests = 0;
        let errorRequests = 0;
        
        for (const v of requestMetrics.values) {
            totalRequests += v.value;
            if (v.labels.status === 'success') {
                successRequests += v.value;
            } else if (v.labels.status === 'error') {
                errorRequests += v.value;
            }
        }

        let totalLatency = 0;
        let latencyCount = 0;
        for (const v of latencyMetrics.values) {
            totalLatency += v.sum;
            latencyCount += v.count;
        }

        return {
            totalRequests,
            successRequests,
            errorRequests,
            successRate: totalRequests > 0 ? (successRequests / totalRequests * 100).toFixed(2) + '%' : 'N/A',
            avgLatencyMs: latencyCount > 0 ? Math.round(totalLatency / latencyCount) : 0,
        };
    }

    reset() {
        this.requestCount.reset();
        this.latency.reset();
        this.tokenUsage.reset();
        this.dlpBlocks.reset();
        this.policyBlocks.reset();
        this.errors.reset();
        this.failovers.reset();
    }
}

export const gatewayMetrics = new GatewayMetrics();
export { Counter, Histogram, GatewayMetrics };
export default gatewayMetrics;
