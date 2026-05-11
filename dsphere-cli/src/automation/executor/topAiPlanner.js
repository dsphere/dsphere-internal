import { requestThroughDoorkeeperIfEnabled } from '../../agentDoorkeeper/wsInvoke.js';
import { getSessionTenantId } from '../../sessionStore.js';
import { executeExtensionPlanStepRpc } from '../../agent/extensionWebTaskPlanner.js';

export class TopAiPlanner {
    /**
     * @param {{ ws: { request: (action: string, payload?: object, timeoutMs?: number) => Promise<unknown> }, session?: object | null }} opts
     */
    constructor({ ws, session = null }) {
        this.ws = ws;
        this.session = session;
    }

    /**
     * Server/CLI-side `extension.planStep` call — same contract as the browser extension worker uses
     * (`runner.cli.extension.planStep` or DoorKeeper `agent.doorkeeper.ai.invoke` + `extension.planStep`).
     *
     * Direction: the extension should only perform browser actions (navigate, DOM capture/clean, click, scroll, …);
     * the planner loop moves here (and/or server) so the worker receives explicit `nextAction` payloads from CLI/Relay.
     */
    async extensionPlanStepRpc(params) {
        const session = this.session;
        const context = {
            session,
            wsRequest: async ({ session: sess, action, payload, timeoutMs }) => {
                const s = sess || session;
                const merged = {
                    ...payload,
                    userId: payload?.userId ?? s?.user?.id ?? s?.user?.userId ?? null
                };
                const tid = String(
                    merged.tenantId || getSessionTenantId() || s?.user?.tenantId || ''
                ).trim();
                if (tid) merged.tenantId = tid;
                return this.ws.request(action, merged, timeoutMs);
            }
        };
        return executeExtensionPlanStepRpc({
            ...params,
            context
        });
    }

    async planUnknownCommand({
        userId,
        cliHelpCatalog,
        commandText,
        preferredCategory = 'plan',
        automationProfile
    }) {
        return await requestThroughDoorkeeperIfEnabled(
            this.ws,
            'runner.cli.unknownCommand.plan',
            {
                userId,
                cliHelpCatalog,
                commandText,
                preferredCategory,
                automationProfile
            },
            Math.max(config.requestTimeoutMs, 60_000)
        );
    }
}

