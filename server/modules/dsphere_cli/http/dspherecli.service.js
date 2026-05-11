/**
 * DSphere CLI / runner integration — stable public API for HTTP, WS, and internal callers.
 * Implementation lives in focused modules beside this file.
 */

export { convertRequirementToAiCodingInstruction } from '../runner/dspherecli.codingInstruction.service.js';

export {
    upsertRunnerHeartbeat,
    getRunnerAgentStatus,
    listRunnerAgents,
    getRunnerConfig,
    listRunnerConfigs,
    upsertRunnerConfig,
    getRunnerLocalProjects,
    upsertRunnerLocalProject,
    getRunnerClientConfigs,
    upsertRunnerClientConfig,
    getBrowserExtensionConfigs,
    upsertBrowserExtensionConfig,
    createRunnerRdtaskJob,
    createRunnerRuleScanJob,
    leaseNextRunnerRuleScanJob,
    completeRunnerRuleScanJob,
    failRunnerRuleScanJob,
    getRunnerChannelsHealth,
    leaseNextRunJob
} from '../runner/dspherecli.runner.service.js';

export {
    getActiveAiModelSummaries,
    getActiveAiModelRuntimeSecrets,
    matchCliSkillsForGoal,
    createCliSkillPackage,
    classifyCliAutomationTask,
    planCrawlStrategy,
    planUnknownCliCommand,
    chatWebAssistant,
    planCodeCliCommand,
    planTerminalCliCommand,
    planFilesystemCliCommand,
    planDomCleanerMarkdown,
    decideBrowserAutomationStep,
    planBrowserAutomationTask,
    planExtensionBridgeTask,
    planExtensionAutomationStep,
    generateBrowserAutomationScript,
    planNavigatorStep,
    verifyNavigatorStep,
    planAndVerifyNavigatorStep,
    planNavigatorStepStreaming
} from '../planner/dspherecli.planner.service.js';

export {
    getVibeCodingRulesConfig,
    upsertVibeCodingRulesConfig,
    listVibeCodeAgentsForUser,
    getVibeCodeAgentByIdForUser,
    upsertVibeCodeAgent,
    syncDetectedVibeCodeAgents,
    deleteVibeCodeAgent,
    listGlobalVibeRules,
    createGlobalVibeRule,
    updateGlobalVibeRule,
    deleteGlobalVibeRule,
    isGlobalVibeRuleActive
} from '../vibe/dspherecli.vibeCoding.service.js';

export {
    ingestCliMemoryItems,
    queryCliMemoryItems,
    queryCliMemoryHints,
    upsertCliMemoryFeedback,
    syncCliMemoryBatch,
    requestCliMemoryErase,
    confirmCliMemoryErase
} from '../memory/dspherecli.cliMemory.facade.js';
