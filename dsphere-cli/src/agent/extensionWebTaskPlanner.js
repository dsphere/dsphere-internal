/**
 * Browser-extension web task — AI plan step over WebSocket (`runner.cli.extension.planStep` or DoorKeeper invoke).
 *
 * Canonical planner transport for `bridge.generic.web_task`. The MV3 worker should remain an **executor**
 * (tabs, DOM capture, click/scroll/type/wait); this module is the shared **planStep** client so the same
 * logic can run from the extension today and from the CLI `TopAiPlanner` once page context is relayed via bridge.
 *
 * @param {object} options
 * @param {{ session?: object, wsRequest: function }} options.context - Same shape as extension task `context`
 * @param {string} [options.orchestrationSessionId]
 * @param {object} options.planPayload - Server `extension.planStep` body
 * @param {number} options.planStepWsTimeoutMs
 * @param {number} options.step
 * @param {number} options.domAttempt
 * @param {function} [options.reportProgress] - async (event) => void
 * @param {number} options.planStepProgressTickMs
 * @returns {Promise<object>} planner JSON response
 */
export const executeExtensionPlanStepRpc = async ({
    context,
    orchestrationSessionId,
    planPayload,
    planStepWsTimeoutMs,
    step,
    domAttempt,
    reportProgress,
    planStepProgressTickMs
}) => {
    const startedAt = Date.now();
    const traceId = String(planPayload?.traceId || planPayload?.correlationId || '').trim() || null;
    const send = (event) => {
        if (typeof reportProgress === 'function') {
            void reportProgress(event);
        }
    };
    send({
        type: 'planner_plan_step_started',
        step,
        message: 'Planner planStep started',
        payload: {
            traceId,
            domAttempt,
            plannerDomSupply: planPayload.plannerDomSupply,
            hasScreenshot: Boolean(planPayload?.imageInput?.dataBase64),
            doorkeeper: Boolean(orchestrationSessionId)
        }
    });
    let tickTimer = null;
    if (planStepProgressTickMs > 0) {
        tickTimer = setInterval(() => {
            send({
                type: 'planner_plan_step_waiting',
                step,
                message: 'Waiting for planner AI response',
                payload: { elapsedMs: Date.now() - startedAt, traceId }
            });
        }, planStepProgressTickMs);
    }
    let plannerResponse;
    let caught;
    try {
        plannerResponse = orchestrationSessionId
            ? await context.wsRequest({
                session: context.session,
                action: 'agent.doorkeeper.ai.invoke',
                payload: {
                    userId: context.session?.user?.id ?? context.session?.user?.userId,
                    sessionId: orchestrationSessionId,
                    route: 'extension.planStep',
                    innerPayload: planPayload
                },
                timeoutMs: planStepWsTimeoutMs
            })
            : await context.wsRequest({
                session: context.session,
                action: 'runner.cli.extension.planStep',
                payload: planPayload,
                timeoutMs: planStepWsTimeoutMs
            });
    } catch (err) {
        caught = err;
    } finally {
        if (tickTimer) clearInterval(tickTimer);
        const durationMs = Date.now() - startedAt;
        send({
            type: 'planner_plan_step_finished',
            step,
            message: caught ? 'Planner planStep failed' : 'Planner planStep completed',
            payload: {
                traceId,
                durationMs,
                llmLatencyMs: Number.isFinite(Number(plannerResponse?.llmLatencyMs))
                    ? Number(plannerResponse.llmLatencyMs)
                    : undefined,
                ok: !caught,
                errorCode: caught?.code ? String(caught.code) : undefined,
                errorMessage: caught ? String(caught.message || caught).slice(0, 500) : undefined
            }
        });
    }
    if (caught) throw caught;
    return plannerResponse;
};
