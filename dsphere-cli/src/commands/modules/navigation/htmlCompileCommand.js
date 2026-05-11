import fs from 'node:fs';
import path from 'node:path';
import { compileDom } from '../../../agent/dom-compiler/pipeline.js';
import { printJson, printSection, printKv, printWarn, printSuccess } from '../../ui/console.js';

const resolveProfile = (raw) => {
    const p = String(raw || '').trim().toLowerCase();
    if (p === 'minimal' || p === 'balanced' || p === 'aggressive') return p;
    return 'balanced';
};

export const cmdHtmlCompile = async ({ flags = {}, positional = [] } = {}) => {
    const inputArg = String(flags?.input || positional?.[0] || '').trim();
    if (!inputArg) {
        throw new Error(
            'Missing input HTML path. Usage: dsphere html:compile --input "<path-to-raw.html>"'
        );
    }
    const inputPathAbs = path.resolve(inputArg);
    if (!fs.existsSync(inputPathAbs)) {
        throw new Error(`Input file not found: ${inputPathAbs}`);
    }

    const profile = resolveProfile(flags?.profile);
    const outputDir = String(flags?.output || flags?.o || '').trim();
    const html = await fs.promises.readFile(inputPathAbs, 'utf8');

    const result = await compileDom(html, { profile });

    const dir = outputDir ? path.resolve(outputDir) : path.dirname(inputPathAbs);
    const stem = path.basename(inputPathAbs).replace(/\.[^.]+$/, '');
    const mdPath = path.join(dir, `${stem}.compiled.md`);
    const jsonPath = path.join(dir, `${stem}.compiled.json`);

    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(mdPath, result.markdown, 'utf8');
    await fs.promises.writeFile(jsonPath, JSON.stringify(result.json, null, 2), 'utf8');

    const meta = result.metadata;
    const summary = {
        ok: true,
        inputPath: inputPathAbs,
        profile,
        markdownPath: mdPath,
        jsonPath,
        blocksDetected: meta.blocksDetected,
        collectionsDetected: meta.collectionsDetected,
        tokensSaved: `${meta.tokensSaved}%`,
        originalBytes: meta.originalByteLength,
        markdownChars: result.markdown.length,
        markdownLines: result.markdown ? result.markdown.split(/\r?\n/).length : 0
    };

    if (flags?.json) {
        printJson(summary);
        return;
    }

    printSection('HTML Compile');
    printKv('Input', inputPathAbs);
    printKv('Profile', profile);
    printKv('Markdown Output', mdPath);
    printKv('JSON Output', jsonPath);
    printKv('Blocks Detected', String(meta.blocksDetected));
    printKv('Collections Detected', String(meta.collectionsDetected));
    printKv('Token Savings', `${meta.tokensSaved}%`);
    printKv('Original Size', `${meta.originalByteLength} bytes`);
    printKv('Markdown Size', `${summary.markdownChars} chars, ${summary.markdownLines} lines`);

    if (!result.markdown) {
        printWarn('Markdown output is empty.');
    } else {
        printSuccess('HTML compiled successfully.');
    }
};
