/**
 * Scheduler diagnostics command.
 *
 * `dsphere scheduler status [--json]`
 *
 * Reads the scheduler status snapshot written by the daemon poller
 * and displays queue depth, in-flight counts, limits, and policy.
 */

import fs from 'fs';
import path from 'path';
import { config } from '../../../config.js';
import {
    printJson, printSection, printKv, printWarn, printHint,
    c, S, BOLD, WHITE, GRAY, BR_GREEN, BR_YELLOW, BR_CYAN, BR_RED
} from '../../ui/console.js';

const SCHEDULER_STATUS_FILE = '.scheduler-status.json';

const resolveStatusPath = () => path.join(config.workspaceDir, SCHEDULER_STATUS_FILE);

/**
 * Read the latest scheduler status snapshot from disk.
 * Returns null if the file doesn't exist or is unparseable.
 */
export const readSchedulerSnapshot = () => {
    try {
        const raw = fs.readFileSync(resolveStatusPath(), 'utf8');
        return JSON.parse(raw);
    } catch {
        return null;
    }
};

/**
 * Write a scheduler status snapshot to disk (called from JobPoller).
 */
export const writeSchedulerSnapshot = (status) => {
    try {
        const dir = path.dirname(resolveStatusPath());
        fs.mkdirSync(dir, { recursive: true });
        const payload = {
            ...status,
            snapshotAt: new Date().toISOString()
        };
        fs.writeFileSync(resolveStatusPath(), JSON.stringify(payload, null, 2), 'utf8');
    } catch {
        // best-effort
    }
};

const colorChannel = (channel, inFlight, limit) => {
    if (inFlight >= limit) return c(BR_RED, `${inFlight}/${limit}`);
    if (inFlight > 0) return c(BR_YELLOW, `${inFlight}/${limit}`);
    return c(BR_GREEN, `${inFlight}/${limit}`);
};

export const cmdSchedulerStatus = async ({ flags }) => {
    const snapshot = readSchedulerSnapshot();

    if (!snapshot) {
        if (flags?.json) {
            printJson({ ok: false, error: 'no_scheduler_status', message: 'No scheduler status snapshot found. Is the daemon running?' });
            return;
        }
        printWarn('No scheduler status snapshot found. Is the daemon running?');
        printHint('Start the daemon with `dsphere start` and wait for the first poll cycle.');
        return;
    }

    if (flags?.json) {
        printJson(snapshot);
        return;
    }

    const sched = snapshot.scheduler || {};
    const vibeCodeAgentSync = snapshot.vibeCodeAgentSync || {};
    const inFlight = sched.inFlightByChannel || {};
    const limits = sched.limits || {};
    const weights = sched.weights || {};
    const policy = sched.policy || {};

    printSection('Scheduler Status');
    printKv('Daemon Running', snapshot.running ? c(BR_GREEN, 'yes') : c(BR_RED, 'no'));
    printKv('Last Activity', snapshot.lastActivityAt ? c(WHITE, snapshot.lastActivityAt) : c(GRAY, '-'));
    printKv('Snapshot At', snapshot.snapshotAt ? c(GRAY, snapshot.snapshotAt) : c(GRAY, '-'));
    printKv('Global In-Flight', c(WHITE, `${sched.inFlightTotal || 0}/${limits.global || 1}`));
    printKv('Worker Pool', c(WHITE, String(limits.workerPoolSize || '-')));
    printKv('Agent Sync Last', vibeCodeAgentSync.lastSyncAt ? c(WHITE, vibeCodeAgentSync.lastSyncAt) : c(GRAY, '-'));
    printKv(
        'Agent Sync Count',
        Number.isFinite(Number(vibeCodeAgentSync.lastDetectedCount))
            ? c(WHITE, String(Number(vibeCodeAgentSync.lastDetectedCount)))
            : c(GRAY, '-')
    );

    printSection('Channel Status');
    const channels = ['webCliRelay', 'manual', 'ruleScan', 'rdtask', 'skillInstall', 'qaRun'];
    for (const ch of channels) {
        const inf = Number(inFlight[ch] || 0);
        const lim = Number(limits[ch] || 1);
        const wt = Number(weights[ch] || 1);
        printKv(
            ch.padEnd(14),
            `${colorChannel(ch, inf, lim)}  ${c(GRAY, `weight=${wt}`)}`
        );
    }

    printSection('Policy');
    printKv('Dynamic Concurrency', policy.dynamicConcurrencyEnabled ? c(BR_GREEN, 'enabled') : c(GRAY, 'disabled'));
    printKv('Priority Scheduling', policy.prioritySchedulingEnabled ? c(BR_GREEN, 'enabled') : c(GRAY, 'disabled'));
    printKv('Credit Policy', policy.creditPolicyEnabled ? c(BR_GREEN, 'enabled') : c(GRAY, 'disabled'));

    if (snapshot.currentJob) {
        printSection('Current Job');
        printKv('Type', c(BR_CYAN, String(snapshot.currentJob.type || '-')));
        printKv('ID', c(WHITE, String(snapshot.currentJob.id || '-')));
    }

    console.log('');
};
