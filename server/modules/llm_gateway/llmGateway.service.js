import { v4 as uuidv4 } from 'uuid';
import logger from '../../utils/logger.js';
import { dlpLogService } from './dlp/dlpLogService.js';
import { gatewayConfigService } from './gatewayConfig.service.js';
import { requestLogService } from './observability/requestLogService.js';
import {
    getAiModelForModule,
    getActiveAiModel,
    getActiveConfigForProviderModel,
    resolveAiModelTenantId,
} from '../../utils/aiModelHelper.js';
import { AdapterFactory } from './adapters/adapterFactory.js';
import { createSecurityPipeline } from './security/promptInjectionDetector.js';
import { OutputFilter } from './security/outputFilter.js';
import { securityEventService } from './security/securityEventService.js';
import { securityPipelineOrchestrator } from './security/defenseInDepth.js';

const requireTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const err = new Error('Tenant context is required');
        err.code = 'TENANT_REQUIRED';
        throw err;
    }
    return normalized;
};

class LLMGatewayService {
    constructor() {
        this.adapters = new Map();
        this.policyEngine = null;
        this.dlpScanner = null;
        this.dlpScannerFactory = null;
        this.dlpScannerCache = new Map();
        this.dlpScannerCacheTTL = 60000;
        this.modelRouter = null;
        this.metrics = null;
        this.rateLimitCounters = new Map();
    }

    setAdapters(adapters) {
        this.adapters = adapters;
    }

    ensureAdaptersReady() {
        const currentAdapters = this.adapters instanceof Map ? this.adapters : null;
        if (currentAdapters && currentAdapters.size > 0) {
            return;
        }

        const factory = AdapterFactory.createDefault();
        const defaults = factory.getAll();
        this.adapters = defaults instanceof Map ? defaults : new Map();
    }

    setPolicyEngine(policyEngine) {
        this.policyEngine = policyEngine;
    }

    setDLPScanner(dlpScanner) {
        this.dlpScanner = dlpScanner;
    }

    setDLPScannerFactory(factory) {
        this.dlpScannerFactory = factory;
    }

    async getDLPScanner(tenantId) {
        if (this.dlpScanner) {
            return this.dlpScanner;
        }

        if (!this.dlpScannerFactory) {
            return null;
        }

        const cacheKey = `dlp:${tenantId}`;
        const cached = this.dlpScannerCache.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < this.dlpScannerCacheTTL) {
            return cached.scanner;
        }

