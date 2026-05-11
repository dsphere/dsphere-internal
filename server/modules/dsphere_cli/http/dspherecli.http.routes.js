import express from 'express';
import { requireAuthenticatedActor } from '../../../middleware/pageAccess.js';
import * as dspherecliHttpController from './dspherecli.http.controller.js';

const router = express.Router();

// dsphere-cli endpoints without /qa segment.
router.post('/dspherecli/heartbeat', dspherecliHttpController.upsertRunnerHeartbeat);
router.get('/dspherecli/runner-status', dspherecliHttpController.getRunnerAgentStatus);
router.get('/dspherecli/runner-agents', dspherecliHttpController.listRunnerAgents);
router.post('/dspherecli/jobs/next', dspherecliHttpController.leaseNextRunJob);
router.get('/dspherecli/config/list', dspherecliHttpController.listRunnerConfigs);
router.get('/dspherecli/config', dspherecliHttpController.getRunnerConfig);
router.put('/dspherecli/config', dspherecliHttpController.upsertRunnerConfig);
router.get('/dspherecli/local-projects', dspherecliHttpController.getRunnerLocalProjects);
router.post('/dspherecli/local-projects', dspherecliHttpController.upsertRunnerLocalProject);
router.get('/dspherecli/client-configs', dspherecliHttpController.getRunnerClientConfigs);
router.post('/dspherecli/client-configs', dspherecliHttpController.upsertRunnerClientConfig);
router.get('/dspherecli/browser-extension-configs', dspherecliHttpController.getBrowserExtensionConfigs);
router.post('/dspherecli/browser-extension-configs', dspherecliHttpController.upsertBrowserExtensionConfig);
router.get('/dspherecli/channels/health', dspherecliHttpController.getRunnerChannelsHealth);
router.post('/dspherecli/rdtask-jobs', dspherecliHttpController.createRunnerRdtaskJob);
router.post('/dspherecli/rule-scan-jobs', dspherecliHttpController.createRunnerRuleScanJob);
router.post('/dspherecli/coding-instruction', dspherecliHttpController.convertRunnerRequirementToInstruction);
router.get('/dspherecli/vibe-coding-rules', dspherecliHttpController.getVibeCodingRulesConfig);
router.put('/dspherecli/vibe-coding-rules', dspherecliHttpController.upsertVibeCodingRulesConfig);
router.get('/dspherecli/vibe-code-agents', dspherecliHttpController.listVibeCodeAgentsHttp);
router.post('/dspherecli/vibe-code-agents', dspherecliHttpController.upsertVibeCodeAgentHttp);
router.delete('/dspherecli/vibe-code-agents/:id', dspherecliHttpController.deleteVibeCodeAgentHttp);
router.post('/dspherecli/vibe-code-agents/:id/test-connection', requireAuthenticatedActor, dspherecliHttpController.testVibeCodeAgentConnectionHttp);
router.post('/dspherecli/vibe-code-agents/sync-now', requireAuthenticatedActor, dspherecliHttpController.requestVibeCodeAgentSyncHttp);
router.get('/dspherecli/vibe-coding-global-rules', dspherecliHttpController.listVibeCodingGlobalRulesHttp);
router.post('/dspherecli/vibe-coding-global-rules', dspherecliHttpController.createVibeCodingGlobalRuleHttp);
router.put('/dspherecli/vibe-coding-global-rules/:id', dspherecliHttpController.updateVibeCodingGlobalRuleHttp);
router.delete('/dspherecli/vibe-coding-global-rules/:id', dspherecliHttpController.deleteVibeCodingGlobalRuleHttp);
router.post('/dspherecli/web-cli-assistant/plan', requireAuthenticatedActor, dspherecliHttpController.planWebCliAssistant);
router.post('/dspherecli/web-cli-assistant/chat', requireAuthenticatedActor, dspherecliHttpController.chatWebAssistant);
router.post('/dspherecli/web-cli-relay/enqueue', requireAuthenticatedActor, dspherecliHttpController.enqueueWebCliRelay);
router.get('/dspherecli/web-cli-relay/status', requireAuthenticatedActor, dspherecliHttpController.getWebCliRelayStatus);
router.post('/dspherecli/web-cli-relay/cancel', requireAuthenticatedActor, dspherecliHttpController.cancelWebCliRelay);

