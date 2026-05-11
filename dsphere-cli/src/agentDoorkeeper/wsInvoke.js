/**
 * Optional routing of CLI planner WebSocket calls through AgentDoorKeeper when
 * DSPHERE_DOORKEEPER=1 and DSPHERE_ORCH_SESSION_ID are set.
 */
import { getSessionUserId } from '../sessionStore.js';

const ROUTE_BY_ACTION = {
    'runner.cli.extension.planStep': 'extension.planStep',
    'runner.cli.browser.plan': 'browser.plan',
    'runner.cli.browser.step': 'browser.step',
    'runner.cli.browser.script': 'browser.script',
    'runner.cli.terminal.plan': 'terminal.plan',
    'runner.cli.filesystem.plan': 'filesystem.plan',
    'runner.cli.unknownCommand.plan': 'unknownCommand.plan',
    'runner.cli.code.plan': 'code.plan',
    'runner.cli.task.classify': 'task.classify',
    'runner.cli.skills.match': 'skills.match'
};

export const isDoorkeeperWsRoutingEnabled = () => {
    const v = String(process.env.DSPHERE_DOORKEEPER || '').trim().toLowerCase();
    return v === '1' || v === 'true' || v === 'yes';
};

export const getOrchestrationSessionId = () => String(process.env.DSPHERE_ORCH_SESSION_ID || '').trim();

/**
 * @param {import('../wsClient.js').WsClient} ws
 * @param {string} action
 * @param {object} payload
 * @param {number} [timeoutMs]
 */
export async function requestThroughDoorkeeperIfEnabled(ws, action, payload = {}, timeoutMs) {
    const sessionId = getOrchestrationSessionId();
    const route = ROUTE_BY_ACTION[action];
    const uid = String(payload?.userId || getSessionUserId() || '').trim();
    if (!isDoorkeeperWsRoutingEnabled() || !sessionId || !route || !uid) {
        return ws.request(action, payload, timeoutMs);
    }
    const innerPayload = { ...payload };
    return ws.request(
        'agent.doorkeeper.ai.invoke',
        {
            userId: uid,
            sessionId,
            route,
            innerPayload
        },
        timeoutMs
    );
}
