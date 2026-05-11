const isFn = (value) => typeof value === 'function';

export const isValidRuntimeTool = (tool = {}) => {
    const name = String(tool?.name || '').trim();
    if (!name) return false;
    if (!Array.isArray(tool?.capabilities)) return false;
    if (!isFn(tool?.execute)) return false;
    if (!isFn(tool?.validate)) return false;
    return true;
};

export class RuntimeToolRegistry {
    constructor() {
        this.tools = new Map();
    }

    register(tool = {}) {
        if (!isValidRuntimeTool(tool)) {
            throw new Error('invalid_runtime_tool_contract');
        }
        const name = String(tool.name).trim();
        this.tools.set(name, tool);
        return this.tools.get(name);
    }

    get(name) {
        return this.tools.get(String(name || '').trim()) || null;
    }

    list() {
        return [...this.tools.values()];
    }
}

export const defaultRuntimeToolRegistry = new RuntimeToolRegistry();

export const createNoopRuntimeTool = (name, capabilities = []) => ({
    name: String(name || '').trim(),
    capabilities: Array.isArray(capabilities) ? capabilities : [],
    validate: () => true,
    async execute(input) {
        return { ok: true, tool: String(name || '').trim(), input };
    }
});

// Phase-4 compatibility adapters. Concrete implementations can replace these progressively.
for (const tool of [
    createNoopRuntimeTool('computer', ['desktop_click', 'desktop_type']),
    createNoopRuntimeTool('terminal', ['command_exec']),
    createNoopRuntimeTool('filesystem', ['read', 'write', 'list'])
]) {
    defaultRuntimeToolRegistry.register(tool);
}
