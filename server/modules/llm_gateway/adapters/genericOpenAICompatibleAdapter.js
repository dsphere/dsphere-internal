import { OpenAIAdapter } from './openaiAdapter.js';
import { BaseAdapter } from './baseAdapter.js';

export class GenericOpenAICompatibleAdapter extends BaseAdapter {
    constructor(config = {}) {
        super({ ...config, name: config.name || 'generic' });
        this.openaiAdapter = new OpenAIAdapter(config);
    }

    supports(_model) {
        return true;
    }

    async send(request) {
        return this.openaiAdapter.send(request);
    }

    async *stream(request) {
        yield* this.openaiAdapter.stream(request);
    }

    normalizeUsage(rawUsage) {
        return this.openaiAdapter.normalizeUsage(rawUsage);
    }
}

export default GenericOpenAICompatibleAdapter;