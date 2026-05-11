/**
 * dsphere ui
 *
 * Opens the dsphere Web UI in the system default browser.
 * Plan: docs/superpowers/plans/2026-04-15-dsphere-agent-orchestrator-v1.md
 * Task 8 Step 6.
 */

import { spawn } from 'child_process';
import { config } from '../../../config.js';

export async function cmdUi() {
    const base = String(config.serverUrl || '').replace(/\/+$/, '');
    const url = `${base}/dsphere`;
    let opener;
    let args;
    if (process.platform === 'darwin') {
        opener = 'open';
        args = [url];
    } else if (process.platform === 'win32') {
        // `cmd /c start "" <url>` — the empty quoted title avoids start
        // treating a URL with spaces as a window title.
        opener = 'cmd';
        args = ['/c', 'start', '""', url];
    } else {
        opener = 'xdg-open';
        args = [url];
    }
    try {
        const child = spawn(opener, args, { detached: true, stdio: 'ignore' });
        child.on('error', (err) => {
            console.error(`Failed to open browser (${opener}): ${err?.message || err}`);
            console.error(`Open manually: ${url}`);
            process.exitCode = 1;
        });
        child.unref();
        console.log(`Opening ${url}`);
    } catch (err) {
        console.error(`Failed to open browser: ${err?.message || err}`);
        console.error(`Open manually: ${url}`);
        process.exitCode = 1;
    }
}

export const uiCommandDescriptor = {
    name: 'ui',
    aliases: [],
    group: 'Orchestrator',
    summary: 'Open the dsphere Web UI in the default browser.',
    description: 'Open the dsphere Web UI in the default browser',
    handler: () => cmdUi()
};
