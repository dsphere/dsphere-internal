import os from 'os';
import { config } from '../config.js';
import { getSessionUserId } from '../sessionStore.js';

const getPrimaryMacAddress = () => {
    try {
        const interfaces = os.networkInterfaces();
        for (const [ifaceName, addrs] of Object.entries(interfaces)) {
            if (!Array.isArray(addrs)) continue;
            for (const addr of addrs) {
                const mac = String(addr?.mac || '').trim();
                if (!mac || mac === '00:00:00:00:00:00') continue;
                const isLoopback = addr.internal === true || ifaceName.toLowerCase().startsWith('lo');
                if (!isLoopback) return mac;
            }
        }
        return '';
    } catch {
        return '';
    }
};

const buildRuntimeMetadata = () => ({
    nodeVersion: process.version,
    pid: process.pid,
    platform: process.platform,
    arch: process.arch,
    cpuCores: os.cpus()?.length || 0,
    totalMemoryMb: Math.round((os.totalmem() || 0) / (1024 * 1024)),
    freeMemoryMb: Math.round((os.freemem() || 0) / (1024 * 1024)),
    uptimeSeconds: Math.round(process.uptime()),
    scheduler: {
        dynamicConcurrency: Boolean(config.schedulerDynamicConcurrencyEnabled),
        priorityScheduling: Boolean(config.schedulerPrioritySchedulingEnabled),
        creditPolicy: Boolean(config.schedulerCreditPolicyEnabled),
        globalLimit: Number(config.schedulerMaxConcurrentGlobal || 1),
        workerPoolSize: Number(config.schedulerWorkerPoolSize || 2)
    }
});

export class HeartbeatService {
    constructor(apiClient) {
        this.api = apiClient;
        this.timer = null;
        this.runnerAgentId = null;
        this.lastBeatAt = null;
        this.lastStatus = 'offline';
    }

    async beat(status = 'online') {
        const runner = await this.api.heartbeat({
            runnerAgentId: this.runnerAgentId || undefined,
            machineName: config.machineName,
            osType: config.osType,
            osVersion: config.osVersion,
            runnerVersion: config.runnerVersion,
            userId: getSessionUserId(),
            userRole: config.userRole,
            jobFolderPath: config.jobFolderPath,
            status,
            capabilities: {
                concurrency: Number(config.schedulerMaxConcurrentGlobal || 1),
                platform: process.platform,
                userRole: config.userRole,
                hostname: String(os.hostname() || '').trim(),
                macAddress: getPrimaryMacAddress()
            },
            runtimeMetadata: buildRuntimeMetadata()
        });
        this.runnerAgentId = runner?.id || this.runnerAgentId;
        this.lastBeatAt = new Date().toISOString();
        this.lastStatus = status;
        return runner;
    }

    start() {
        if (this.timer) return;
        this.timer = setInterval(async () => {
            try {
                await this.beat('online');
            } catch (error) {
                console.error('[Runner] heartbeat failed:', error.message);
            }
        }, config.heartbeatIntervalMs);
    }

    stop() {
        if (!this.timer) return;
        clearInterval(this.timer);
        this.timer = null;
        this.lastStatus = 'offline';
    }

    getStatus() {
        return {
            runnerAgentId: this.runnerAgentId,
            lastBeatAt: this.lastBeatAt,
            lastStatus: this.lastStatus,
            timerActive: Boolean(this.timer)
        };
    }
}
