/**
 * Delimited text and base64 helpers for bridge CSV/TSV artifacts (quoting rules, UTF-8 BOM option).
 * Used when packaging extracted tables for download or API `contentBase64` fields.
 */
const toDelimitedCell = (value, delimiter = ',') => {
    const raw = value == null ? '' : String(value);
    if (delimiter === '\t') {
        if (/[\t\n\r"]/.test(raw)) {
            return `"${raw.replace(/"/g, '""')}"`;
        }
        return raw;
    }
    if (/["\n,]/.test(raw)) {
        return `"${raw.replace(/"/g, '""')}"`;
    }
    return raw;
};

const rowsToDelimited = ({ columns = [], rows = [], delimiter = ',' } = {}) => {
    const header = columns.map((column) => toDelimitedCell(column, delimiter)).join(delimiter);
    if (!Array.isArray(rows) || rows.length <= 0) {
        return `${header}\n`;
    }
    const rowWidths = rows.map((r) => (Array.isArray(r) ? r.length : 0));
    const width = columns.length > 0 ? columns.length : (rowWidths.length > 0 ? Math.max(...rowWidths) : 0);
    const lines = rows.map((row) => {
        const r = Array.isArray(row) ? row : [];
        const cells = [];
        const n = width > 0 ? width : r.length;
        for (let i = 0; i < n; i += 1) {
            cells.push(toDelimitedCell(r[i] ?? '', delimiter));
        }
        return cells.join(delimiter);
    });
    return `${header}\n${lines.join('\n')}`;
};

export const rowsToCsv = (opts) => rowsToDelimited({ ...opts, delimiter: ',' });

export const rowsToTsv = (opts) => rowsToDelimited({ ...opts, delimiter: '\t' });

export const encodeBase64Utf8 = (value, { withBom = false } = {}) => {
    const contentBytes = new TextEncoder().encode(String(value || ''));
    const utf8 = withBom
        ? new Uint8Array([0xEF, 0xBB, 0xBF, ...contentBytes])
        : contentBytes;
    let binary = '';
    for (const byte of utf8) binary += String.fromCharCode(byte);
    return btoa(binary);
};
