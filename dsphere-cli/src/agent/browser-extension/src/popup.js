const ui = {
    tabs: Array.from(document.querySelectorAll('.drawer-tabs [role="tab"]')),
    panels: {
        user: document.getElementById('panel-user'),
        permission: document.getElementById('panel-permission'),
        recording: document.getElementById('panel-recording'),
        crawl: document.getElementById('panel-crawl'),
        tasks: document.getElementById('panel-tasks')
    },
    serverUrl: document.getElementById('server-url'),
    stateBox: document.getElementById('state-box'),
    message: document.getElementById('message'),
    signInBtn: document.getElementById('signin-btn'),
    refreshBtn: document.getElementById('refresh-btn'),
    signOutBtn: document.getElementById('signout-btn'),
    grantPermsBtn: document.getElementById('grant-perms-btn'),
    permissionsBox: document.getElementById('permissions-box'),
    openOptionsBtn: document.getElementById('open-options-btn'),
    taskDesc: document.getElementById('task-desc'),
    recordStartBtn: document.getElementById('record-start-btn'),
    recordStopBtn: document.getElementById('record-stop-btn'),
    recordStatus: document.getElementById('record-status'),
    crawlStartBtn: document.getElementById('crawl-start-btn'),
    crawlStopBtn: document.getElementById('crawl-stop-btn'),
    crawlStatus: document.getElementById('crawl-status'),
    csvFileInput: document.getElementById('csv-file-input'),
    csvUploadBtn: document.getElementById('csv-upload-btn'),
    csvClearBtn: document.getElementById('csv-clear-btn'),
    csvInfo: document.getElementById('csv-info'),
    taskRunBox: document.getElementById('task-run-box'),
    stopTaskBtn: document.getElementById('stop-task-btn')
};

const TAB_IDS = ['user', 'permission', 'recording', 'crawl', 'tasks'];

let batchUrls = [];

const HTTP_URL_RE = /^https?:\/\/\S+$/i;

const parseCsvUrls = (text) => {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) return [];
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
    if (batchUrls.length === 0) {
        ui.csvInfo.setAttribute('hidden', '');
        ui.csvClearBtn.setAttribute('hidden', '');
        return;
    }
    ui.csvClearBtn.removeAttribute('hidden');
    ui.csvInfo.removeAttribute('hidden');
    const listHtml = batchUrls.map(u => {
        const display = u.length > 60 ? u.slice(0, 57) + '…' : u;
        const escaped = display.replace(/&/g, '&amp;').replace(/</g, '&lt;');
        return escaped;
    }).join('\n');
    ui.csvInfo.innerHTML =
        `<span class="csv-count">${batchUrls.length}</span> URL(s) loaded` +
        `<div class="csv-url-list">${listHtml}</div>`;
};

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
        if (parsed.length === 0) {
            setMessage('No valid http(s) URLs found in the CSV file.', true);
            return;
        }
        batchUrls = parsed;
        renderCsvInfo();
        setMessage(`Loaded ${batchUrls.length} URL(s) from ${file.name}.`);
    };
    reader.onerror = () => setMessage('Failed to read CSV file.', true);
    reader.readAsText(file);
});

ui.csvClearBtn.addEventListener('click', () => {
    batchUrls = [];
    ui.csvFileInput.value = '';
    renderCsvInfo();
    setMessage('CSV URLs cleared.');
});

const send = (type, payload) => new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type, payload }, (response) => {
        const runtimeErr = chrome.runtime.lastError;
        if (runtimeErr) {
            reject(new Error(runtimeErr.message || 'Extension runtime error'));
            return;
        }
        if (!response?.ok) {
            reject(new Error(response?.error || 'Unknown extension error'));
            return;
        }
        resolve(response.data);
    });
});

const selectTab = (tabId) => {
    const id = TAB_IDS.includes(tabId) ? tabId : 'user';
    ui.tabs.forEach((btn) => {
        const panelKey = btn.id.replace(/^tab-/, '');
        const selected = panelKey === id;
        btn.setAttribute('aria-selected', selected ? 'true' : 'false');
        const panel = ui.panels[panelKey];
        if (panel) {
            if (selected) panel.removeAttribute('hidden');
            else panel.setAttribute('hidden', '');
        }
    });
};

ui.tabs.forEach((btn) => {
    btn.addEventListener('click', () => {
        const key = btn.id.replace(/^tab-/, '');
        selectTab(key);
    });
});

const renderState = ({ session, config }) => {
    ui.serverUrl.textContent = config?.serverUrl || '-';
    if (!session?.user) {
        ui.stateBox.textContent = 'Status: Not signed in';
        ui.signOutBtn.disabled = true;
        ui.refreshBtn.disabled = true;
        ui.recordStartBtn.disabled = true;
        ui.taskDesc.disabled = false;
        return;
    }
    const user = session.user;
    ui.stateBox.textContent = [
        'Status: Signed in',
        `Name: ${user.name || '-'}`,
        `Email: ${user.email || '-'}`,
        `Role: ${user.role || '-'}`,
        `Signed in at: ${session.signedInAt || '-'}`
    ].join('\n');
    ui.signOutBtn.disabled = false;
    ui.refreshBtn.disabled = false;
};

