import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLI_ROOT = path.resolve(__dirname, '..', '..');

const resolveIfExists = (candidatePath) => {
    const normalized = String(candidatePath || '').trim();
    if (!normalized) return null;
    const resolved = path.resolve(normalized);
    return fs.existsSync(resolved) ? resolved : null;
};

const candidatePathsFromEnv = () => {
    const keys = [
        'DSPHERE_VENV_PYTHON_PATH',
        'DSPHERE_PYTHON_PATH',
        'CLI_RUNNER_PYTHON_PATH',
        'PYTHON_PATH'
    ];
    return keys
        .map((key) => process.env[key])
        .map((value) => String(value || '').trim())
        .filter(Boolean);
};

const candidatePathsFromWorkspace = () => {
    const venvRoot = path.join(CLI_ROOT, '.venv');
    if (process.platform === 'win32') {
        return [path.join(venvRoot, 'Scripts', 'python.exe')];
    }
    return [path.join(venvRoot, 'bin', 'python')];
};

export const getVenvPythonPath = () => {
    const candidates = [
        ...candidatePathsFromEnv(),
        ...candidatePathsFromWorkspace()
    ];
    for (const candidate of candidates) {
        const resolved = resolveIfExists(candidate);
        if (resolved) return resolved;
    }
    return null;
};
