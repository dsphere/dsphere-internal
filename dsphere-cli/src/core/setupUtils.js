import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
export const IS_WINDOWS = process.platform === 'win32';
export const NPM_COMMAND = 'npm';

const VENV_DIR = path.join(PROJECT_ROOT, '.venv');
const VENV_PYTHON = path.join(VENV_DIR, IS_WINDOWS ? 'Scripts' : 'bin', IS_WINDOWS ? 'python.exe' : 'python');

const PYTHON_CANDIDATES = IS_WINDOWS
    ? [['python', []], ['py', ['-3']]]
    : [['python3', []], ['python', []]];

const PYTHON_PACKAGES = ['pyautogui', 'pygetwindow', 'python-dotenv'];

export const runCommand = ({ command, args, cwd = PROJECT_ROOT, env = process.env, stepName, silent = false }) =>
    new Promise((resolve) => {
        if (!silent) {
            console.log(`\n[setup] ${stepName}`);
            console.log(`[setup] > ${command} ${args.join(' ')}`);
        }
        const shell = IS_WINDOWS && command === NPM_COMMAND;
        const child = spawn(command, args, {
            cwd,
            env,
            stdio: silent ? 'pipe' : 'inherit',
            shell
        });
        let stdout = '';
        let stderr = '';
        if (silent) {
            child.stdout?.on('data', (d) => { stdout += d; });
            child.stderr?.on('data', (d) => { stderr += d; });
        }
        child.once('error', (error) => {
            resolve({ ok: false, code: 1, error: String(error?.message || error), stdout, stderr });
        });
        child.once('exit', (code) => {
            resolve({ ok: Number(code) === 0, code: Number(code) || 1, error: '', stdout, stderr });
        });
    });

export const findPython = async ({ silent = false } = {}) => {
    for (const [command, baseArgs] of PYTHON_CANDIDATES) {
        const probe = await runCommand({
            command,
            args: [...baseArgs, '--version'],
            stepName: `Detect Python with "${command}"`,
            silent
        });
        if (probe.ok) return { command, baseArgs };
    }
    return null;
};

export const getVenvPaths = () => ({
    venvDir: VENV_DIR,
    venvPython: VENV_PYTHON
});

export const venvExists = () => fs.existsSync(VENV_PYTHON);

export const setupPythonVenv = async () => {
    const python = await findPython();
    if (!python) {
        console.warn('\n[setup] WARNING: Python 3 not found (tried python/python3/py -3).');
        console.warn('[setup] Computer-use agent features will not be available.');
        console.warn('[setup] Install Python 3 and re-run "dsphere setup" to enable them.');
        return { ok: false, skipped: true };
    }

    if (!venvExists()) {
        const venvCreate = await runCommand({
            command: python.command,
            args: [...python.baseArgs, '-m', 'venv', VENV_DIR],
            stepName: 'Create Python venv at .venv'
        });
        if (!venvCreate.ok) {
            console.error('[setup] ERROR: Python venv creation failed.');
            return { ok: false, skipped: false };
        }
    } else {
        console.log('\n[setup] Python venv already exists at .venv');
    }

    const pipUpgrade = await runCommand({
        command: VENV_PYTHON,
        args: ['-m', 'pip', 'install', '--upgrade', 'pip'],
        stepName: 'Upgrade pip (in venv)'
    });
    if (!pipUpgrade.ok) {
        console.error('[setup] ERROR: pip upgrade in venv failed.');
        return { ok: false, skipped: false };
    }

    const depsInstall = await runCommand({
        command: VENV_PYTHON,
        args: ['-m', 'pip', 'install', ...PYTHON_PACKAGES],
        stepName: 'Install Python dependencies for computer actions (in venv)'
    });
    if (!depsInstall.ok) {
        console.error('[setup] ERROR: Python package installation in venv failed.');
        return { ok: false, skipped: false };
    }

    return { ok: true, skipped: false };
};

export const copyEnvExample = () => {
    const envPath = path.join(PROJECT_ROOT, '.env');
    const examplePath = path.join(PROJECT_ROOT, '.env.example');
    if (fs.existsSync(envPath)) {
        console.log('\n[setup] .env file already exists, skipping.');
        return false;
    }
    if (!fs.existsSync(examplePath)) {
        console.warn('\n[setup] .env.example not found, skipping .env creation.');
        return false;
    }
    fs.copyFileSync(examplePath, envPath);
    console.log('\n[setup] Created .env from .env.example');
    console.log('[setup] Edit .env to set RUNNER_SERVER_URL and other values.');
    return true;
};

export const checkNodeVersion = () => {
    const [major] = process.versions.node.split('.').map(Number);
    if (major < 20) {
        console.error(`[setup] ERROR: Node.js >= 20 required. Current: ${process.version}`);
        return { ok: false, warn: false };
    }
    if (major < 22) {
        console.warn(`[setup] WARNING: Node.js 22+ recommended. Current: ${process.version}`);
        return { ok: true, warn: true };
    }
    console.log(`[setup] Node.js ${process.version} — OK`);
    return { ok: true, warn: false };
};
