export const createCrawlMessageHandlers = ({
    crawlHtmlSession,
    enableIncrementalCapturePolling,
    disableIncrementalCapturePolling,
    setActionBadge,
    requestCancelRunningTask,
    postUserCancelRequest,
    cancelActiveWebCliRelayForCrawlStop,
    forceStopServerCrawlSession
} = {}) => ({
    'crawlHtml.start': async ({ message }) => {
        const wsArg = message?.payload?.workspaceId;
        const batchUrlsArg = Array.isArray(message?.payload?.urls) ? message.payload.urls : null;
        const started = await crawlHtmlSession.startSession({
            workspaceId: wsArg
        });
        await enableIncrementalCapturePolling();
        await setActionBadge({});
        if (batchUrlsArg && batchUrlsArg.length > 0) {
            void crawlHtmlSession.startBatchCrawl(batchUrlsArg);
        }
        return started;
    },
    'crawlHtml.stop': async () => {
        const crawlStateBeforeStop = await crawlHtmlSession.queryState().catch(() => null);
        const crawlSessionId = String(crawlStateBeforeStop?.sessionId || '').trim();
        await crawlHtmlSession.stopSession();
        requestCancelRunningTask();
        await postUserCancelRequest({ source: 'crawl_html_stop' });
        await cancelActiveWebCliRelayForCrawlStop({
            reason: 'User requested stop from extension crawl panel.'
        });
        await forceStopServerCrawlSession({
            sessionId: crawlSessionId,
            reason: 'User requested stop from extension crawl panel.'
        });
        await disableIncrementalCapturePolling();
        await setActionBadge({});
        return { ok: true };
    },
    'crawlHtml.queryState': async () => crawlHtmlSession.queryState()
});
