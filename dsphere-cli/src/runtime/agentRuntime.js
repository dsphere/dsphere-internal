class RuntimeStateStore {
    constructor() {
        this.sessions = new Map();
    }

    startSession(sessionId, metadata = {}) {
        const key = String(sessionId || '').trim();
        if (!key) return null;
        const session = {
            sessionId: key,
            startedAt: Date.now(),
            updatedAt: Date.now(),
            metadata: metadata && typeof metadata === 'object' ? metadata : {},
            events: []
        };
        this.sessions.set(key, session);
        return session;
    }

    appendEvent(sessionId, event = {}) {
        const key = String(sessionId || '').trim();
        if (!key || !this.sessions.has(key)) return;
        const session = this.sessions.get(key);
        session.events.push({
            at: Date.now(),
            ...event
        });
        session.updatedAt = Date.now();
    }

    getSession(sessionId) {
        return this.sessions.get(String(sessionId || '').trim()) || null;
    }
}

class RuntimeObserver {
    constructor({ onEvent } = {}) {
        this.onEvent = typeof onEvent === 'function' ? onEvent : null;
    }

    emit(event = {}) {
        if (!this.onEvent) return;
        try {
            this.onEvent(event);
        } catch {
            // Keep runtime resilient; observer failures must not break execution.
        }
    }
}

class RuntimePlanner {
    constructor({ planStep } = {}) {
        this.planStep = typeof planStep === 'function' ? planStep : null;
    }

    async plan(input = {}) {
        if (!this.planStep) return input;
        return this.planStep(input);
    }
}

class RuntimeExecutor {
    constructor({ executeStep } = {}) {
        this.executeStep = typeof executeStep === 'function' ? executeStep : null;
    }

    async execute(input = {}) {
        if (!this.executeStep) return input;
        return this.executeStep(input);
    }
}

export class AgentRuntime {
    constructor({
        planner = new RuntimePlanner(),
        executor = new RuntimeExecutor(),
        state = new RuntimeStateStore(),
        observer = new RuntimeObserver()
    } = {}) {
        this.planner = planner;
        this.executor = executor;
        this.state = state;
        this.observer = observer;
    }

    async runSession({ sessionId, metadata = {}, input = {} } = {}) {
        const session = this.state.startSession(sessionId, metadata);
        const safeSessionId = session?.sessionId || String(sessionId || '').trim() || `runtime-${Date.now()}`;
        this.observer.emit({ type: 'runtime_session_started', sessionId: safeSessionId, metadata });
        this.state.appendEvent(safeSessionId, { type: 'runtime_session_started' });
        const planned = await this.planner.plan({ sessionId: safeSessionId, input, metadata });
        this.state.appendEvent(safeSessionId, { type: 'runtime_plan_ready' });
        this.observer.emit({ type: 'runtime_plan_ready', sessionId: safeSessionId });
        const executed = await this.executor.execute({ sessionId: safeSessionId, input: planned, metadata });
        this.state.appendEvent(safeSessionId, { type: 'runtime_session_completed' });
        this.observer.emit({ type: 'runtime_session_completed', sessionId: safeSessionId });
        return executed;
    }
}

export const createAgentRuntime = (options = {}) => new AgentRuntime(options);
