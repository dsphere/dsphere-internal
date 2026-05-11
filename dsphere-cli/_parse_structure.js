// Development helper script - not for production use
// Example: Parse HTML structure from a file for analysis

const fs = require('fs');
const path = require('path');

// Usage: node _parse_structure.js <html-file-path>
const htmlFilePath = process.argv[2] || 'example.html';

if (!fs.existsSync(htmlFilePath)) {
    console.error(`File not found: ${htmlFilePath}`);
    process.exit(1);
}

const html = fs.readFileSync(htmlFilePath, 'utf8');
console.log(`Read ${html.length} characters from ${htmlFilePath}`);

// Example: Find specific text
const searchTerm = process.argv[3];
if (searchTerm) {
    const idx = html.indexOf(searchTerm);
    if (idx > -1) {
        const start = Math.max(0, idx - 200);
        const end = Math.min(html.length, idx + 500);
        console.log(`\n=== AROUND "${searchTerm}" ===`);
        console.log(html.substring(start, end));
    } else {
        console.log(`\n"${searchTerm}" not found in file`);
    }
}
