import { OpenAIAdapter } from './openaiAdapter.js';
import { AnthropicAdapter } from './anthropicAdapter.js';
import { MinimaxAdapter } from './minimaxAdapter.js';
import { TongyiAdapter } from './tongyiAdapter.js';
import { GenericOpenAICompatibleAdapter } from './genericOpenAICompatibleAdapter.js';

export { GenericOpenAICompatibleAdapter };

export class AdapterFactory {
    constructor() {
        this.adapters = new Map();
        this.defaultAdapter = null;
    }

    register(name, adapter) {
        this.adapters.set(name, adapter);
    }

    setDefault(adapter) {
        this.defaultAdapter = adapter;
    }

    get(name) {
        return this.adapters.get(name) || this.defaultAdapter;
    }

    getForModel(model) {
        for (const [_name, adapter] of this.adapters) {
            if (adapter.supports(model)) {
                return adapter;
            }
        }
        return this.defaultAdapter;
    }

    getAll() {
        return this.adapters;
    }

    static createDefault(config = {}) {
        const factory = new AdapterFactory();
        
        const openaiAdapter = new OpenAIAdapter({
            apiKey: config.openaiApiKey || process.env.OPENAI_API_KEY,
            baseURL: config.openaiBaseURL || process.env.OPENAI_BASE_URL,
            timeout: config.timeout,
            maxRetries: config.maxRetries,
        });
        factory.register('openai', openaiAdapter);

        const anthropicAdapter = new AnthropicAdapter({
            apiKey: config.anthropicApiKey || process.env.ANTHROPIC_API_KEY,
            baseURL: config.anthropicBaseURL || process.env.ANTHROPIC_BASE_URL,
            timeout: config.timeout,
            maxRetries: config.maxRetries,
        });
        factory.register('anthropic', anthropicAdapter);

        const deepseekAdapter = new GenericOpenAICompatibleAdapter({
            name: 'deepseek',
            apiKey: config.deepseekApiKey || process.env.DEEPSEEK_API_KEY,
            baseURL: config.deepseekBaseURL || process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1',
            timeout: config.timeout,
            maxRetries: config.maxRetries,
        });
        factory.register('deepseek', deepseekAdapter);

        const minimaxAdapter = new MinimaxAdapter({
            name: 'minimax',
            apiKey: config.minimaxApiKey || process.env.MINIMAX_API_KEY,
            baseURL: config.minimaxBaseURL || process.env.MINIMAX_BASE_URL,
            timeout: config.timeout,
            maxRetries: config.maxRetries,
        });
        factory.register('minimax', minimaxAdapter);

        const tongyiAdapter = new TongyiAdapter({
            name: 'tongyi',
            apiKey: config.tongyiApiKey || process.env.TONGYI_API_KEY,
            baseURL: config.tongyiBaseURL || process.env.TONGYI_BASE_URL,
            timeout: config.timeout,
            maxRetries: config.maxRetries,
        });
        factory.register('tongyi', tongyiAdapter);

        const doubaoAdapter = new GenericOpenAICompatibleAdapter({
            name: 'doubao',
            apiKey: config.doubaoApiKey || process.env.DOUBAO_API_KEY,
            baseURL: config.doubaoBaseURL || process.env.DOUBAO_BASE_URL,
            timeout: config.timeout,
            maxRetries: config.maxRetries,
        });
        factory.register('doubao', doubaoAdapter);

        factory.setDefault(openaiAdapter);
        
        return factory;
    }
}

export default AdapterFactory;