const renderPermissions = (permissionStatus = null) => {
    const granted = Boolean(permissionStatus?.granted);
    ui.permissionsBox.textContent = granted
        ? 'Permissions: Granted (<all_urls>, activeTab, tabs, scripting)'
        : 'Permissions: Missing. Click "Grant browser permissions".';
};

const setBusy = (busy) => {
    ui.signInBtn.disabled = busy;
    ui.refreshBtn.disabled = busy || ui.refreshBtn.disabled;
    ui.signOutBtn.disabled = busy || ui.signOutBtn.disabled;
    ui.grantPermsBtn.disabled = busy;
};

const renderRecording = (bridgeStatus, signedIn) => {
    const rec = bridgeStatus?.workflowRecording;
    const active = Boolean(rec?.active);
    ui.recordStartBtn.disabled = !signedIn || active;
    ui.recordStopBtn.disabled = !active;
    ui.taskDesc.disabled = active;
    if (active) {
        ui.recordStatus.textContent = [
            'Recording…',
            `Session: ${(rec.sessionId || '').slice(0, 8)}…`,
            rec.taskDescription ? `Task: ${rec.taskDescription}` : ''
        ].filter(Boolean).join('\n');
    } else {
        ui.recordStatus.textContent = 'Idle. Enter a task description, then Start recording.';
    }
};

const renderRunningTask = (bridgeStatus) => {
    const r = bridgeStatus?.running;
    const active = Boolean(r?.active);
    const tid = r?.taskSessionId ? String(r.taskSessionId) : '';
    const ttype = r?.taskType ? String(r.taskType) : '';
    if (!active) {
        ui.taskRunBox.textContent = 'No bridge task is running.';
        ui.stopTaskBtn.disabled = true;
        return;
    }
    const idLine = tid
        ? `Task Session: ${tid.length > 12 ? `${tid.slice(0, 12)}…` : tid}`
        : '';
    ui.taskRunBox.textContent = ['Task Running', ttype ? `Type: ${ttype}` : '', idLine].filter(Boolean).join('\n');
    ui.stopTaskBtn.disabled = false;
};

const renderCrawlHtml = (bridgeStatus, signedIn) => {
    const crawl = bridgeStatus?.crawlHtml;
    const active = Boolean(crawl?.active);
    ui.crawlStartBtn.disabled = !signedIn || active;
    ui.crawlStopBtn.disabled = !active;
    ui.csvUploadBtn.disabled = active;
    ui.csvFileInput.disabled = active;
    if (active) {
        const batch = crawl.batch;
        const lines = [
            'Crawl HTML active',
            `Session: ${(crawl.sessionId || '').slice(0, 8)}…`,
            `Pages captured: ${crawl.pagesCaptured || 0}`
        ];
        if (batch && batch.total > 0) {
            const done = batch.completed || 0;
            const flying = batch.inFlight || 0;
            const pending = batch.pending || 0;
            lines.push(`Batch: ${done} / ${batch.total} completed`);
            if (flying > 0) lines.push(`In progress: ${flying} tab(s)`);
            if (pending > 0) lines.push(`Queued: ${pending} remaining`);
            if (done >= batch.total) lines.push('Batch complete.');
        } else {
            lines.push('Open a new tab to capture a page.');
        }
        lines.push('`dsphere start` or `dsphere crawl-html` archives pages.');
        ui.crawlStatus.textContent = lines.join('\n');
    } else {
        ui.crawlStatus.textContent = 'Idle. Click Start to begin auto-capturing newly opened tabs.';
    }
};

const refreshView = async () => {
    const [config, session, permissionStatus, bridgeStatus] = await Promise.all([
        send('config.get'),
        send('auth.getSession'),
        send('permissions.status'),
        send('bridge.status').catch(() => ({}))
    ]);
    renderState({ config, session });
    renderPermissions(permissionStatus);
    renderRecording(bridgeStatus, Boolean(session?.user));
    renderCrawlHtml(bridgeStatus, Boolean(session?.user));
    renderRunningTask(bridgeStatus);
};

const setMessage = (text, isError = false) => {
    ui.message.textContent = String(text || '');
    ui.message.style.color = isError ? '#b91c1c' : '#475569';
};

ui.signInBtn.addEventListener('click', async () => {
    setBusy(true);
    setMessage('Starting OAuth sign-in...');
    try {
        await send('auth.signin');
        await refreshView();
        setMessage('Sign-in completed.');
    } catch (error) {
        setMessage(error?.message || 'Sign-in failed.', true);
    } finally {
        setBusy(false);
        await refreshView().catch(() => {});
    }
});

