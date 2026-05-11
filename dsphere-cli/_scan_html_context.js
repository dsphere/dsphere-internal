// Development helper script - not for production use
// Scans HTML files for specific patterns and reports matches with context

const fs = require('fs');
const path = require('path');

// Usage: node _scan_html_context.js <html-file-path> [pattern1] [pattern2] ...
const htmlFilePath = process.argv[2] || 'example.html';
const patterns = process.argv.slice(3).length > 0
    ? process.argv.slice(3)
    : ['class=', 'data-', 'id='];

if (!fs.existsSync(htmlFilePath)) {
    console.error(`File not found: ${htmlFilePath}`);
    console.error('Usage: node _scan_html_context.js <html-file-path> [pattern1] [pattern2] ...');
    process.exit(1);
}

const html = fs.readFileSync(htmlFilePath, 'utf8');
console.log(`Read ${html.length} characters from ${htmlFilePath}\n`);

const WINDOW = 200; // Context window size

function report(label, regex, maxMatches = 80) {
    const matches = [];
    let match;
    const flags = regex.global ? regex.flags : regex.flags + 'g';
    const r = new RegExp(regex.source, flags);

    while ((match = r.exec(html)) !== null && matches.length < maxMatches) {
        const i = match.index;
        const hit = match[0];
        const start = Math.max(0, i - WINDOW);
        const end = Math.min(html.length, i + hit.length + WINDOW);
        matches.push({ index: i, hit, context: html.slice(start, end) });
        if (match[0].length === 0) r.lastIndex++;
    }

    const capped = matches.length >= maxMatches ? ', capped' : '';
    console.log(`=== ${label} (${matches.length} matches${capped}) ===`);
    matches.forEach((x, n) => {
        const h = x.hit.length > 100 ? JSON.stringify(x.hit.slice(0, 100)) + '...' : JSON.stringify(x.hit);
        console.log(`\n--- #${n + 1} @${x.index} hit:${h} ---`);
        const oneLine = x.context.replace(/\s+/g, ' ');
        console.log(oneLine.length > 600 ? oneLine.slice(0, 600) + '...' : oneLine);
    });
}

// Run reports for each pattern
patterns.forEach(pattern => {
    try {
        const regex = new RegExp(pattern, 'gi');
        report(`Pattern: ${pattern}`, regex);
    } catch (e) {
        console.error(`Invalid pattern: ${pattern} - ${e.message}`);
    }
});
