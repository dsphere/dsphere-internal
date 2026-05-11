import {
    getActiveAiModelSummaries,
    getActiveAiModelRuntimeSecrets
} from '../planners/model-catalog/plannerModelCatalog.service.js';
import {
    matchCliSkillsForGoalByTaskType,
    createCliSkillPackageByTaskType,
    classifyCliAutomationTaskByType,
    planCrawlStrategyByType,
    planUnknownCliCommandByType,
    chatWebAssistantByType,
    planCodeCliCommandByType,
    planDomCleanerMarkdownByType,
    planTerminalCliCommandByType,
    planFilesystemCliCommandByType
} from '../planners/task-types/taskTypePlanners.service.js';
import {
    decideBrowserAutomationStep as decideBrowserAutomationStepImpl,
    planBrowserAutomationTask as planBrowserAutomationTaskImpl,
    planExtensionBridgeTask as planExtensionBridgeTaskImpl,
    planExtensionAutomationStep as planExtensionAutomationStepImpl,
    generateBrowserAutomationScript as generateBrowserAutomationScriptImpl
} from '../planners/browser-extension/browserExtensionPlanner.service.js';
import {
    planNavigatorStep as planNavigatorStepImpl,
    verifyNavigatorStep as verifyNavigatorStepImpl,
    planAndVerifyNavigatorStep as planAndVerifyNavigatorStepImpl,
    planNavigatorStepStreaming as planNavigatorStepStreamingImpl
} from '../planners/navigator/navigatorPlanner.service.js';

export { getActiveAiModelSummaries, getActiveAiModelRuntimeSecrets };

export const matchCliSkillsForGoal = async (payload = {}, fallbackUserId = null, tenantId) =>
    matchCliSkillsForGoalByTaskType(payload, fallbackUserId, tenantId);

export const createCliSkillPackage = async (payload = {}, tenantId) =>
    createCliSkillPackageByTaskType(payload, tenantId);

export const classifyCliAutomationTask = async (payload = {}) =>
    classifyCliAutomationTaskByType(payload);

export const planCrawlStrategy = async (payload = {}, tenantId) =>
    planCrawlStrategyByType(payload, tenantId);

export const planUnknownCliCommand = async (payload = {}, tenantId) =>
    planUnknownCliCommandByType(payload, tenantId);

export const chatWebAssistant = async (payload = {}, tenantId) =>
    chatWebAssistantByType(payload, tenantId);

export const planCodeCliCommand = async (payload = {}, tenantId) =>
    planCodeCliCommandByType(payload, tenantId);

export const planDomCleanerMarkdown = async (payload = {}, tenantId) =>
    planDomCleanerMarkdownByType(payload, tenantId);

export const planTerminalCliCommand = async (payload = {}, tenantId) =>
    planTerminalCliCommandByType(payload, tenantId);

export const planFilesystemCliCommand = async (payload = {}, tenantId) =>
    planFilesystemCliCommandByType(payload, tenantId);

export const decideBrowserAutomationStep = async (payload = {}, tenantId) =>
    decideBrowserAutomationStepImpl(payload, tenantId);

export const planBrowserAutomationTask = async (payload = {}, tenantId) =>
    planBrowserAutomationTaskImpl(payload, tenantId);

export const planExtensionBridgeTask = async (payload = {}, tenantId) =>
    planExtensionBridgeTaskImpl(payload, tenantId);

export const planExtensionAutomationStep = async (payload = {}, tenantId) =>
    planExtensionAutomationStepImpl(payload, tenantId);

export const generateBrowserAutomationScript = async (payload = {}, tenantId) =>
    generateBrowserAutomationScriptImpl(payload, tenantId);

export const planNavigatorStep = async (payload = {}, tenantId) =>
    planNavigatorStepImpl(payload, tenantId);

export const verifyNavigatorStep = async (payload = {}, tenantId) =>
    verifyNavigatorStepImpl(payload, tenantId);

export const planAndVerifyNavigatorStep = async (payload = {}, tenantId) =>
    planAndVerifyNavigatorStepImpl(payload, tenantId);

export const planNavigatorStepStreaming = (payload = {}, tenantId) =>
    planNavigatorStepStreamingImpl(payload, tenantId);
