/**
 * Structured plan/result schema for the message pipeline.
 *
 * All intent, plan, and result objects use these shapes so they can be
 * logged, replayed, and tested as structured data.
 */

/**
 * @typedef {Object} IntentAnalysis
 * @property {string} messageText         - original user message
 * @property {boolean} isAutomationTask   - task-classifier flag
 * @property {string} primaryRoute        - e.g. 'browser', 'computer', 'file', 'terminal', 'coding-agent'
 * @property {number} confidence          - 0-1
 * @property {boolean} isMultiAgent       - requires more than one command
 * @property {boolean} isCrawlBrowserChain
 * @property {boolean} isAdaptiveBrowser
 * @property {boolean} isManualIntent
 * @property {boolean} isCodingIntent
 * @property {Object|null} automationProfile
 */

/**
 * @typedef {Object} RunnableCommand
 * @property {string} source        - human-readable description of origin
 * @property {string} commandName   - dsphere subcommand (e.g. 'browser', 'computer')
 * @property {string[]} args        - argv after the subcommand
 */

/**
 * @typedef {Object} CommandPlan
 * @property {RunnableCommand[]} commands
 * @property {string} routedBy          - 'classification' | 'deterministic' | 'planner' | 'fallback' | 'adaptive'
 * @property {string|null} fallbackReason
 * @property {Object|null} aiWorker     - { provider, modelName }
 * @property {Object|null} rawPlannerOutput
 */

/**
 * @typedef {Object} ExecutionResult
 * @property {string} source
 * @property {string} commandName
 * @property {string[]} args
 * @property {number} code
 * @property {string|null} signal
 * @property {number} elapsedMs
 * @property {string} stdout
 * @property {string} stderr
 * @property {string|null} taskSessionId
 * @property {boolean} [skipped]
 */

/**
 * @typedef {Object} PipelineResult
 * @property {boolean} ok
 * @property {string} message
 * @property {string} routedBy
 * @property {string|null} fallbackReason
 * @property {Object|null} automationProfile
 * @property {number} executedCount
 * @property {ExecutionResult[]} executions
 * @property {Object} [checkpoint]
 */

export const createIntentAnalysis = (overrides = {}) => ({
    messageText: '',
    isAutomationTask: false,
    primaryRoute: '',
    confidence: 0,
    isMultiAgent: false,
    isCrawlBrowserChain: false,
    isAdaptiveBrowser: false,
    isManualIntent: false,
    isCodingIntent: false,
    automationProfile: null,
    ...overrides
});

export const createCommandPlan = (overrides = {}) => ({
    commands: [],
    routedBy: 'unknown',
    fallbackReason: null,
    aiWorker: null,
    rawPlannerOutput: null,
    ...overrides
});

export const createPipelineResult = (overrides = {}) => ({
    ok: false,
    message: '',
    routedBy: 'unknown',
    fallbackReason: null,
    automationProfile: null,
    executedCount: 0,
    executions: [],
    ...overrides
});
