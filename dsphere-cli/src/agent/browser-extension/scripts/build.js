import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const extensionRoot = path.resolve(__dirname, '..');
const distDir = path.join(extensionRoot, 'dist');

const args = new Set(process.argv.slice(2).map((arg) => String(arg || '').trim()));
const cleanOnly = args.has('--clean');

const requiredEntries = [
    'manifest.json',
    'extensionWebTaskPlanner.js',
    'src/background.js',
    'src/popup.html',
    'src/popup.js',
    'src/popup.css',
    'src/sidepanel.html',
    'src/sidepanel.js',
    'src/core/state.js',
    'src/core/dom.js',
    'src/core/bridge.js',
    'src/styles/base.css',
    'src/task-runner/taskRunner.js',
    'src/options.html',
    'src/options.js',
    'extractor/extractionQualityGate.js',
    'automation/prompt/codingAgentInterruptPrompt.js'
];

const ensureExists = (relativePath) => {
    const absPath = path.join(extensionRoot, relativePath);
    if (!fs.existsSync(absPath)) {
        throw new Error(`Missing required extension file: ${relativePath}`);
    }
    return absPath;
};

const removeDirIfExists = (targetDir) => {
    if (!fs.existsSync(targetDir)) return;
    fs.rmSync(targetDir, { recursive: true, force: true });
};

const copyRecursive = (fromPath, toPath) => {
    const stat = fs.statSync(fromPath);
    if (stat.isDirectory()) {
        fs.mkdirSync(toPath, { recursive: true });
        for (const entry of fs.readdirSync(fromPath)) {
            copyRecursive(path.join(fromPath, entry), path.join(toPath, entry));
        }
        return;
    }
    fs.mkdirSync(path.dirname(toPath), { recursive: true });
    fs.copyFileSync(fromPath, toPath);
};

const writeBuildMeta = () => {
    const meta = {
        builtAt: new Date().toISOString(),
        sourceRoot: extensionRoot
    };
    fs.writeFileSync(path.join(distDir, 'build-info.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
};

const run = () => {
    removeDirIfExists(distDir);
    if (cleanOnly) {
        console.log('Cleaned extension dist directory.');
        return;
    }

    for (const entry of requiredEntries) {
        ensureExists(entry);
    }

    const itemsToCopy = ['manifest.json', 'src', 'extractor', 'automation'];
    for (const item of itemsToCopy) {
        const fromPath = path.join(extensionRoot, item);
        const toPath = path.join(distDir, item);
        copyRecursive(fromPath, toPath);
    }
    const domReadinessCanonical = path.join(extensionRoot, '..', '..', 'domExtract', 'domDatasetReadinessHeuristic.js');
    const domReadinessDist = path.join(distDir, 'domExtract', 'domDatasetReadinessHeuristic.js');
    fs.mkdirSync(path.dirname(domReadinessDist), { recursive: true });
    fs.copyFileSync(domReadinessCanonical, domReadinessDist);
    const plannerCanonical = path.join(extensionRoot, '..', 'extensionWebTaskPlanner.js');
    if (!fs.existsSync(plannerCanonical)) {
        throw new Error('Missing agent extensionWebTaskPlanner.js (expected next to browser-extension/)');
    }
    fs.copyFileSync(plannerCanonical, path.join(distDir, 'extensionWebTaskPlanner.js'));
    writeBuildMeta();
    console.log(`Extension build complete: ${path.relative(extensionRoot, distDir)}`);
};

try {
    run();
} catch (error) {
    console.error(error?.message || error);
    process.exit(1);
}
