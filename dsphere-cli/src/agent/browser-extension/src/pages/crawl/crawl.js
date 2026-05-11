import { state } from '../../core/state.js';
import { ui } from '../../core/dom.js';
import { send } from '../../core/bridge.js';
import { esc } from '../../core/helpers.js';
import { closeAllInlinePanels, setSendMode } from '../../core/navigation.js';

export const updateCrawlState = async () => {
    try {
        const bridgeStatus = await send('bridge.status').catch(() => ({}));
        const crawl = bridgeStatus?.crawlHtml;
        const active = Boolean(crawl?.active);
        const runningActive = Boolean(bridgeStatus?.running?.active);
        state.bridgeTaskActive = runningActive || active || Boolean(bridgeStatus?.workflowRecording?.active);
        ui.crawlStartBtn.disabled = !state.isSignedIn || active;
        ui.crawlStopBtn.disabled = !active;
        ui.csvUploadBtn.disabled = active;
        ui.csvFileInput.disabled = active;
        if (active) {
            ui.chipCrawl.classList.add('active');
            const lines = ['Crawl HTML active', `Pages captured: ${crawl.pagesCaptured || 0}`];
            if (crawl.batch?.total > 0) {
                lines.push(`Batch: ${crawl.batch.completed || 0} / ${crawl.batch.total}`);
            }
            ui.crawlStatus.textContent = lines.join('\n');
        } else {
            ui.crawlStatus.textContent = '';
        }
    } catch { /* ignore */ }
};

const HTTP_URL_RE = /^https?:\/\/\S+$/i;

const parseCsvUrls = (text) => {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (!lines.length) return [];
    const urls = [];
    const firstCells = lines[0].split(',').map(c => c.trim().replace(/^["']|["']$/g, ''));
    const urlColIndex = firstCells.findIndex(c => /^url$/i.test(c));
    const startRow = urlColIndex >= 0 ? 1 : 0;
    for (let i = startRow; i < lines.length; i++) {
        const cells = lines[i].split(',').map(c => c.trim().replace(/^["']|["']$/g, ''));
        if (urlColIndex >= 0) {
            const val = (cells[urlColIndex] || '').trim();
            if (HTTP_URL_RE.test(val)) urls.push(val);
        } else {
            for (const cell of cells) {
                if (HTTP_URL_RE.test(cell)) urls.push(cell);
            }
        }
    }
    return [...new Set(urls)];
};

const renderCsvInfo = () => {
    if (!state.batchUrls.length) {
        ui.csvInfo.setAttribute('hidden', '');
        ui.csvClearBtn.setAttribute('hidden', '');
        return;
    }
    ui.csvClearBtn.removeAttribute('hidden');
    ui.csvInfo.removeAttribute('hidden');
    const listHtml = state.batchUrls.map(u => esc(u.length > 60 ? u.slice(0, 57) + '...' : u)).join('\n');
    ui.csvInfo.innerHTML =
        `<span class="csv-count">${state.batchUrls.length}</span> URL(s) loaded` +
        `<div class="csv-url-list">${listHtml}</div>`;
};

export const initCrawl = () => {
    const getModeAfterPanelClose = () => {
        if (state.agentModeActive) return 'agent';
        if (state.internalModeActive) return 'internal';
        return 'assistant';
    };

    const openCrawlPanel = () => {
        closeAllInlinePanels();
        ui.crawlPanel.removeAttribute('hidden');
        ui.chipCrawl.classList.add('active');
    };

    const closeCrawlPanel = () => {
        ui.crawlPanel.setAttribute('hidden', '');
        setSendMode(getModeAfterPanelClose());
    };

    ui.chipCrawl.addEventListener('click', () => {
        if (!ui.crawlPanel.hasAttribute('hidden')) {
            closeCrawlPanel();
        } else {
            openCrawlPanel();
            setSendMode('crawl');
        }
    });
    ui.crawlClose.addEventListener('click', closeCrawlPanel);

    ui.csvUploadBtn.addEventListener('click', () => {
        ui.csvFileInput.value = '';
        ui.csvFileInput.click();
    });

    ui.csvFileInput.addEventListener('change', () => {
        const file = ui.csvFileInput.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            const parsed = parseCsvUrls(String(reader.result || ''));
            if (!parsed.length) return;
            state.batchUrls = parsed;
            renderCsvInfo();
        };
        reader.readAsText(file);
    });

    ui.csvClearBtn.addEventListener('click', () => {
        state.batchUrls = [];
        ui.csvFileInput.value = '';
        renderCsvInfo();
    });

    ui.crawlStartBtn.addEventListener('click', async () => {
        ui.crawlStartBtn.disabled = true;
        try {
            const config = await send('config.get');
            const payload = { workspaceId: config?.workspaceId || undefined };
            if (state.batchUrls.length) payload.urls = state.batchUrls;
            await send('crawlHtml.start', payload);
            await updateCrawlState();
        } catch (e) {
            ui.crawlStatus.textContent = e?.message || 'Failed to start crawl.';
            ui.crawlStartBtn.disabled = false;
        }
    });

    ui.crawlStopBtn.addEventListener('click', async () => {
        ui.crawlStopBtn.disabled = true;
        try {
            await send('crawlHtml.stop');
            await send('bridge.cancelRunningTask').catch(() => ({}));
            await updateCrawlState();
            ui.crawlStatus.textContent = 'Crawl stopped.';
        } catch (e) {
            ui.crawlStatus.textContent = e?.message || 'Failed to stop crawl.';
            ui.crawlStopBtn.disabled = false;
        }
    });
};
