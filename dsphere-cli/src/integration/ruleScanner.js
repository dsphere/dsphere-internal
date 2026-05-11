import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

const TEXT_EXTENSIONS = new Set([
    '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.md', '.mdc', '.txt',
    '.yml', '.yaml', '.xml', '.html', '.css', '.scss', '.sql', '.prisma', '.java',
    '.kt', '.go', '.py', '.rb', '.php', '.cs', '.sh', '.ps1', '.bat'
]);

const SOURCE_EXTENSIONS = new Set([
    '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.sql', '.prisma', '.java', '.go', '.py'
]);
const UI_SOURCE_EXTENSIONS = new Set([
    '.tsx', '.jsx', '.vue', '.svelte'
]);

const RULE_LIKE_FILENAMES = [
    'rules', 'rule', 'standard', 'spec', 'specification', 'checklist', 'guide', 'guideline',
    'convention', 'agants', 'agents', 'readme', 'migration', 'schema', 'architecture'
];

const IGNORED_DIRS = new Set([
    '.git', '.idea', '.vscode', '.cursor/cache', '.cursor/index',
    'node_modules', 'dist', 'build', 'coverage', '.next', '.nuxt',
    '.turbo', '.cache', 'target', 'out', '.gradle', '.m2'
]);

const MAX_FILE_SIZE_BYTES = 256 * 1024;
const MAX_FILES_TO_SCAN = 12000;

const toUnixPath = (value) => String(value || '').replace(/\\/g, '/');
const normalizeText = (value) => String(value || '').toLowerCase();
const makeId = (seed) => crypto.createHash('sha1').update(String(seed || '')).digest('hex').slice(0, 16);
const PASCAL_CASE_NAME = /^[A-Z][A-Za-z0-9_]*$/;
const UI_COMPONENT_IGNORE_NAMES = new Set([
    'React', 'Fragment', 'Suspense', 'StrictMode', 'ErrorBoundary'
]);

const isIgnoredDir = (relativeDir) => {
    const normalized = toUnixPath(relativeDir).toLowerCase();
    if (!normalized) return false;
    return Array.from(IGNORED_DIRS).some((item) => normalized === item || normalized.includes(`/${item}/`) || normalized.endsWith(`/${item}`));
};

const isRuleLikeFile = (relativePath) => {
    const fileName = path.basename(relativePath).toLowerCase();
    return RULE_LIKE_FILENAMES.some((keyword) => fileName.includes(keyword));
};

const classifyScopeFromPath = (relativePath) => {
    const normalized = normalizeText(relativePath);
    if (normalized.includes('/client/') || normalized.includes('/frontend/') || normalized.includes('.tsx')) return 'frontend';
    if (normalized.includes('/server/') || normalized.includes('/backend/') || normalized.includes('/api/')) return 'backend';
    return 'general';
};

const ruleFromEvidence = (title, instruction, opts = {}) => ({
    id: opts.id || makeId(`${title}:${instruction}:${(opts.evidence || []).join('|')}`),
    title: String(title || '').trim(),
    instruction: String(instruction || '').trim(),
    scope: opts.scope || 'general',
    severity: opts.severity || 'medium',
    confidence: Number.isFinite(Number(opts.confidence)) ? Number(opts.confidence) : 0.65,
    evidence: Array.isArray(opts.evidence) ? opts.evidence : [],
    tags: Array.isArray(opts.tags) ? opts.tags : [],
    source: opts.source || 'synthesized'
});