ui.grantPermsBtn.addEventListener('click', async () => {
    setBusy(true);
    setMessage('Requesting browser permissions...');
    try {
        const permissionStatus = await send('permissions.ensure');
        renderPermissions(permissionStatus);
        if (!permissionStatus?.granted) {
            setMessage('Permissions not granted. Please approve and retry.', true);
            return;
        }
        setMessage('Browser permissions granted.');
    } catch (error) {
        setMessage(error?.message || 'Failed to grant browser permissions.', true);
    } finally {
        setBusy(false);
        await refreshView().catch(() => {});
    }
});

ui.refreshBtn.addEventListener('click', async () => {
    setBusy(true);
    setMessage('Refreshing profile...');
    try {
        await send('auth.refreshProfile');
        await refreshView();
        setMessage('Profile refreshed.');
    } catch (error) {
        setMessage(error?.message || 'Profile refresh failed.', true);
    } finally {
        setBusy(false);
    }
});

ui.signOutBtn.addEventListener('click', async () => {
    setBusy(true);
    setMessage('Signing out...');
    try {
        await send('auth.signout');
        await refreshView();
        setMessage('Signed out.');
    } catch (error) {
        setMessage(error?.message || 'Sign out failed.', true);
    } finally {
        setBusy(false);
    }
});

ui.openOptionsBtn.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
});

ui.recordStartBtn.addEventListener('click', () => {
    setBusy(true);
    setMessage('Starting workflow recording…');
    const permPromise = chrome.permissions.request({
        permissions: ['webNavigation'],
        origins: ['<all_urls>']
    });
    void permPromise
        .then(async (granted) => {
            if (!granted) {
                setMessage('Allow navigation permission to record page URL changes.', true);
                return;
            }
            const config = await send('config.get');
            await send('workflowRecorder.start', {
                taskDescription: ui.taskDesc.value,
                workspaceId: config?.workspaceId || undefined
            });
            await refreshView();
            setMessage('Recording started. Browse normally; click Stop when finished.');
        })
        .catch((error) => {
            setMessage(error?.message || 'Failed to start recording.', true);
        })
        .finally(() => {
            setBusy(false);
        });
});

ui.recordStopBtn.addEventListener('click', async () => {
    setBusy(true);
    setMessage('Stopping recording…');
    try {
        await send('workflowRecorder.stop');
        await refreshView();
        setMessage('Recording stopped. Steps were synced to CLI memory (when online).');
    } catch (error) {
        setMessage(error?.message || 'Failed to stop recording.', true);
    } finally {
        setBusy(false);
    }
});

ui.crawlStartBtn.addEventListener('click', async () => {
    setBusy(true);
    const hasBatch = batchUrls.length > 0;
    setMessage(hasBatch ? `Starting batch crawl for ${batchUrls.length} URL(s)…` : 'Starting Crawl HTML mode…');
    try {
        const config = await send('config.get');
        const payload = { workspaceId: config?.workspaceId || undefined };
        if (hasBatch) payload.urls = batchUrls;
        await send('crawlHtml.start', payload);
        await refreshView();
        const msg = hasBatch
            ? `Batch crawl started for ${batchUrls.length} URL(s). Run \`dsphere crawl-html\` to archive.`
            : 'Crawl HTML started. If `dsphere start` is running it will archive automatically. Otherwise run `dsphere crawl-html` in terminal.';
        setMessage(msg);
    } catch (error) {
        setMessage(error?.message || 'Failed to start Crawl HTML.', true);
    } finally {
        setBusy(false);
        await refreshView().catch(() => {});
    }
});

ui.crawlStopBtn.addEventListener('click', async () => {
    setBusy(true);
    setMessage('Stopping Crawl HTML…');
    try {
        await send('crawlHtml.stop');
        await refreshView();
        setMessage('Crawl HTML stopped. All captured pages remain on server for CLI processing.');
    } catch (error) {
        setMessage(error?.message || 'Failed to stop Crawl HTML.', true);
    } finally {
        setBusy(false);
        await refreshView().catch(() => {});
    }
});

ui.stopTaskBtn.addEventListener('click', async () => {
    setBusy(true);
    setMessage('Requesting task stop…');
    try {
        const res = await send('bridge.cancelRunningTask');
        if (!res?.cancelled) {
            setMessage('No task was running.');
        } else {
            setMessage(
                'Stop requested. The server was notified immediately; the task will end after the current planner step (or when the in-flight plan step returns).'
            );
        }
        await refreshView();
    } catch (error) {
        setMessage(error?.message || 'Could not request task stop.', true);
    } finally {
        setBusy(false);
        await refreshView().catch(() => {});
    }
});

let pollTimer = null;
const startPolling = () => {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
        void refreshView().catch(() => {});
    }, 2500);
};

window.addEventListener('unload', () => {
    if (pollTimer) clearInterval(pollTimer);
});

selectTab('user');
refreshView()
    .then(startPolling)
    .catch((error) => {
        setMessage(error?.message || 'Failed to load extension state.', true);
    });
