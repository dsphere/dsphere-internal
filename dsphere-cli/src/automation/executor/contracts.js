/**
 * Shared contracts for CLI task orchestration.
 * These are lightweight runtime constants plus JSDoc typedefs.
 */

export const TASK_SOURCE = Object.freeze({
    CLI_USER: 'cli_user',
    QUEUED_SERVER_JOB: 'queued_server_job'
});

export const TASK_KIND = Object.freeze({
    MESSAGE: 'message',
    BROWSER_EXTENSION: 'browser_extension',
    WEB_CLI_RELAY: 'web_cli_relay',
    MULTI_PAGE_CRAWL: 'multi_page_crawl'
});

/**
 * @typedef {object} TaskSpec
 * @property {string} taskId
 * @property {string} source
 * @property {string} kind
 * @property {Record<string, any>} payload
 */

/**
 * @typedef {object} ExecutionPlan
 * @property {Array<{ source: string, commandName: string, args: string[] }>} commands
 * @property {string|null} [fallbackReason]
 */

/**
 * @typedef {object} JobResult
 * @property {boolean} ok
 * @property {string} taskId
 * @property {string} kind
 * @property {number} executedCount
 * @property {Array<Record<string, any>>} executions
 * @property {Record<string, any>} [meta]
 */