const extractRulesFromSource = ({ relativePath, content }) => {
    const text = normalizeText(content);
    const scope = classifyScopeFromPath(relativePath);
    const rules = [];
    const evidence = [relativePath];

    if (text.includes('useeffect(() =>') && text.includes('[]')) {
        rules.push(ruleFromEvidence(
            'Avoid broad eager data loading on mount',
            'Do not eagerly fetch full reference datasets on initial mount. Load only tab/section-scoped data and defer dependent directories.',
            { scope: 'frontend', severity: 'high', confidence: 0.9, evidence, tags: ['performance', 'react', 'data-fetch'] }
        ));
    }
    if (text.includes('router.') || text.includes('express.router')) {
        rules.push(ruleFromEvidence(
            'Keep API contracts explicit and backward-compatible',
            'When changing endpoints, keep request/response compatibility or provide migration behavior for existing callers.',
            { scope: 'backend', severity: 'high', confidence: 0.8, evidence, tags: ['api', 'contracts'] }
        ));
    }
    if (text.includes('prisma.schema') || relativePath.endsWith('schema.prisma')) {
        rules.push(ruleFromEvidence(
            'Keep schema artifacts synchronized',
            'Any schema change must be synchronized across migration scripts, SQL bootstrap schema, and Prisma schema.',
            { scope: 'backend', severity: 'high', confidence: 0.95, evidence, tags: ['database', 'prisma', 'migration'] }
        ));
    }
    if (text.includes('knex') && text.includes('export const up')) {
        rules.push(ruleFromEvidence(
            'Provide safe migration rollback paths',
            'Each migration must include explicit rollback logic and idempotent-safe operations when possible.',
            { scope: 'backend', severity: 'high', confidence: 0.92, evidence, tags: ['migration', 'knex'] }
        ));
    }
    if (text.includes('describeifdb') || text.includes('integration test')) {
        rules.push(ruleFromEvidence(
            'Prefer integration tests for schema/runtime behavior',
            'For data model and runtime path changes, add integration coverage that executes with a real test database.',
            { scope: 'backend', severity: 'high', confidence: 0.85, evidence, tags: ['testing', 'integration'] }
        ));
    }
    if (text.includes('feature flag') || text.includes('config key') || text.includes('system_settings')) {
        rules.push(ruleFromEvidence(
            'Guard behavior changes with config toggles',
            'Introduce explicit config keys for behavior changes and document rollback toggles.',
            { scope, severity: 'medium', confidence: 0.75, evidence, tags: ['config', 'rollback'] }
        ));
    }
    if (text.includes('x-user-id') || text.includes('authorization')) {
        rules.push(ruleFromEvidence(
            'Preserve authentication and identity flow',
            'Do not bypass identity headers/tokens; keep authorization and audit semantics unchanged.',
            { scope: 'backend', severity: 'high', confidence: 0.8, evidence, tags: ['security', 'auth'] }
        ));
    }
    return rules;
};

