const methodCache: Record<string, jest.Mock> = {};

const handler: ProxyHandler<Record<string, jest.Mock>> = {
    get(_target, prop: string) {
        if (prop === 'then' || prop === 'catch' || prop === 'finally') return undefined;
        if (!methodCache[prop]) {
            methodCache[prop] = jest.fn().mockResolvedValue([]);
        }
        return methodCache[prop];
    },
};

export const api = new Proxy({} as Record<string, jest.Mock>, handler);
