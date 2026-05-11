/**
 * Mutable hook for the workflow recorder API: `background.js` calls `setExtensionWorkflowRecorderApi`
 * after `createWorkflowRecorder()` so `bridge.cli.record` tasks can start/stop recording without importing the background script.
 */
let extensionWorkflowRecorderApi = null;

export const setExtensionWorkflowRecorderApi = (api) => {
    extensionWorkflowRecorderApi = api && typeof api === 'object' ? api : null;
};

export const getExtensionWorkflowRecorderApi = () => extensionWorkflowRecorderApi;

/**
 * Mutable hook for the crawl HTML capture session API so `bridge.cli.crawlHtml` tasks
 * can start/stop crawl mode without circular imports to `background.js`.
 */
let extensionCrawlHtmlApi = null;

export const setExtensionCrawlHtmlApi = (api) => {
    extensionCrawlHtmlApi = api && typeof api === 'object' ? api : null;
};

export const getExtensionCrawlHtmlApi = () => extensionCrawlHtmlApi;
