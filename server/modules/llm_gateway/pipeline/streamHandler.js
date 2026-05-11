import { responseNormalizer } from './responseNormalizer.js';

export class StreamHandler {
    constructor(options = {}) {
        this.dlpScanner = options.dlpScanner;
        this.dlpEnabled = options.dlpEnabled || false;
        this.dlpScanInterval = options.dlpScanInterval || 1000;
        this.onChunk = options.onChunk;
        this.onComplete = options.onComplete;
        this.onError = options.onError;
    }

    async *process(generator, context = {}) {
        let fullContent = '';
        let lastScanPosition = 0;
        const chunks = [];

        try {
            for await (const rawChunk of generator) {
                const chunk = responseNormalizer.normalizeStreamChunk(rawChunk);
                chunks.push(chunk);
                
                if (chunk.content) {
                    fullContent += chunk.content;
                }


                if (this.dlpEnabled && this.dlpScanner && fullContent.length - lastScanPosition >= this.dlpScanInterval) {
                    const incrementalContent = fullContent.substring(lastScanPosition);
                    const scanResult = await this.dlpScanner.scanIncremental(incrementalContent, context);
                    lastScanPosition = fullContent.length;

                    if (scanResult?.hasSensitiveData && scanResult.action === 'block') {
                        const error = new Error('Sensitive data detected in response stream');
                        error.code = 'DLP_STREAM_BLOCKED';
                        error.findings = scanResult.findings;
                        throw error;
                    }
                }

                if (this.onChunk) {
                    await this.onChunk(chunk, context);
                }

                yield chunk;
            }

            if (this.dlpEnabled && this.dlpScanner) {
                const finalScanResult = await this.dlpScanner.scan(fullContent, { 
                    tenantId: context.tenantId,
                    isOutput: true,
                });
                
                if (finalScanResult?.hasSensitiveData) {
                    const yieldFinding = {
                        type: 'dlp_warning',
                        findings: finalScanResult.findings.map(f => ({
                            type: f.type,
                            action: finalScanResult.action,
                        })),
                    };
                    yield yieldFinding;
                }
            }

            if (this.onComplete) {
                const mergedResponse = responseNormalizer.mergeStreamChunks(chunks);
                await this.onComplete(mergedResponse, context);
            }

        } catch (error) {
            if (this.onError) {
                await this.onError(error, context);
            }
            throw error;
        }
    }

    async *passthrough(generator) {
        for await (const chunk of generator) {
            yield chunk;
        }
    }

    async collect(generator) {
        const chunks = [];
        
        for await (const chunk of generator) {
            chunks.push(chunk);
        }
        
        return responseNormalizer.mergeStreamChunks(chunks);
    }

    async *withTimeout(generator, timeoutMs = 30000) {
        const timeoutPromise = new Promise((_, reject) => {
            setTimeout(() => {
                const error = new Error(`Stream timeout after ${timeoutMs}ms`);
                error.code = 'STREAM_TIMEOUT';
                reject(error);
            }, timeoutMs);
        });

        const iterator = generator[Symbol.asyncIterator]();

        while (true) {
            const result = await Promise.race([
                iterator.next(),
                timeoutPromise,
            ]);

            if (result.done) break;
            yield result.value;
        }
    }

    async *withHeartbeat(generator, heartbeatIntervalMs = 15000) {
        let lastYieldTime = Date.now();
        const iterator = generator[Symbol.asyncIterator]();

        while (true) {
            const waitTime = Math.max(0, heartbeatIntervalMs - (Date.now() - lastYieldTime));
            
            const timeoutPromise = new Promise(resolve => {
                setTimeout(() => resolve({ heartbeat: true }), waitTime);
            });

            const result = await Promise.race([
                iterator.next(),
                timeoutPromise,
            ]);

            if (result.heartbeat) {
                yield { type: 'heartbeat', timestamp: Date.now() };
                continue;
            }

            lastYieldTime = Date.now();

            if (result.done) break;
            yield result.value;
        }
    }

    formatSSE(data) {
        if (typeof data === 'string') {
            return `data: ${data}\n\n`;
        }
        return `data: ${JSON.stringify(data)}\n\n`;
    }

    formatSSEDone() {
        return 'data: [DONE]\n\n';
    }
}

export const streamHandler = new StreamHandler();
export default StreamHandler;