        try {
            const scanner = await this.dlpScannerFactory(tenantId);
            this.dlpScannerCache.set(cacheKey, { scanner, timestamp: Date.now() });
            return scanner;
        } catch (error) {
            logger.warn('llm_gateway_dlp_scanner_factory_failed', {
                tenantId,
                error: error?.message || String(error),
            });
            return null;
        }
    }

    setModelRouter(modelRouter) {
        this.modelRouter = modelRouter;
    }

    setMetrics(metrics) {
        this.metrics = metrics;
    }

    mapDlpAction(action) {
        const normalized = String(action || 'log').toLowerCase();
        if (normalized === 'block') return 'blocked';
        if (normalized === 'mask') return 'masked';
        return 'logged';
    }

    buildDlpLogEntries(dlpResult, context) {
        if (!dlpResult?.hasSensitiveData || !Array.isArray(dlpResult.findings) || dlpResult.findings.length === 0) {
            return [];
        }
        const actionTaken = this.mapDlpAction(dlpResult.action);
        const grouped = new Map();

        for (const finding of dlpResult.findings) {
            const detectorType = finding.type || 'unknown';
            const policyId = finding.policyId || null;
            const key = `${policyId || 'none'}:${detectorType}`;
            if (!grouped.has(key)) {
                grouped.set(key, {
                    requestId: context.requestId,
                    userId: String(context.userId || 'unknown'),
                    policyId,
                    detectorType,
                    actionTaken,
                    findingsCount: 0,
                    sampleMasked: dlpResult.masked ? String(dlpResult.masked).slice(0, 1000) : null,
                });
            }
            grouped.get(key).findingsCount += 1;
        }

        return [...grouped.values()];
    }

    async persistDlpLogs(tenantId, dlpResult, context) {
        try {
            const logs = this.buildDlpLogEntries(dlpResult, context);
            if (logs.length === 0) return;
            await dlpLogService.createMany(tenantId, logs);
        } catch (error) {
            logger.warn('llm_gateway_dlp_log_persist_failed', {
                requestId: context.requestId,
                tenantId,
                error: error?.message || String(error),
            });
        }
    }

    shouldPersistRequestLogs(config) {
        return config?.observability?.enableRequestLogging !== false;
    }

    async persistRequestLog(tenantId, data) {
        try {
            await requestLogService.create(tenantId, data);
        } catch (error) {
            logger.warn('llm_gateway_request_log_persist_failed', {
                requestId: data?.requestId,
                tenantId,
                error: error?.message || String(error),
            });
        }
    }

    async getGatewayConfig(tenantId) {
        return gatewayConfigService.get(tenantId);
    }

    isModelEnabled(config, provider, model) {
        const enabledModelKeys = Array.isArray(config?.enabledModelKeys)
            ? config.enabledModelKeys.map((item) => String(item || '').trim().toLowerCase()).filter(Boolean)
            : [];
        if (!enabledModelKeys.length) return true;
        const normalizedModel = String(model || '').trim().toLowerCase();
        const normalizedProvider = String(provider || '').trim().toLowerCase();
        const providerModelKey = `${normalizedProvider}::${normalizedModel}`;
        return enabledModelKeys.includes(providerModelKey) || enabledModelKeys.includes(normalizedModel);
    }

    enforceRateLimit(config, context) {
        const perMinute = Number(config?.policies?.requestRateLimitPerMinute || 0);
        if (!Number.isFinite(perMinute) || perMinute <= 0) return;
        const minuteBucket = Math.floor(Date.now() / 60000);
        const actor = String(context.userId || 'anonymous');
        const key = `${context.tenantId}:${actor}:${minuteBucket}`;
        const count = (this.rateLimitCounters.get(key) || 0) + 1;
        this.rateLimitCounters.set(key, count);
        if (count > perMinute) {
            const err = new Error(`Request rate limit exceeded (${perMinute}/min)`);
            err.code = 'RATE_LIMITED';
            throw err;
        }
    }

    applyRuntimeConfigToRequest(request, config, context) {
        if (!config?.enabled) {
            const err = new Error('LLM Gateway is disabled by tenant configuration');
            err.code = 'GATEWAY_DISABLED';
            throw err;
        }

        this.enforceRateLimit(config, context);

        if (!request.model && config?.routing?.defaultModel) {
            request.model = config.routing.defaultModel;
        }
        if (!request.model) {
            const err = new Error('Model is required (set one in request or configure a default model)');
            err.code = 'VALIDATION_ERROR';
            throw err;
        }

        const maxTokensLimit = Number(config?.policies?.maxTokensLimit || 0);
        if (Number.isFinite(maxTokensLimit) && maxTokensLimit > 0) {
            const hasExplicitMaxTokens =
                request.max_tokens !== undefined
                && request.max_tokens !== null
                && String(request.max_tokens).trim() !== '';
            if (hasExplicitMaxTokens) {
                const current = Number(request.max_tokens);
                if (Number.isFinite(current) && current > 0) {
                    request.max_tokens = Math.min(current, maxTokensLimit);
                }
            }
        }
    }

    applyRoutingConfig(tenantId, config) {
        if (!this.modelRouter) return;
        const aliases = Array.isArray(config?.routing?.aliases) ? config.routing.aliases : [];
        this.modelRouter.setTenantAliases(tenantId, aliases);
    }

    isFailClosed(mode, defaultMode = 'fail_closed') {
        const normalized = String(mode || defaultMode).trim().toLowerCase();
        return normalized !== 'fail_open';
    }

    async logPromptInjectionEvent(tenantId, context, detectionResult) {
        if (!detectionResult?.detected || !Array.isArray(detectionResult.findings) || detectionResult.findings.length === 0) {
            return;
        }
        try {
            await securityEventService.create(tenantId, {
                request_id: context.requestId,
                user_id: context.userId,
                event_type: 'PROMPT_INJECTION',
                severity: detectionResult.maxSeverity || 'MEDIUM',
                action_taken: detectionResult.action || 'log',
                pattern_matched: detectionResult.findings.map((f) => f.type).join(', ').slice(0, 255),
                sample_text: detectionResult.findings.map((f) => f.match).join(' | ').slice(0, 500),
                threat_score: detectionResult.threatScore ?? null,
                metadata: {
                    source: 'llm_gateway_input_security',
                    findingsCount: detectionResult.findings.length,
                },
            });
        } catch (error) {
            logger.warn('llm_gateway_prompt_injection_event_log_failed', {
                tenantId,
                requestId: context.requestId,
                error: error?.message || String(error),
            });
        }
    }

    async applyInputSecurity(normalizedRequest, config, context) {
        const securityConfig = config?.security || {};
        const pipeline = createSecurityPipeline({
            promptInjection: securityConfig.promptInjection || {},
            inputSanitization: securityConfig.inputSanitization || {},
        });
        const threatLevel = String(securityConfig.threatLevel || 'moderate').toLowerCase();

        const processText = async (text) => {
            const result = await pipeline.process(text, { threatLevel });
            if (result.detected) {
                logger.warn('llm_gateway_prompt_injection_detected', {
                    tenantId: context.tenantId,
                    requestId: context.requestId,
                    findingsCount: result.findings.length,
                    action: result.action,
                    severity: result.maxSeverity,
                });
                await this.logPromptInjectionEvent(context.tenantId, context, result);
                if (result.action === 'block') {
                    const err = new Error('Request blocked: prompt injection pattern detected');
                    err.code = 'POLICY_BLOCKED';
                    err.policyId = 'gateway_security.prompt_injection';
                    throw err;
                }
            }
            return typeof result.sanitized === 'string' ? result.sanitized : text;
        };

        if (typeof normalizedRequest.prompt === 'string' && normalizedRequest.prompt) {
            normalizedRequest.prompt = await processText(normalizedRequest.prompt);
        }
        if (!Array.isArray(normalizedRequest.messages) || normalizedRequest.messages.length === 0) return;

        normalizedRequest.messages = await Promise.all(normalizedRequest.messages.map(async (message) => {
            if (!message || typeof message !== 'object') return message;
            if (typeof message.content === 'string') {
                return {
                    ...message,
                    content: await processText(message.content),
                };
            }
            if (Array.isArray(message.content)) {
                const nextParts = await Promise.all(message.content.map(async (part) => {
                    if (part?.type === 'text' && typeof part.text === 'string') {
                        return {
                            ...part,
                            text: await processText(part.text),
                        };
                    }
                    return part;
                }));
                return {
                    ...message,
                    content: nextParts,
                };
            }
            return message;
        }));
    }

    async applyOutputProtection(result, config, context, normalizedRequest) {
        if (!result || typeof result.content !== 'string' || !result.content) return result;
        const securityConfig = config?.security || {};
        const outputProtection = securityConfig.outputProtection || {};
        if (outputProtection.enabled === false) return result;

        const outputFilter = new OutputFilter({
            ...outputProtection,
            threatLevel: securityConfig.threatLevel || 'moderate',
        });
        const systemPromptSnippets = Array.isArray(normalizedRequest?.messages)
            ? normalizedRequest.messages
                .filter((m) => m?.role === 'system' && typeof m.content === 'string' && m.content.trim())
                .map((m) => m.content.slice(0, 400))
            : [];
        const scanResult = await outputFilter.scan(result.content, { systemPromptSnippets });

        if (!scanResult.clean) {
            await outputFilter.logSecurityEvent(context.tenantId, context, scanResult);
            if (scanResult.shouldBlock) {
                const err = new Error('Response blocked by output protection policy');
                err.code = 'POLICY_BLOCKED';
                err.policyId = 'gateway_security.output_protection';
                throw err;
            }
            if (scanResult.shouldMask) {
                result.content = outputFilter.mask(result.content, scanResult.findings);
            }
        }
        return result;
    }

    getModuleKey(request, context) {
        const explicit = String(
            request?.moduleKey
            || request?.module_key
            || request?.metadata?.moduleKey
            || request?.metadata?.module_key
            || ''
        ).trim();
        if (explicit) return explicit;

        const operation = String(context?.operation || '').trim().toLowerCase();
        const operationToModuleKey = {
            recruitment_resume_parse: 'recruitment_resume',
            recruitment_candidate_evaluation: 'recruitment_evaluate',
        };
        return operationToModuleKey[operation] || null;
    }

    async resolveAssignedModel(request, context) {
        const moduleKey = this.getModuleKey(request, context);
        if (!moduleKey) return null;

        try {
            const { model, fromAssignment } = await getAiModelForModule(
                moduleKey,
                () => getActiveAiModel(context?.operation || 'llm gateway invoke', context?.tenantId),
                context?.operation || 'llm gateway invoke',
                context?.tenantId
            );

            if (model?.modelName) {
                request.model = model.modelName;
            }

            return {
                moduleKey,
                fromAssignment,
                model,
            };
        } catch (error) {
            logger.warn('llm_gateway_module_model_resolve_failed', {
                tenantId: context?.tenantId,
                requestId: context?.requestId,
                operation: context?.operation,
                moduleKey,
                error: error?.message || String(error),
            });
            return null;
        }
    }

    buildProviderConfig(modelConfig) {
        if (!modelConfig || typeof modelConfig !== 'object') return undefined;

        const config = {};
        if (modelConfig.apiKey) {
            config.apiKey = modelConfig.apiKey;
        }
        if (modelConfig.baseURL) {
            config.baseURL = modelConfig.baseURL;
        }

        return Object.keys(config).length > 0 ? config : undefined;
    }

    withProviderConfig(payload, modelConfig) {
        const config = this.buildProviderConfig(modelConfig);
        if (!config) return payload;
        return {
            ...payload,
            config,
        };
    }

    async resolveProviderModelConfig(context, provider, model, preferredModelConfig = null) {
        const normalizedProvider = String(provider || '').trim().toLowerCase();
        const normalizedModel = String(model || '').trim();
        if (!normalizedProvider) return null;

        if (
            preferredModelConfig
            && String(preferredModelConfig.provider || '').trim().toLowerCase() === normalizedProvider
            && (preferredModelConfig.apiKey || preferredModelConfig.baseURL)
        ) {
            return preferredModelConfig;
        }

        try {
            const modelTenantId = await resolveAiModelTenantId(context?.tenantId);
            const exactConfig = await getActiveConfigForProviderModel(
                modelTenantId,
                normalizedProvider,
                normalizedModel || null
            );
            if (exactConfig?.apiKey || exactConfig?.base_url) {
                return {
                    provider: normalizedProvider,
                    apiKey: exactConfig.apiKey,
                    baseURL: exactConfig.base_url || null,
                };
            }

            const providerConfig = await getActiveConfigForProviderModel(modelTenantId, normalizedProvider, null);
            if (providerConfig?.apiKey || providerConfig?.base_url) {
                return {
                    provider: normalizedProvider,
                    apiKey: providerConfig.apiKey,
                    baseURL: providerConfig.base_url || null,
                };
            }
        } catch (error) {
            logger.warn('llm_gateway_provider_config_resolve_failed', {
                tenantId: context?.tenantId,
                requestId: context?.requestId,
                provider: normalizedProvider,
                model: normalizedModel || null,
                error: error?.message || String(error),
            });
        }

        return null;
    }

    assertAllowedModel(config, resolvedModel) {
        const enabledModelKeys = Array.isArray(config?.enabledModelKeys)
            ? config.enabledModelKeys.map((item) => String(item || '').trim()).filter(Boolean)
            : [];
        // When explicit enabled model keys are configured, treat that as the primary allowlist
        // and skip legacy free-text `policies.allowedModels` gating to avoid duplicated controls.
        if (enabledModelKeys.length > 0) return;

        const allowed = Array.isArray(config?.policies?.allowedModels)
            ? config.policies.allowedModels.map((item) => String(item || '').trim()).filter(Boolean)
            : [];
        if (!allowed.length) return;
        if (allowed.includes(resolvedModel)) return;
        const err = new Error(`Model ${resolvedModel} is not allowed by gateway policy`);
        err.code = 'POLICY_BLOCKED';
        err.policyId = 'gateway_config.allowed_models';
        throw err;
    }

    async invoke(request) {
        const startTime = Date.now();
        const { tenantId, userId, requestId = uuidv4(), operation } = request.metadata || {};
        
        const tid = requireTenantId(tenantId);
        let config = null;
        let resolvedModel = request.model;
        let resolvedProvider = this.inferProvider(request.model);
        
        const context = {
            tenantId: tid,
            userId,
            requestId,
            operation,
            startTime,
        };

        try {
            config = await this.getGatewayConfig(tid);
            const resolvedAssignedModel = await this.resolveAssignedModel(request, context);
            this.applyRuntimeConfigToRequest(request, config, context);
            const normalizedRequest = this.normalizeRequest(request);
            this.applyRoutingConfig(tid, config);
            const promptFailClosed = this.isFailClosed(config?.security?.promptInjection?.failMode, 'fail_closed');
            const outputFailClosed = this.isFailClosed(config?.security?.outputProtection?.failMode, 'fail_closed');

            try {
                const preFlight = await securityPipelineOrchestrator.preFlightChecks(request, context);
                if (!preFlight?.passed) {
                    const err = new Error(`Request blocked by security pre-flight checks (${preFlight?.failedAt || 'unknown'})`);
                    err.code = 'POLICY_BLOCKED';
                    err.policyId = `gateway_security.${preFlight?.failedAt || 'preflight'}`;
                    throw err;
                }
            } catch (error) {
                if (error?.code === 'POLICY_BLOCKED') throw error;
                logger.warn('llm_gateway_preflight_checks_failed', {
                    tenantId: tid,
                    requestId,
                    error: error?.message || String(error),
                });
                if (promptFailClosed) {
                    const err = new Error('Request blocked: security pre-flight checks unavailable');
                    err.code = 'POLICY_BLOCKED';
                    err.policyId = 'gateway_security.preflight_unavailable';
                    throw err;
                }
            }

            try {
                await this.applyInputSecurity(normalizedRequest, config, context);
            } catch (error) {
                if (error?.code === 'POLICY_BLOCKED') throw error;
                logger.warn('llm_gateway_input_security_failed', {
                    tenantId: tid,
                    requestId,
                    error: error?.message || String(error),
                });
                if (promptFailClosed) {
                    const err = new Error('Request blocked: input security check failed');
                    err.code = 'POLICY_BLOCKED';
                    err.policyId = 'gateway_security.input_security_failure';
                    throw err;
                }
            }

            if (this.policyEngine) {
                const policyResult = await this.policyEngine.evaluate(normalizedRequest, context);
                if (!policyResult.allowed) {
                    logger.warn('llm_gateway_policy_blocked', {
                        requestId,
                        tenantId: tid,
                        userId,
                        reason: policyResult.reason,
                        policyId: policyResult.policyId,
                    });
                    
                    const err = new Error(`Request blocked by policy: ${policyResult.reason}`);
                    err.code = 'POLICY_BLOCKED';
                    err.policyId = policyResult.policyId;
                    throw err;
                }
            }

            if (config?.dlpEnabled !== false) {
                const dlpScanner = await this.getDLPScanner(tid);
                if (dlpScanner) {
                    const inputContent = this.extractContent(normalizedRequest.messages);
                    const dlpResult = await dlpScanner.scan(inputContent, { tenantId: tid });
                    
                    if (dlpResult.hasSensitiveData) {
                        const action = dlpResult.action || 'log';
                        
                        logger.info('llm_gateway_dlp_detection', {
                            requestId,
                            tenantId: tid,
                            userId,
                            findingsCount: dlpResult.findings.length,
                            action,
                        });
                        await this.persistDlpLogs(tid, dlpResult, context);

                        if (action === 'block') {
                            const err = new Error('Request blocked: sensitive data detected');
                            err.code = 'DLP_BLOCKED';
                            err.findings = dlpResult.findings.map(f => ({ type: f.type, count: 1 }));
                            throw err;
                        }

                        if (action === 'mask' && dlpResult.masked) {
                            normalizedRequest.messages = this.applyMasking(normalizedRequest.messages, dlpResult);
                        }
                    }
                }
            }

            const route = resolvedAssignedModel?.model?.provider && resolvedAssignedModel?.model?.modelName
                ? { model: resolvedAssignedModel.model.modelName, provider: resolvedAssignedModel.model.provider }
                : this.modelRouter
                    ? await this.modelRouter.resolve(normalizedRequest.model, context)
                    : { model: normalizedRequest.model, provider: this.inferProvider(normalizedRequest.model) };
            resolvedModel = route.model;
            resolvedProvider = route.provider;
            this.assertAllowedModel(config, route.model);
            if (!this.isModelEnabled(config, route.provider, route.model)) {
                const err = new Error(`Model ${route.model} is not enabled by gateway config`);
                err.code = 'POLICY_BLOCKED';
                err.policyId = 'gateway_config.enabled_models';
                throw err;
            }

            const adapter = this.getAdapter(route.provider);
            if (!adapter) {
                const err = new Error(`No adapter found for provider: ${route.provider}`);
                err.code = 'ADAPTER_NOT_FOUND';
                throw err;
            }

            let finalRoute = route;
            let finalAdapter = adapter;
            let result;
            try {
                const primaryModelConfig = await this.resolveProviderModelConfig(
                    context,
                    route.provider,
                    route.model,
                    resolvedAssignedModel?.model || null
                );
                result = await adapter.send({
                    ...normalizedRequest,
                    model: route.model,
                    ...this.withProviderConfig({}, primaryModelConfig),
                });
            } catch (primaryError) {
                const fallbackModel = String(config?.routing?.fallbackModel || '').trim();
                if (!fallbackModel || fallbackModel === route.model) {
                    throw primaryError;
                }
                const fallbackProvider = this.inferProvider(fallbackModel);
                if (!this.isModelEnabled(config, fallbackProvider, fallbackModel)) {
                    throw primaryError;
                }
                const fallbackAdapter = this.getAdapter(fallbackProvider);
                if (!fallbackAdapter) {
                    throw primaryError;
                }
                logger.warn('llm_gateway_fallback_activated', {
                    requestId,
                    tenantId: tid,
                    fromModel: route.model,
                    toModel: fallbackModel,
                });
                const fallbackModelConfig = await this.resolveProviderModelConfig(
                    context,
                    fallbackProvider,
                    fallbackModel,
                    resolvedAssignedModel?.model || null
                );
                result = await fallbackAdapter.send({
                    ...normalizedRequest,
                    model: fallbackModel,
                    ...this.withProviderConfig({}, fallbackModelConfig),
                });
                finalRoute = { ...route, model: fallbackModel, provider: fallbackProvider };
                finalAdapter = fallbackAdapter;
                resolvedModel = fallbackModel;
                resolvedProvider = fallbackProvider;
            }

            try {
                result = await this.applyOutputProtection(result, config, context, normalizedRequest);
            } catch (error) {
                if (error?.code === 'POLICY_BLOCKED') throw error;
                logger.warn('llm_gateway_output_protection_failed', {
                    tenantId: tid,
                    requestId,
                    error: error?.message || String(error),
                });
                if (outputFailClosed) {
                    const err = new Error('Response blocked: output protection failed');
                    err.code = 'POLICY_BLOCKED';
                    err.policyId = 'gateway_security.output_protection_failure';
                    throw err;
                }
            }

            const latencyMs = Date.now() - startTime;
            const usage = finalAdapter.normalizeUsage(result.usage);

            if (this.shouldPersistRequestLogs(config)) {
                logger.info('llm_gateway_request_success', {
                    requestId,
                    tenantId: tid,
                    userId,
                    model: finalRoute.model,
                    provider: finalRoute.provider,
                    inputTokens: usage.inputTokens,
                    outputTokens: usage.outputTokens,
                    latencyMs,
                    operation,
                });

                await this.persistRequestLog(tid, {
                    requestId,
                    userId,
                    model: finalRoute.model,
                    provider: finalRoute.provider,
                    operation,
                    inputTokens: usage.inputTokens,
                    outputTokens: usage.outputTokens,
                    estimatedTokens: usage.totalTokens,
                    latencyMs,
                    status: 'success',
                });
            }

            if (this.metrics && config?.observability?.enableMetrics !== false) {
                this.metrics.recordRequest({
                    model: finalRoute.model,
                    provider: finalRoute.provider,
                    status: 'success',
                    latencyMs,
                    inputTokens: usage.inputTokens,
                    outputTokens: usage.outputTokens,
                });
            }

            return {
                ...result,
                usage,
                metadata: {
                    requestId,
                    latencyMs,
                    model: finalRoute.model,
                    provider: finalRoute.provider,
                },
            };
        } catch (error) {
            const latencyMs = Date.now() - startTime;
            
            logger.error('llm_gateway_request_error', {
                requestId,
                tenantId: tid,
                userId,
                model: request.model,
                error: error.message,
                code: error.code,
                latencyMs,
            });

            if (this.shouldPersistRequestLogs(config)) {
                await this.persistRequestLog(tid, {
                    requestId,
                    userId,
                    model: resolvedModel,
                    provider: resolvedProvider,
                    operation,
                    latencyMs,
                    status: 'error',
                    errorCode: error.code || 'UNKNOWN_ERROR',
                    dlpFindings: Array.isArray(error.findings) ? error.findings : null,
                });
            }

            if (this.metrics) {
                this.metrics.recordRequest({
                    model: resolvedModel,
                    provider: resolvedProvider || this.inferProvider(resolvedModel),
                    status: 'error',
                    errorCode: error.code,
                    latencyMs,
                });
            }

            throw error;
        }
    }

    async *invokeStream(request) {
        const { tenantId, userId, requestId = uuidv4(), operation } = request.metadata || {};
        const tid = requireTenantId(tenantId);
        const startTime = Date.now();
        let config = null;
        let resolvedModel = request.model;
        let resolvedProvider = this.inferProvider(request.model);
        
        const context = {
            tenantId: tid,
            userId,
            requestId,
            operation,
            startTime,
        };

        try {
            config = await this.getGatewayConfig(tid);
            const resolvedAssignedModel = await this.resolveAssignedModel(request, context);
            this.applyRuntimeConfigToRequest(request, config, context);
            const normalizedRequest = this.normalizeRequest(request);
            this.applyRoutingConfig(tid, config);
            const promptFailClosed = this.isFailClosed(config?.security?.promptInjection?.failMode, 'fail_closed');
            const outputFailClosed = this.isFailClosed(config?.security?.outputProtection?.failMode, 'fail_closed');

            try {
                const preFlight = await securityPipelineOrchestrator.preFlightChecks(request, context);
                if (!preFlight?.passed) {
                    const err = new Error(`Request blocked by security pre-flight checks (${preFlight?.failedAt || 'unknown'})`);
                    err.code = 'POLICY_BLOCKED';
                    err.policyId = `gateway_security.${preFlight?.failedAt || 'preflight'}`;
                    throw err;
                }
            } catch (error) {
                if (error?.code === 'POLICY_BLOCKED') throw error;
                logger.warn('llm_gateway_stream_preflight_checks_failed', {
                    tenantId: tid,
                    requestId,
                    error: error?.message || String(error),
                });
                if (promptFailClosed) {
                    const err = new Error('Request blocked: security pre-flight checks unavailable');
                    err.code = 'POLICY_BLOCKED';
                    err.policyId = 'gateway_security.preflight_unavailable';
                    throw err;
                }
            }

            try {
                await this.applyInputSecurity(normalizedRequest, config, context);
            } catch (error) {
                if (error?.code === 'POLICY_BLOCKED') throw error;
                logger.warn('llm_gateway_stream_input_security_failed', {
                    tenantId: tid,
                    requestId,
                    error: error?.message || String(error),
                });
                if (promptFailClosed) {
                    const err = new Error('Request blocked: input security check failed');
                    err.code = 'POLICY_BLOCKED';
                    err.policyId = 'gateway_security.input_security_failure';
                    throw err;
                }
            }

            if (this.policyEngine) {
                const policyResult = await this.policyEngine.evaluate(normalizedRequest, context);
                if (!policyResult.allowed) {
                    const err = new Error(`Request blocked by policy: ${policyResult.reason}`);
                    err.code = 'POLICY_BLOCKED';
                    throw err;
                }
            }

            if (config?.dlpEnabled !== false) {
                const dlpScanner = await this.getDLPScanner(tid);
                if (dlpScanner) {
                    const inputContent = this.extractContent(normalizedRequest.messages);
                    const dlpResult = await dlpScanner.scan(inputContent, { tenantId: tid });
                    
                    if (dlpResult.hasSensitiveData) {
                        const action = dlpResult.action || 'log';
                        await this.persistDlpLogs(tid, dlpResult, context);
                        
                        if (action === 'block') {
                            const err = new Error('Request blocked: sensitive data detected');
                            err.code = 'DLP_BLOCKED';
                            err.findings = dlpResult.findings.map(f => ({ type: f.type, count: 1 }));
                            throw err;
                        }

                        if (action === 'mask' && dlpResult.masked) {
                            normalizedRequest.messages = this.applyMasking(normalizedRequest.messages, dlpResult);
                        }
                    }
                }
            }

            const route = resolvedAssignedModel?.model?.provider && resolvedAssignedModel?.model?.modelName
                ? { model: resolvedAssignedModel.model.modelName, provider: resolvedAssignedModel.model.provider }
                : this.modelRouter
                    ? await this.modelRouter.resolve(normalizedRequest.model, context)
                    : { model: normalizedRequest.model, provider: this.inferProvider(normalizedRequest.model) };
            this.assertAllowedModel(config, route.model);
            if (!this.isModelEnabled(config, route.provider, route.model)) {
                const err = new Error(`Model ${route.model} is not enabled by gateway config`);
                err.code = 'POLICY_BLOCKED';
                throw err;
            }
            resolvedModel = route.model;
            resolvedProvider = route.provider;

            const adapter = this.getAdapter(route.provider);
            if (!adapter) {
                const err = new Error(`No adapter found for provider: ${route.provider}`);
                err.code = 'ADAPTER_NOT_FOUND';
                throw err;
            }

            let totalInputTokens = 0;
            let totalOutputTokens = 0;
            const outputFilter = new OutputFilter({
                ...(config?.security?.outputProtection || {}),
                threatLevel: config?.security?.threatLevel || 'moderate',
            });

            const streamGenerator = adapter.stream({
                ...normalizedRequest,
                model: route.model,
                ...this.withProviderConfig({}, resolvedAssignedModel?.model),
            });

            for await (const chunk of streamGenerator) {
                if (chunk.usage) {
                    totalInputTokens = chunk.usage.inputTokens || totalInputTokens;
                    totalOutputTokens = chunk.usage.outputTokens || totalOutputTokens;
                }
                let safeChunk = chunk;
                if (typeof chunk?.content === 'string' && chunk.content) {
                    try {
                        const scanResult = await outputFilter.scan(chunk.content, {});
                        if (!scanResult.clean) {
                            await outputFilter.logSecurityEvent(tid, context, scanResult);
                            if (scanResult.shouldBlock) {
                                const err = new Error('Response blocked by output protection policy');
                                err.code = 'POLICY_BLOCKED';
                                err.policyId = 'gateway_security.output_protection';
                                throw err;
                            }
                            if (scanResult.shouldMask) {
                                safeChunk = {
                                    ...chunk,
                                    content: outputFilter.mask(chunk.content, scanResult.findings),
                                };
                            }
                        }
                    } catch (error) {
                        if (error?.code === 'POLICY_BLOCKED') throw error;
                        logger.warn('llm_gateway_stream_output_protection_failed', {
                            tenantId: tid,
                            requestId,
                            error: error?.message || String(error),
                        });
                        if (outputFailClosed) {
                            const err = new Error('Response blocked: output protection failed');
                            err.code = 'POLICY_BLOCKED';
                            err.policyId = 'gateway_security.output_protection_failure';
                            throw err;
                        }
                    }
                }
                
                yield {
                    ...safeChunk,
                    metadata: {
                        requestId,
                        model: route.model,
                        provider: route.provider,
                    },
                };
            }

            const latencyMs = Date.now() - startTime;
            
            logger.info('llm_gateway_stream_complete', {
                requestId,
                tenantId: tid,
                userId,
                model: route.model,
                provider: route.provider,
                inputTokens: totalInputTokens,
                outputTokens: totalOutputTokens,
                latencyMs,
            });

            if (this.shouldPersistRequestLogs(config)) {
                await this.persistRequestLog(tid, {
                    requestId,
                    userId,
                    model: route.model,
                    provider: route.provider,
                    operation,
                    inputTokens: totalInputTokens,
                    outputTokens: totalOutputTokens,
                    estimatedTokens: totalInputTokens + totalOutputTokens,
                    latencyMs,
                    status: 'success',
                });
            }
        } catch (error) {
            const latencyMs = Date.now() - startTime;
            if (this.shouldPersistRequestLogs(config)) {
                await this.persistRequestLog(tid, {
                    requestId,
                    userId,
                    model: resolvedModel,
                    provider: resolvedProvider,
                    operation,
                    latencyMs,
                    status: 'error',
                    errorCode: error.code || 'UNKNOWN_ERROR',
                    dlpFindings: Array.isArray(error.findings) ? error.findings : null,
                });
            }
            throw error;
        }
    }

    normalizeRequest(request) {
        return {
            model: request.model,
            messages: request.messages || [],
            prompt: request.prompt,
            temperature: request.temperature,
            max_tokens: request.max_tokens,
            stream: request.stream || false,
            tools: request.tools,
            tool_choice: request.tool_choice,
        };
    }

    extractContent(messages) {
        if (!messages || !Array.isArray(messages)) return '';
        return messages
            .map(m => typeof m.content === 'string' ? m.content : JSON.stringify(m.content))
            .join('\n');
    }

    applyMasking(messages, dlpResult) {
        if (!dlpResult.masked || !Array.isArray(messages)) return messages;
        
        const originalContent = this.extractContent(messages);
        const maskedContent = dlpResult.masked;
        
        if (originalContent === maskedContent) return messages;

        return messages.map(msg => {
            if (typeof msg.content === 'string') {
                return {
                    ...msg,
                    content: this.applyMaskToText(msg.content, dlpResult.findings, originalContent, maskedContent),
                };
            }
            if (Array.isArray(msg.content)) {
                return {
                    ...msg,
                    content: msg.content.map(part => {
                        if (part.type === 'text' && typeof part.text === 'string') {
                            return {
                                ...part,
                                text: this.applyMaskToText(part.text, dlpResult.findings, originalContent, maskedContent),
                            };
                        }
                        return part;
                    }),
                };
            }
            return msg;
        });
    }

    applyMaskToText(text, findings, _originalContent, _maskedContent) {
        if (!text || typeof text !== 'string') return text;
        if (!Array.isArray(findings) || findings.length === 0) return text;

        let result = text;
        const sortedFindings = [...findings].sort((a, b) => (b.start || 0) - (a.start || 0));
        
        for (const finding of sortedFindings) {
            if (finding.match && finding.replacement) {
                result = result.split(finding.match).join(finding.replacement);
            } else if (finding.match) {
                const typeReplacements = {
                    email: '[EMAIL]',
                    phone: '[PHONE]',
                    credit_card: '[CREDIT_CARD]',
                    ssn: '[ID_NUMBER]',
                    api_key: '[API_KEY]',
                    custom_regex: '[REDACTED]',
                };
                const replacement = typeReplacements[finding.type] || '[REDACTED]';
                result = result.split(finding.match).join(replacement);
            }
        }
        
        return result;
    }

    getAdapter(provider) {
        this.ensureAdaptersReady();
        return this.adapters.get(provider) || this.adapters.get('openai');
    }

    inferProvider(model) {
        if (!model) return 'openai';
        const modelLower = model.toLowerCase();
        
        if (modelLower.includes('claude')) return 'anthropic';
        if (modelLower.includes('gpt') || modelLower.includes('o1') || modelLower.includes('o3')) return 'openai';
        if (modelLower.includes('deepseek')) return 'deepseek';
        if (modelLower.includes('minimax') || modelLower.includes('abab')) return 'minimax';
        if (modelLower.includes('qwen') || modelLower.includes('tongyi')) return 'tongyi';
        if (modelLower.includes('doubao')) return 'doubao';
        
        return 'openai';
    }
}

export const llmGatewayService = new LLMGatewayService();
export default llmGatewayService;
