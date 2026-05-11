import { resolveAutomationGoal } from '../../../agent/index.js';
import { buildAutomationProfile } from '../../../automation/taskClassifier.js';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import {
    printJson,
    printError,
    printHint,
    printInfo,
    c,
    GRAY
} from '../../commandHandlers.js';

const runReroutedCommand = async ({ targetCommand, goal, flags }) => {
    const currentFile = fileURLToPath(import.meta.url);
    const cliPath = path.resolve(path.dirname(currentFile), '../../../cli.js');
    const childArgs = [cliPath, targetCommand, '--goal', goal];
    if (flags?.json) childArgs.push('--json');
    if (flags?.['progress-json']) childArgs.push('--progress-json');
    if (flags?.['quiet-progress']) childArgs.push('--quiet-progress');
    return new Promise((resolve) => {
        const child = spawn(process.execPath, childArgs, {
            cwd: process.cwd(),
            env: process.env,
            windowsHide: true,
            stdio: 'inherit'
        });
        child.once('exit', (code) => resolve(Number.isFinite(code) ? code : 1));
        child.once('error', () => resolve(1));
    });
};

const runComputerBrowserCommand = async ({ goal, flags }) => {
    const currentFile = fileURLToPath(import.meta.url);
    const cliPath = path.resolve(path.dirname(currentFile), '../../../cli.js');
    const childArgs = [cliPath, 'computer', 'browser', '--goal', goal];
    if (flags?.json) childArgs.push('--json');
    if (flags?.['progress-json']) childArgs.push('--progress-json');
    if (flags?.['quiet-progress']) childArgs.push('--quiet-progress');
    return new Promise((resolve) => {
        const child = spawn(process.execPath, childArgs, {
            cwd: process.cwd(),
            env: process.env,
            windowsHide: true,
            stdio: 'inherit'
        });
        child.once('exit', (code) => resolve(Number.isFinite(code) ? code : 1));
        child.once('error', () => resolve(1));
    });
};

export const cmdBrowser = async ({ flags, positional, argv }) => {
    const goal = resolveAutomationGoal({ flags, positional, argv });
    const explicitProvider = String(
        flags?.provider
        || flags?.['automation-provider']
        || flags?.['browser-provider']
        || ''
    ).trim();
    if (!goal) {
        if (flags?.json) {
            printJson({
                ok: false,
                error: 'missing_goal',
                message: 'Missing automation goal. Use --goal "<task>", --goal-file "<path>", or positional text.'
            });
            return;
        }
        printError('Missing automation goal.');
        printHint('Use: dsphere automate --goal "find the top 5 twitter accounts that has the most followers in the ai fields"');
        printHint('Or: dsphere browser --goal-file ./goal.txt');
        return;
    }

    const rawProviderLower = explicitProvider.toLowerCase();
    if (
        rawProviderLower === 'browser-use'
        || rawProviderLower === 'browser_use'
        || rawProviderLower === 'browseruse'
        || rawProviderLower === 'bu'
    ) {
        const msg = 'The browser-use engine has been removed from DSphere CLI. Omit --provider to use the default computer browser path.';
        if (flags?.json) {
            printJson({ ok: false, error: 'browser_use_removed', message: msg });
        } else {
            printError(msg);
            printHint('Try: dsphere browser --goal "…"');
        }
        process.exitCode = 1;
        return;
    }

    if (rawProviderLower === 'dsphere') {
        const msg = 'In-process Playwright automation has been removed from DSphere CLI. Omit --provider to use the default computer browser path.';
        if (flags?.json) {
            printJson({ ok: false, error: 'playwright_removed', message: msg });
        } else {
            printError(msg);
            printHint('Try: dsphere browser --goal "…"');
        }
        process.exitCode = 1;
        return;
    }

    if (explicitProvider) {
        const msg = `Unknown browser automation provider: ${explicitProvider}. Omit --provider to use the default computer browser path.`;
        if (flags?.json) {
            printJson({ ok: false, error: 'unknown_provider', message: msg });
        } else {
            printError(msg);
            printHint('Try: dsphere browser --goal "…"');
        }
        process.exitCode = 1;
        return;
    }

    const automationProfile = buildAutomationProfile({ goal, commandName: 'browser' });
    if (
        automationProfile.classification.isAutomationTask
        && automationProfile.classification.routingHint.shouldReroute
        && automationProfile.classification.routingHint.targetCommand === 'computer'
    ) {
        const message = `Auto-reroute: browser -> computer (${automationProfile.classification.routingHint.reason})`;
        if (flags?.json || flags?.['progress-json']) {
            printJson({
                type: 'progress',
                stage: 'task_classification_reroute',
                message,
                automationProfile
            });
        } else {
            printInfo(message);
        }
        const code = await runReroutedCommand({ targetCommand: 'computer', goal, flags });
        if (code !== 0) process.exitCode = code;
        return;
    }

    const message = 'Default browser path: reroute to computer browser runtime.';
    if (flags?.json || flags?.['progress-json']) {
        printJson({
            type: 'progress',
            stage: 'task_classification_reroute',
            message
        });
    } else {
        printInfo(message);
    }
    const code = await runComputerBrowserCommand({ goal, flags });
    if (code !== 0) process.exitCode = code;
};
