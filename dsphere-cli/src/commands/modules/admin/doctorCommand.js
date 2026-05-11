import fs from 'fs';
import path from 'path';
import { findPython, getVenvPaths, venvExists, runCommand, PROJECT_ROOT, IS_WINDOWS, NPM_COMMAND } from '../../../core/setupUtils.js';

const PASS = '\x1b[32m✓\x1b[0m';
const WARN = '\x1b[33m⚠\x1b[0m';
const FAIL = '\x1b[31m✗\x1b[0m';

const checkNode = () => {
    const version = process.version;
    const [major] = process.versions.node.split('.').map(Number);
    if (major < 20) return { icon: FAIL, label: `Node.js ${version} (requires >= 20)` };
    if (major < 22) return { icon: WARN, label: `Node.js ${version} (22+ recommended)` };
    return { icon: PASS, label: `Node.js ${version}` };
};

const checkNpm = async () => {
    const result = await runCommand({
        command: NPM_COMMAND,
        args: ['--version'],
        stepName: 'Check npm',
        silent: true
    });
    if (!result.ok) return { icon: FAIL, label: 'npm — not found' };
    return { icon: PASS, label: `npm ${result.stdout.trim()}` };
};

const checkPython = async () => {
    const python = await findPython({ silent: true });
    if (!python) return { icon: WARN, label: 'Python 3 — not found (optional, needed for computer-use features)' };

    const versionResult = await runCommand({
        command: python.command,
        args: [...python.baseArgs, '--version'],
        stepName: 'Python version',
        silent: true
    });
    const ver = versionResult.stdout.trim() || versionResult.stderr.trim() || 'unknown version';
    return { icon: PASS, label: `${ver}` };
};

const checkVenv = () => {
    if (!venvExists()) return { icon: WARN, label: 'Python venv — not found (run "dsphere setup")' };
    const { venvDir } = getVenvPaths();
    return { icon: PASS, label: `Python venv — ${venvDir}` };
};

const checkEnv = () => {
    const envPath = path.join(PROJECT_ROOT, '.env');
    if (!fs.existsSync(envPath)) return { icon: WARN, label: '.env file — not found (run "dsphere setup" or copy .env.example)' };

    let content;
    try { content = fs.readFileSync(envPath, 'utf8'); } catch { return { icon: FAIL, label: '.env file — exists but unreadable' }; }

    const hasServerUrl = /^RUNNER_SERVER_URL\s*=/m.test(content);
    if (!hasServerUrl) return { icon: WARN, label: '.env file — exists but RUNNER_SERVER_URL not set' };
    return { icon: PASS, label: '.env file — configured' };
};

const checkServer = async () => {
    const envPath = path.join(PROJECT_ROOT, '.env');
    if (!fs.existsSync(envPath)) return null;

    let serverUrl;
    try {
        const content = fs.readFileSync(envPath, 'utf8');
        const match = content.match(/^RUNNER_SERVER_URL\s*=\s*(.+)/m);
        if (!match) return null;
        serverUrl = match[1].trim();
    } catch { return null; }

    if (!serverUrl) return null;

    try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const response = await fetch(`${serverUrl}/api/health`, { signal: controller.signal });
        clearTimeout(timeout);
        if (response.ok) return { icon: PASS, label: `Server — reachable at ${serverUrl}` };
        return { icon: WARN, label: `Server — responded with ${response.status} at ${serverUrl}` };
    } catch (err) {
        return { icon: FAIL, label: `Server — unreachable at ${serverUrl} (${err?.message || 'connection failed'})` };
    }
};

export const cmdDoctor = async () => {
    console.log('\n\x1b[36m[dsphere doctor]\x1b[0m Checking installation...\n');

    const results = [];

    results.push(checkNode());
    results.push(await checkNpm());
    results.push(await checkPython());
    results.push(checkVenv());
    results.push(checkEnv());

    const serverResult = await checkServer();
    if (serverResult) results.push(serverResult);

    for (const { icon, label } of results) {
        console.log(`  ${icon}  ${label}`);
    }

    const hasFailure = results.some((r) => r.icon === FAIL);
    const hasWarning = results.some((r) => r.icon === WARN);

    console.log('');
    if (hasFailure) {
        console.log('  Some checks \x1b[31mfailed\x1b[0m. Fix the issues above and re-run "dsphere doctor".');
    } else if (hasWarning) {
        console.log('  All checks passed with \x1b[33mwarnings\x1b[0m.');
    } else {
        console.log('  All checks \x1b[32mpassed\x1b[0m. You\'re ready to go!');
    }
    console.log('');
};
