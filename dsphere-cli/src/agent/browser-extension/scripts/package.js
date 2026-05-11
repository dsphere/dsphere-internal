import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import JSZip from 'jszip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const extensionRoot = path.resolve(__dirname, '..');
const distDir = path.join(extensionRoot, 'dist');
const artifactsDir = path.join(extensionRoot, 'artifacts');

const runBuild = async () => {
    const buildScriptPath = path.join(extensionRoot, 'scripts', 'build.js');
    const { pathToFileURL } = await import('url');
    await import(pathToFileURL(buildScriptPath).href);
};

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;

/**
 * @param {string} version
 * @param {'patch' | 'minor' | 'major'} part
 */
const bumpSemver = (version, part) => {
    const v = String(version || '').trim();
    const m = v.match(SEMVER_RE);
    if (!m) {
        throw new Error(`Extension version must be semver x.y.z (got "${v}")`);
    }
    let major = Number(m[1]);
    let minor = Number(m[2]);
    let patch = Number(m[3]);
    if (part === 'major') {
        major += 1;
        minor = 0;
        patch = 0;
    } else if (part === 'minor') {
        minor += 1;
        patch = 0;
    } else {
        patch += 1;
    }
    return `${major}.${minor}.${patch}`;
};

const readManifestVersion = () => {
    const manifestPath = path.join(extensionRoot, 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    return String(manifest?.version || '0.0.0').trim();
};

const writeManifestVersion = (newVersion) => {
    const manifestPath = path.join(extensionRoot, 'manifest.json');
    const raw = fs.readFileSync(manifestPath, 'utf8');
    const manifest = JSON.parse(raw);
    manifest.version = newVersion;
    const next = `${JSON.stringify(manifest, null, 2)}\n`;
    fs.writeFileSync(manifestPath, next, 'utf8');
};

const writePackageVersion = (newVersion) => {
    const pkgPath = path.join(extensionRoot, 'package.json');
    const raw = fs.readFileSync(pkgPath, 'utf8');
    const pkg = JSON.parse(raw);
    pkg.version = newVersion;
    const indent = raw.includes('\n  ') ? 2 : 2;
    fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, indent)}\n`, 'utf8');
};

/** Bump `manifest.json` + `package.json`; Chrome uses manifest `version`. */
const bumpExtensionVersion = () => {
    const argv = process.argv.slice(2).map((a) => String(a || '').toLowerCase());
    const envBump = String(process.env.DSPHERE_EXT_PACKAGE_BUMP || '').toLowerCase();
    let part = 'patch';
    if (argv.includes('--major') || envBump === 'major') part = 'major';
    else if (argv.includes('--minor') || envBump === 'minor') part = 'minor';
    const current = readManifestVersion();
    const next = bumpSemver(current, part);
    writeManifestVersion(next);
    writePackageVersion(next);
    console.log(`Extension version bumped (${part}): ${current} → ${next}`);
    return next;
};

const readPackageVersion = () => {
    const pkgPath = path.join(extensionRoot, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    return String(pkg?.version || '0.0.0').trim();
};

const listFilesRecursive = (targetDir) => {
    const result = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir)) {
            const absPath = path.join(dir, entry);
            const stat = fs.statSync(absPath);
            if (stat.isDirectory()) {
                walk(absPath);
                continue;
            }
            result.push(absPath);
        }
    };
    walk(targetDir);
    return result;
};

const packageDist = async () => {
    if (!fs.existsSync(distDir)) {
        throw new Error('dist/ not found. Run build first.');
    }
    const zip = new JSZip();
    const files = listFilesRecursive(distDir);
    for (const absPath of files) {
        const relPath = path.relative(distDir, absPath).replace(/\\/g, '/');
        const content = fs.readFileSync(absPath);
        zip.file(relPath, content);
    }

    fs.mkdirSync(artifactsDir, { recursive: true });
    const version = readPackageVersion();
    const artifactName = `dsphere-browser-extension-v${version}.zip`;
    const artifactPath = path.join(artifactsDir, artifactName);
    const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 9 }
    });
    fs.writeFileSync(artifactPath, buffer);
    return artifactPath;
};

const run = async () => {
    bumpExtensionVersion();
    await runBuild();
    const artifactPath = await packageDist();
    console.log(`Extension package created: ${path.relative(extensionRoot, artifactPath)}`);
};

run().catch((error) => {
    console.error(error?.message || error);
    process.exit(1);
});
