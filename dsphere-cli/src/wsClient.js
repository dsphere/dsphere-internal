import crypto from 'crypto';
import { WebSocket } from 'ws';
import { config } from './config.js';
import { mergeRunnerTenantIntoPayload } from './runnerTenantPayload.js';

const toWsUrl = (serverUrl) => {
    const parsed = new URL(serverUrl);
    parsed.protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    parsed.pathname = '/ws/dsphere-cli';
    parsed.search = '';
    return parsed.toString();
};

export class WsClient {
    constructor({ serverUrl = config.serverUrl } = {}) {
        this.url = toWsUrl(serverUrl);
        this.socket = null;
        this.connectPromise = null;
        this.pending = new Map();
        this.closeTimer = null;
    }

    async connect() {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            return this.socket;
        }
        if (this.connectPromise) return this.connectPromise;

        this.connectPromise = new Promise((resolve, reject) => {
            const socket = new WebSocket(this.url);
            const cleanup = () => {
                socket.off('open', onOpen);
                socket.off('error', onError);
            };
            const onOpen = () => {
                cleanup();
                this.socket = socket;
                socket.on('message', (raw) => this.onMessage(raw));
                socket.on('close', () => this.onClose());
                resolve(socket);
            };
            const onError = (error) => {
                cleanup();
                reject(error);
            };
            socket.once('open', onOpen);
            socket.once('error', onError);
        }).finally(() => {
            this.connectPromise = null;
        });

        return this.connectPromise;
    }

    onMessage(raw) {
        let message;
        try {
            message = JSON.parse(String(raw || '{}'));
        } catch {
            return;
        }
        const id = message?.id;
        if (!id || !this.pending.has(id)) return;

        if (message.stream && message.ok && !message.data) {
            const entry = this.pending.get(id);
            if (entry?.onEvent) entry.onEvent(message.event);
            return;
        }

        const entry = this.pending.get(id);
        this.pending.delete(id);
        clearTimeout(entry.timeout);
        if (message?.ok) {
            if (entry?.onComplete) entry.onComplete(message.data);
            else entry.resolve(message.data);
            return;
        }
        const err = new Error(String(message?.error || 'Unknown websocket error'));
        err.code = message?.code || 'internal_error';
        if (entry?.onError) entry.onError(err);
        else entry.reject(err);
    }

    onClose() {
        this.socket = null;
        const pendingEntries = Array.from(this.pending.values());
        this.pending.clear();
        pendingEntries.forEach((entry) => {
            clearTimeout(entry.timeout);
            entry.reject(new Error('WebSocket connection closed'));
        });
    }

    scheduleIdleClose() {
        if (this.closeTimer) clearTimeout(this.closeTimer);
        this.closeTimer = setTimeout(() => {
            if (this.pending.size > 0) return;
            if (this.socket && this.socket.readyState === WebSocket.OPEN) {
                this.socket.close(1000, 'idle');
            }
            this.socket = null;
        }, 30000);
    }

    close() {
        if (this.closeTimer) {
            clearTimeout(this.closeTimer);
            this.closeTimer = null;
        }
        if (this.socket) {
            try {
                this.socket.removeAllListeners();
                if (typeof this.socket.terminate === 'function') {
                    this.socket.terminate();
                } else {
                    this.socket.close(1000, 'manual-close');
                }
            } catch {
                // ignore close errors
            }
        }
        this.socket = null;
    }

    async request(action, payload = {}, timeoutMs = config.requestTimeoutMs) {
        const socket = await this.connect();
        const id = crypto.randomUUID();
        const timeout = setTimeout(() => {
            const entry = this.pending.get(id);
            if (!entry) return;
            this.pending.delete(id);
            entry.reject(new Error(`Request timeout for action: ${action}`));
        }, timeoutMs);

        const promise = new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject, timeout });
        });
        const mergedPayload = mergeRunnerTenantIntoPayload(payload);
        socket.send(JSON.stringify({
            id,
            action,
            payload: mergedPayload
        }));
        this.scheduleIdleClose();
        return promise;
    }

    requestStreaming(action, payload = {}, { timeoutMs = config.requestTimeoutMs, onEvent, onComplete, onError } = {}) {
        this.connect().then((socket) => {
            const id = crypto.randomUUID();
            const timeout = setTimeout(() => {
                const entry = this.pending.get(id);
                if (!entry) return;
                this.pending.delete(id);
                if (onError) onError(new Error(`Streaming request timeout: ${action}`));
            }, timeoutMs);
            this.pending.set(id, { resolve: () => {}, reject: () => {}, timeout, onEvent, onComplete, onError });
            const mergedPayload = mergeRunnerTenantIntoPayload(payload);
            socket.send(JSON.stringify({ id, action, payload: mergedPayload }));
            this.scheduleIdleClose();
        }).catch((err) => {
            if (onError) onError(err);
        });
    }
}
