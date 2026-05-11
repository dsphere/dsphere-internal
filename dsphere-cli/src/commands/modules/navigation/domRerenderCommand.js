import fs from 'node:fs';
import path from 'node:path';
import { cleanPlannerDomHtmlCheerio } from '../../../agent/dom-compiler/parser/htmlCleaner.js';
import { printJson, printSection, printKv, printWarn, printSuccess } from '../../ui/console.js';

const clip = (value, max = 240) => {
    const text = String(value || '');
    if (text.length <= max) return text;
    return `${text.slice(0, max)}...[truncated ${text.length - max} chars]`;
};

const resolveProfile = (raw) => {
    const p = String(raw || '').trim().toLowerCase();
    if (p === 'minimal' || p === 'balanced' || p === 'aggressive') return p;
    return 'balanced';
};

const resolveOutputPaths = (inputPathAbs, flags = {}) => {
    const explicitMd = String(flags?.output || flags?.['output-md'] || '').trim();
    const explicitStructured = String(flags?.['output-structured'] || '').trim();
    const explicitCleaned = String(flags?.['output-cleaned'] || '').trim();
    const explicitMeta = String(flags?.['output-meta'] || '').trim();
    if (explicitMd) {
        return {
            markdownPathAbs: path.resolve(explicitMd),
            structuredPathAbs: explicitStructured ? path.resolve(explicitStructured) : '',
            cleanedPathAbs: explicitCleaned ? path.resolve(explicitCleaned) : '',
            metaPathAbs: explicitMeta ? path.resolve(explicitMeta) : ''
        };
    }
    const dir = path.dirname(inputPathAbs);
    const base = path.basename(inputPathAbs);
    if (base === 'planner-dom-raw.html') {
        return {
            markdownPathAbs: path.join(dir, 'planner-dom-llm.md'),
            structuredPathAbs: path.join(dir, 'planner-dom-structured.txt'),
            cleanedPathAbs: path.join(dir, 'planner-dom-cleaned.html'),
            metaPathAbs: path.join(dir, 'planner-dom-clean-meta.json')
        };
    }
    const stem = base.replace(/\.[^.]+$/, '');
    return {
        markdownPathAbs: path.join(dir, `${stem}.llm.md`),
        structuredPathAbs: path.join(dir, `${stem}.structured.txt`),
        cleanedPathAbs: path.join(dir, `${stem}.cleaned.html`),
        metaPathAbs: path.join(dir, `${stem}.clean-meta.json`)
    };
};

export const cmdDomRerender = async ({ flags = {}, positional = [] } = {}) => {
    const inputArg = String(flags?.input || positional?.[0] || '').trim();
    if (!inputArg) {
        throw new Error('Missing input HTML path. Usage: dsphere dom:rerender --input "<path-to-planner-dom-raw.html>"');
    }
    const inputPathAbs = path.resolve(inputArg);
    const exists = fs.existsSync(inputPathAbs);
    if (!exists) {
        throw new Error(`Input file not found: ${inputPathAbs}`);
    }
    const profile = resolveProfile(flags?.profile);
    const html = await fs.promises.readFile(inputPathAbs, 'utf8');
    const cleaned = await cleanPlannerDomHtmlCheerio(html, { profile });
    const markdown = String(cleaned?.domLlmMarkdownText || '').trim();
    const structured = String(cleaned?.domLlmStructuredText || '').trim();
    const cleanedHtml = String(cleaned?.html || '').trim();
    const stats = cleaned?.stats && typeof cleaned.stats === 'object' ? cleaned.stats : {};

    const { markdownPathAbs, structuredPathAbs, cleanedPathAbs, metaPathAbs } = resolveOutputPaths(inputPathAbs, flags);
    await fs.promises.mkdir(path.dirname(markdownPathAbs), { recursive: true });
    await fs.promises.writeFile(markdownPathAbs, markdown, 'utf8');
    if (structuredPathAbs) {
        await fs.promises.writeFile(structuredPathAbs, structured, 'utf8');
    }
    if (cleanedPathAbs) {
        await fs.promises.writeFile(cleanedPathAbs, cleanedHtml, 'utf8');
    }
    if (metaPathAbs) {
        const payload = {
            generatedAt: new Date().toISOString(),
            inputPath: inputPathAbs,
            output: {
                markdownPath: markdownPathAbs,
                structuredPath: structuredPathAbs || null,
                cleanedHtmlPath: cleanedPathAbs || null
            },
            profile,
            stats
        };
        await fs.promises.writeFile(metaPathAbs, JSON.stringify(payload, null, 2), 'utf8');
    }

    const summary = {
        ok: true,
        inputPath: inputPathAbs,
        profile,
        markdownPath: markdownPathAbs,
        structuredPath: structuredPathAbs || null,
        cleanedHtmlPath: cleanedPathAbs || null,
        metaPath: metaPathAbs || null,
        markdownChars: markdown.length,
        markdownLines: markdown ? markdown.split(/\r?\n/).length : 0
    };
    if (flags?.json) {
        printJson(summary);
        return;
    }
    printSection('DOM Markdown Re-render');
    printKv('Input', inputPathAbs);
    printKv('Profile', profile);
    printKv('Markdown', markdownPathAbs);
    if (structuredPathAbs) printKv('Structured', structuredPathAbs);
    if (cleanedPathAbs) printKv('Cleaned HTML', cleanedPathAbs);
    if (metaPathAbs) printKv('Meta', metaPathAbs);
    printKv('Markdown Size', `${summary.markdownChars} chars, ${summary.markdownLines} lines`);
    if (!markdown) {
        printWarn('Markdown output is empty.');
    } else {
        printSuccess('Markdown artifacts regenerated.');
        printKv('Markdown Preview', clip(markdown.replace(/\r?\n/g, ' | '), 300));
    }
};