const extractRulesFromRuleLikeFile = ({ relativePath, content }) => {
    const lines = String(content || '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    const rules = [];
    const scope = classifyScopeFromPath(relativePath);
    const bullets = lines.filter((line) => /^[-*]\s+/.test(line)).slice(0, 20);
    for (const bullet of bullets) {
        const instruction = bullet.replace(/^[-*]\s+/, '').trim();
        if (!instruction) continue;
        rules.push(ruleFromEvidence(
            `Rule from ${path.basename(relativePath)}`,
            instruction,
            {
                scope,
                severity: 'high',
                confidence: 0.7,
                evidence: [relativePath],
                tags: ['imported-rule'],
                source: 'scanned-file'
            }
        ));
    }
    return rules;
};

const uniqueList = (values = []) => Array.from(new Set((Array.isArray(values) ? values : []).filter(Boolean)));

const collectComponentNameCandidates = ({ relativePath, content }) => {
    const candidates = new Set();
    const text = String(content || '');
    const fileBaseName = path.basename(relativePath, path.extname(relativePath));
    if (PASCAL_CASE_NAME.test(fileBaseName)) {
        candidates.add(fileBaseName);
    }
    const patterns = [
        /export\s+default\s+function\s+([A-Z][A-Za-z0-9_]*)/g,
        /export\s+function\s+([A-Z][A-Za-z0-9_]*)/g,
        /function\s+([A-Z][A-Za-z0-9_]*)\s*\(/g,
        /const\s+([A-Z][A-Za-z0-9_]*)\s*[:=]/g,
        /class\s+([A-Z][A-Za-z0-9_]*)\s+extends\s+React\.Component/g,
        /export\s+default\s+([A-Z][A-Za-z0-9_]*)/g
    ];
    for (const pattern of patterns) {
        let match;
        while ((match = pattern.exec(text)) != null) {
            const name = String(match?.[1] || '').trim();
            if (!name || !PASCAL_CASE_NAME.test(name)) continue;
            if (UI_COMPONENT_IGNORE_NAMES.has(name)) continue;
            candidates.add(name);
        }
    }
    return Array.from(candidates);
};

const buildUiComponentIndex = ({ uiSourceRows }) => {
    const rows = Array.isArray(uiSourceRows) ? uiSourceRows : [];
    const byName = new Map();

    for (const row of rows) {
        const relativePath = String(row?.relativePath || '').trim();
        const content = String(row?.content || '');
        if (!relativePath || !content) continue;
        const componentNames = collectComponentNameCandidates({ relativePath, content });
        for (const componentName of componentNames) {
            const current = byName.get(componentName) || {
                name: componentName,
                paths: [],
                scope: classifyScopeFromPath(relativePath),
                declarationCount: 0,
                jsxTagHits: 0
            };
            current.paths.push(relativePath);
            current.declarationCount += 1;
            const tagRegex = new RegExp(`<${componentName}(\\s|>|/)`, 'g');
            current.jsxTagHits += (content.match(tagRegex) || []).length;
            byName.set(componentName, current);
        }
    }

    const uiComponents = Array.from(byName.values())
        .map((entry) => ({
            id: makeId(`ui-component:${entry.name}:${entry.paths.join('|')}`),
            name: entry.name,
            scope: entry.scope || 'frontend',
            paths: uniqueList(entry.paths).slice(0, 8),
            declarationCount: Number(entry.declarationCount || 0),
            jsxTagHits: Number(entry.jsxTagHits || 0)
        }))
        .sort((a, b) => {
            const scoreA = Number(a.declarationCount || 0) * 5 + Number(a.jsxTagHits || 0);
            const scoreB = Number(b.declarationCount || 0) * 5 + Number(b.jsxTagHits || 0);
            return scoreB - scoreA;
        });

    const uiComponentRules = uiComponents.slice(0, 100).map((component) => {
        const primaryPath = component.paths[0] || '';
        const relatedPaths = component.paths.slice(1, 3);
        const evidence = uniqueList([primaryPath, ...relatedPaths]);
        const relatedHint = relatedPaths.length > 0
            ? ` Related declarations: ${relatedPaths.join(', ')}.`
            : '';
        return ruleFromEvidence(
            `Prefer existing UI component: ${component.name}`,
            `When requirement touches this UI area, inspect and modify \`${component.name}\` in \`${primaryPath}\` before creating a new component.${relatedHint} Keep naming in PascalCase and align with existing folder/component conventions.`,
            {
                scope: component.scope || 'frontend',
                severity: 'medium',
                confidence: 0.82,
                evidence,
                tags: ['ui-component', 'component-discovery', 'naming-convention'],
                source: 'ui-component-scan'
            }
        );
    });

    if (uiComponents.length > 0) {
        const exampleNames = uiComponents.slice(0, 12).map((item) => item.name).join(', ');
        uiComponentRules.push(ruleFromEvidence(
            'Use UI component naming index before implementation',
            `Before implementing UI requirements, match requirement language to existing component names and paths first. Prioritize these detected components: ${exampleNames}.`,
            {
                scope: 'frontend',
                severity: 'high',
                confidence: 0.88,
                evidence: uiComponents.slice(0, 6).flatMap((item) => item.paths).slice(0, 12),
                tags: ['ui-component', 'requirement-mapping', 'search-efficiency'],
                source: 'ui-component-scan'
            }
        ));
    }

    return {
        uiComponents: uiComponents.slice(0, 400),
        uiComponentRules
    };
};

const toUploadMeta = (upload, localPath, fallbackType = 'result-file') => ({
    type: fallbackType,
    fileName: path.basename(localPath),
    localPath,
    filePath: String(upload?.filePath || ''),
    fileUrl: String(upload?.ossUrl || upload?.url || '')
});

const persistAndUploadScanOutputs = async ({ resolvedProjectPath, scanResult, shouldUpload = true }) => {
    const outputDir = path.join(resolvedProjectPath, '.dsphere', '.coding', '.rule-scan-results');
    await fs.mkdir(outputDir, { recursive: true });
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const token = makeId(`${scanResult.projectName}:${scanResult.generatedAt}:${Math.random()}`).slice(0, 8);
    const baseName = `${timestamp}_${token}`;
    const summaryPath = path.join(outputDir, `${baseName}.scan-result.json`);
    const resultFileListPath = path.join(outputDir, `${baseName}.result-files.json`);
    const scanFileListPath = path.join(outputDir, `${baseName}.scanned-files.json`);

    await fs.writeFile(summaryPath, `${JSON.stringify(scanResult, null, 2)}\n`, 'utf8');
    await fs.writeFile(resultFileListPath, `${JSON.stringify({
        generatedAt: scanResult.generatedAt,
        projectName: scanResult.projectName,
        productLine: scanResult.productLine,
        projectPath: scanResult.projectPath,
        resultFiles: [
            { type: 'scan-result', path: summaryPath },
            { type: 'result-file-list', path: resultFileListPath },
            { type: 'scanned-file-list', path: scanFileListPath }
        ]
    }, null, 2)}\n`, 'utf8');
    await fs.writeFile(scanFileListPath, `${JSON.stringify({
        generatedAt: scanResult.generatedAt,
        projectName: scanResult.projectName,
        scannedFiles: Array.isArray(scanResult.evidence)
            ? scanResult.evidence.map((row) => ({
                path: String(row?.path || ''),
                sizeBytes: Number(row?.sizeBytes || 0),
                scope: String(row?.scope || ''),
                kind: String(row?.kind || '')
            }))
            : []
    }, null, 2)}\n`, 'utf8');

    const localResultFiles = [
        { type: 'scan-result', path: summaryPath },
        { type: 'result-file-list', path: resultFileListPath },
        { type: 'scanned-file-list', path: scanFileListPath }
    ];

    if (!shouldUpload) {
        return {
            localResultFiles,
            uploadedResultFiles: []
        };
    }

    const { ApiClient } = await import('../apiClient.js');
    const api = new ApiClient();
    const uploadedResultFiles = [];
    for (const row of localResultFiles) {
        const upload = await api.uploadFile(row.path, 'rule-scans/results');
        uploadedResultFiles.push(toUploadMeta(upload, row.path, row.type));
    }

    return {
        localResultFiles,
        uploadedResultFiles
    };
};

export const scanLocalProjectRules = async ({ projectPath, projectName, productLine, uploadResultFileList = true }) => {
    const resolvedProjectPath = path.resolve(String(projectPath || ''));
    const rootStat = await fs.stat(resolvedProjectPath);
    if (!rootStat.isDirectory()) {
        throw new Error('projectPath must be a directory');
    }

    const files = [];
    const queue = [''];
    while (queue.length > 0 && files.length < MAX_FILES_TO_SCAN) {
        const currentRel = queue.shift();
        const currentDir = path.join(resolvedProjectPath, currentRel);
        let entries = [];
        try {
            entries = await fs.readdir(currentDir, { withFileTypes: true });
        } catch {
            continue;
        }
        for (const entry of entries) {
            const rel = currentRel ? path.join(currentRel, entry.name) : entry.name;
            if (entry.isDirectory()) {
                if (isIgnoredDir(rel)) continue;
                queue.push(rel);
                continue;
            }
            files.push(rel);
            if (files.length >= MAX_FILES_TO_SCAN) break;
        }
    }

    const extractedRules = [];
    const scannedEvidence = [];
    let scannedSourceFileCount = 0;
    let scannedRuleFileCount = 0;
    const uiSourceRows = [];

    for (const relPath of files) {
        const ext = path.extname(relPath).toLowerCase();
        if (!TEXT_EXTENSIONS.has(ext) && !isRuleLikeFile(relPath)) continue;
        const absolutePath = path.join(resolvedProjectPath, relPath);
        let stat;
        try {
            stat = await fs.stat(absolutePath);
        } catch {
            continue;
        }
        if (!stat.isFile() || stat.size > MAX_FILE_SIZE_BYTES) continue;
        let content = '';
        try {
            content = await fs.readFile(absolutePath, 'utf8');
        } catch {
            continue;
        }
        const relativePath = toUnixPath(relPath);
        const preview = content.slice(0, 4000);
        const isSource = SOURCE_EXTENSIONS.has(ext);
        const isRuleDoc = isRuleLikeFile(relativePath) || ['.md', '.mdc', '.txt'].includes(ext);
        if (isSource) scannedSourceFileCount += 1;
        if (isRuleDoc) scannedRuleFileCount += 1;
        if (UI_SOURCE_EXTENSIONS.has(ext)) {
            uiSourceRows.push({ relativePath, content });
        }

        scannedEvidence.push({
            path: relativePath,
            sizeBytes: stat.size,
            scope: classifyScopeFromPath(relativePath),
            kind: isRuleDoc ? 'rule-doc' : 'source',
            preview
        });
        if (isSource) {
            extractedRules.push(...extractRulesFromSource({ relativePath, content }));
        }
        if (isRuleDoc) {
            extractedRules.push(...extractRulesFromRuleLikeFile({ relativePath, content }));
        }
    }

    const { uiComponents, uiComponentRules } = buildUiComponentIndex({ uiSourceRows });
    extractedRules.push(...uiComponentRules);

    const dedupe = new Map();
    for (const rule of extractedRules) {
        if (!rule.title || !rule.instruction) continue;
        const key = `${rule.scope}|${rule.title}|${rule.instruction}`.toLowerCase();
        if (dedupe.has(key)) {
            const existing = dedupe.get(key);
            existing.evidence = Array.from(new Set([...(existing.evidence || []), ...(rule.evidence || [])]));
            existing.confidence = Math.max(Number(existing.confidence || 0), Number(rule.confidence || 0));
            continue;
        }
        dedupe.set(key, rule);
    }
    const generatedRules = Array.from(dedupe.values())
        .sort((a, b) => Number(b.confidence || 0) - Number(a.confidence || 0))
        .slice(0, 160);

    const scanResult = {
        projectName: String(projectName || '').trim() || path.basename(resolvedProjectPath),
        productLine: String(productLine || '').trim() || '',
        projectPath: resolvedProjectPath,
        generatedAt: new Date().toISOString(),
        summary: {
            scannedFiles: files.length,
            scannedSourceFileCount,
            scannedRuleFileCount,
            detectedUiComponentCount: uiComponents.length,
            synthesizedRuleCount: generatedRules.length
        },
        generatedRules,
        uiComponents,
        evidence: scannedEvidence.slice(0, 1200)
    };

    const output = await persistAndUploadScanOutputs({
        resolvedProjectPath,
        scanResult,
        shouldUpload: Boolean(uploadResultFileList)
    });

    return {
        ...scanResult,
        resultFiles: output.localResultFiles,
        uploadedResultFiles: output.uploadedResultFiles
    };
};
