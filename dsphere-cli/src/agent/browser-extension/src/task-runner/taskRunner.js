/**
 * Entry point for extension bridge handlers: maps `taskType` strings (e.g. `bridge.generic.web_task`)
 * to async implementations and re-exports workflow-recorder wiring for `background.js`.
 * Heavy logic lives in other `taskRunner*.js` modules; this file stays a small registry.
 */
export { setExtensionWorkflowRecorderApi, setExtensionCrawlHtmlApi } from './taskRunnerExtensionState.js';

import { runBridgeCliProbe, runBridgeCliRecord } from './taskRunnerBridgeMisc.js';
import { runDomExtractCsv, runCustomersExportCsv } from './taskRunnerDomExtractCsv.js';
import { runGenericWebTask } from './extensionWebTaskRunner.js';
import { runBridgeCrawlHtmlSession } from './taskRunnerCrawlHtml.js';
import executeMicroPlan from './microPlanExecutor.js';
import { executePlannedAction } from './taskRunnerInTabActions.js';
import { ensureTaskTab } from './taskRunnerTab.js';
import { throwIfTaskCancelled } from './taskRunnerCancel.js';

const runBridgeCliMicroPlan = async (task, context) => {
    throwIfTaskCancelled(context, null);
    const taskPayload = task?.taskPayload && typeof task.taskPayload === 'object' ? task.taskPayload : {};
    const actions = Array.isArray(taskPayload.actions) ? taskPayload.actions : [];
    const tabId = await ensureTaskTab(task);
    const micro = await executeMicroPlan({
        actions,
        tabId,
        executePlannedAction,
        shouldCancel: context?.shouldCancel
    });
    const action = taskPayload.action && typeof taskPayload.action === 'object'
        ? taskPayload.action
        : { type: 'bridge.cli.microPlan', actions };
    return {
        output: {
            format: 'json',
            columns: [],
            rows: [],
            metadata: {
                bridgeMicroPlanExecutor: true,
                microPlan: micro,
                actionResult: {
                    ok: micro.results.length < 1 || micro.results.every((r) => r.success),
                    ...micro
                }
            },
            artifacts: []
        }
    };
};

export const getTaskHandlerMap = () => ({
    'bridge.cli.probe': runBridgeCliProbe,
    'bridge.cli.record': runBridgeCliRecord,
    'bridge.generic.dom_extract_csv': runDomExtractCsv,
    'customers.export.csv': runCustomersExportCsv,
    'bridge.generic.web_task': runGenericWebTask,
    'bridge.cli.crawlHtml': runBridgeCrawlHtmlSession,
    'bridge.cli.microPlan': runBridgeCliMicroPlan
});