router.post('/dspherecli/memory/ingest', dspherecliHttpController.ingestCliMemoryItems);
router.get('/dspherecli/memory/query', dspherecliHttpController.queryCliMemoryItems);
router.get('/dspherecli/memory/hints', dspherecliHttpController.queryCliMemoryHints);
router.post('/dspherecli/memory/feedback', dspherecliHttpController.upsertCliMemoryFeedback);
router.post('/dspherecli/memory/sync-batch', dspherecliHttpController.syncCliMemoryBatch);
router.post('/dspherecli/memory/ingest-interaction', dspherecliHttpController.ingestCliMemoryItems);
router.get('/dspherecli/automation-runs', dspherecliHttpController.listCliAutomationRuns);
router.get('/dspherecli/automation-runs/:sessionId', dspherecliHttpController.getCliAutomationRunDetail);
router.post('/dspherecli/memory-cache/sync', dspherecliHttpController.syncCliMemoryCache);
router.get('/dspherecli/memory-cache', dspherecliHttpController.listCliMemoryCache);
router.get('/dspherecli/memory-cache/pull', dspherecliHttpController.pullCliMemoryCache);
router.delete('/dspherecli/memory-cache/:id', dspherecliHttpController.deleteCliMemoryCacheEntry);
router.get('/dspherecli/memory-cache/:id/shared-users', dspherecliHttpController.getCliMemoryCacheSharedUsers);
router.post('/dspherecli/memory-cache/:id/share', dspherecliHttpController.shareCliMemoryCacheEntry);
router.post('/dspherecli/extension-bridge/tasks', dspherecliHttpController.createExtensionBridgeTask);
router.post('/dspherecli/extension-bridge/plan', dspherecliHttpController.planExtensionBridgeTask);
router.get('/dspherecli/extension-bridge/tasks/:id', dspherecliHttpController.getExtensionBridgeTask);
router.post('/dspherecli/extension-bridge/tasks/claim', dspherecliHttpController.claimExtensionBridgeTask);
router.post('/dspherecli/extension-bridge/tasks/:id/heartbeat', dspherecliHttpController.heartbeatExtensionBridgeTask);
router.post('/dspherecli/extension-bridge/tasks/:id/cli-planner-step-request', dspherecliHttpController.submitExtensionCliPlannerStepRequest);
router.post('/dspherecli/extension-bridge/tasks/:id/cli-planner-step-response', dspherecliHttpController.submitExtensionCliPlannerStepResponse);
router.post('/dspherecli/extension-bridge/tasks/:id/complete', dspherecliHttpController.completeExtensionBridgeTask);
router.post('/dspherecli/extension-bridge/tasks/:id/cancel', dspherecliHttpController.cancelExtensionBridgeTask);
router.post(
    '/dspherecli/extension-bridge/tasks/:id/planner-dom-cache/release',
    dspherecliHttpController.releaseExtensionBridgePlannerDomCache
);
router.post('/dspherecli/extension-bridge/tasks/:id/fail', dspherecliHttpController.failExtensionBridgeTask);
router.post('/dspherecli/extension-bridge/workers/register', dspherecliHttpController.registerExtensionBridgeWorker);

router.post('/dspherecli/crawl-html-sessions', dspherecliHttpController.createCrawlHtmlSession);
router.get('/dspherecli/crawl-html-sessions/active', dspherecliHttpController.findActiveCrawlHtmlSession);
router.get('/dspherecli/crawl-html-sessions/:id', dspherecliHttpController.getCrawlHtmlSession);
router.post('/dspherecli/crawl-html-sessions/:id/pages', dspherecliHttpController.ingestCrawlHtmlPage);
router.get('/dspherecli/crawl-html-sessions/:id/pages/pending', dspherecliHttpController.getCrawlHtmlPendingPages);
router.post('/dspherecli/crawl-html-sessions/:id/log', dspherecliHttpController.appendCrawlHtmlSessionLog);
router.post('/dspherecli/crawl-html-sessions/:id/pages/:pageId/archived', dspherecliHttpController.markCrawlHtmlPageArchived);
router.post('/dspherecli/crawl-html-sessions/:id/pages/:pageId/capture-complete', dspherecliHttpController.markCrawlHtmlPageCaptureComplete);
router.post('/dspherecli/crawl-html-sessions/:id/stop', dspherecliHttpController.stopCrawlHtmlSession);

router.post('/dspherecli/browser-recordings', dspherecliHttpController.createBrowserWorkflowRecording);
router.get('/dspherecli/browser-recordings', dspherecliHttpController.listBrowserWorkflowRecordings);
router.get('/dspherecli/browser-recordings/planner-context', dspherecliHttpController.getBrowserRecordingsPlannerContext);
router.get('/dspherecli/browser-recordings/replay-candidate', dspherecliHttpController.getBrowserWorkflowReplayCandidate);
router.get('/dspherecli/browser-recordings/:id', dspherecliHttpController.getBrowserWorkflowRecordingById);
router.delete('/dspherecli/browser-recordings/:id', dspherecliHttpController.deleteBrowserWorkflowRecordingById);

router.post('/runs', dspherecliHttpController.createTestRun);
router.get('/runs', dspherecliHttpController.getTestRuns);
router.get('/runs/:id', dspherecliHttpController.getTestRunById);
router.get('/test-cases/:id/runs', dspherecliHttpController.getTestRunsByTestCaseId);
router.post('/runs/:id/complete', dspherecliHttpController.completeRunJob);
router.post('/runs/:id/rerun', dspherecliHttpController.rerunTestRun);
router.post('/runs/:id/artifacts', dspherecliHttpController.addRunArtifact);
router.delete('/runs/:id', dspherecliHttpController.deleteRunJob);

export default router;
