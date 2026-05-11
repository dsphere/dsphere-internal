export { default as llmGatewayRoutes } from './llmGateway.routes.js';
export { default as llmGatewayController } from './llmGateway.controller.js';
export { llmGatewayService } from './llmGateway.service.js';
export { default as modelCapabilitiesAdminRoutes } from './modelCapabilities.admin.routes.js';

export * from './adapters/index.js';
export * from './pipeline/index.js';
export * from './dlp/index.js';
export * from './policies/index.js';
export * from './routing/index.js';
export * from './observability/index.js';

import { llmGatewayService } from './llmGateway.service.js';
import { AdapterFactory } from './adapters/index.js';
import { setAdapter } from './adapters/sharedAdapterRegistry.js';
import { policyEngine } from './policies/index.js';
import { modelRouter } from './routing/index.js';
import { gatewayMetrics } from './observability/index.js';
import { DLPScanner, dlpPolicyService } from './dlp/index.js';

export function initializeLLMGateway(config = {}) {
    const factory = AdapterFactory.createDefault(config);

    const adapters = factory.getAll();

    // Register all adapters in shared registry for use by aiModelHelper.callAiModel*
    for (const [name, adapter] of adapters) {
        setAdapter(name, adapter);
    }

    llmGatewayService.setAdapters(adapters);
    llmGatewayService.setPolicyEngine(policyEngine);
    llmGatewayService.setModelRouter(modelRouter);
    llmGatewayService.setMetrics(gatewayMetrics);

    llmGatewayService.setDLPScannerFactory(async (tenantId) => {
        const policies = await dlpPolicyService.listEnabled(tenantId);
        return new DLPScanner(policies);
    });

    return llmGatewayService;
}
