/**
 * Shared Adapter Registry
 *
 * A singleton registry that holds LLM adapters for use by both:
 * - llmGatewayService (scenario A: predefined tools)
 * - aiModelHelper.callAiModel* (scenario B: conversational AI)
 *
 * Usage:
 *   import { setAdapter, getAdapter } from './sharedAdapterRegistry.js';
 *
 *   // In initializeLLMGateway():
 *   setAdapter('minimax', minimaxAdapter);
 *
 *   // In callAiModelWithTools():
 *   const adapter = getAdapter(aiModel.provider);
 */

const registry = new Map();

export function setAdapter(name, adapter) {
    registry.set(String(name).toLowerCase(), adapter);
}

export function getAdapter(name) {
    return registry.get(String(name || '').toLowerCase()) || null;
}

export function hasAdapter(name) {
    return registry.has(String(name || '').toLowerCase());
}

export function getAllAdapters() {
    return registry;
}

export default { setAdapter, getAdapter, hasAdapter, getAllAdapters };
