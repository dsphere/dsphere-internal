/**
 * Bridge tasks that scrape the live DOM into delimited output: generic table/row CSS extraction (`runDomExtractCsv`)
 * and the customers-export CSV path (`runCustomersExportCsv`), including base64 packaging for the bridge result.
 */
import { throwIfTaskCancelled } from './taskRunnerCancel.js';
import { ensureTaskTab } from './taskRunnerTab.js';
import { encodeBase64Utf8, rowsToCsv } from './taskRunnerCsv.js';
import { countNonEmptyRows } from './taskRunnerExtractRows.js';

export const runDomExtractCsv = async (task, context = {}) => {
    throwIfTaskCancelled(context);
    const tabId = await ensureTaskTab(task);
    const payload = task?.taskPayload || {};
    const outputSpec = task?.outputSpec || {};
    const injectionResults = await chrome.scripting.executeScript({
        target: { tabId, allFrames: true },
        world: 'MAIN',
        func: (inputPayload = {}, inputOutputSpec = {}) => {
            try {
                const normalizeText = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
                const MAX_ROWS = 500;
                const tableSelector = String(inputPayload.tableSelector || 'table').trim() || 'table';
                const rowSelector = String(inputPayload.rowSelector || 'tbody tr').trim() || 'tbody tr';
                const includeHeader = inputPayload.includeHeader !== false;

                const splitTopLevelCommas = (sel) => {
                    const s = String(sel || '').trim();
                    if (!s) return [];
                    const parts = [];
                    let depth = 0;
                    let quote = '';
                    let cur = '';
                    for (let i = 0; i < s.length; i += 1) {
                        const c = s[i];
                        if (quote) {
                            cur += c;
                            if (c === quote && s[i - 1] !== '\\') quote = '';
                            continue;
                        }
                        if (c === '"' || c === "'") {
                            quote = c;
                            cur += c;
                            continue;
                        }
                        if (c === '(' || c === '[') depth += 1;
                        else if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
                        else if (c === ',' && depth === 0) {
                            if (cur.trim()) parts.push(cur.trim());
                            cur = '';
                            continue;
                        }
                        cur += c;
                    }
                    if (cur.trim()) parts.push(cur.trim());
                    return parts.length ? parts : [s];
                };

                const safeQuerySelector = (root, sel) => {
                    if (!sel) return null;
                    try {
                        return root.querySelector(sel);
                    } catch {
                        return null;
                    }
                };

                const safeQuerySelectorAll = (root, sel) => {
                    if (!sel) return [];
                    try {
                        return Array.from(root.querySelectorAll(sel));
                    } catch {
                        return [];
                    }
                };

                const dedupeElements = (elements) => {
                    const seen = new Set();
                    const out = [];
                    for (const el of elements) {
                        if (!el || seen.has(el)) continue;
                        seen.add(el);
                        out.push(el);
                    }
                    return out;
                };

                const pickRowElements = () => {
                    const rowAlts = splitTopLevelCommas(rowSelector).filter(Boolean);
                    const rowSels = rowAlts.length ? rowAlts : [rowSelector];
                    const containerAlts = splitTopLevelCommas(tableSelector).filter(Boolean);
                    const containerSels = containerAlts.length ? containerAlts : [tableSelector];

                    for (const containerSel of containerSels) {
                        const scope = containerSel
                            ? safeQuerySelector(document, containerSel)
                            : document.documentElement;
                        if (containerSel && !scope) continue;
                        const root = scope || document.documentElement;
                        for (const rs of rowSels) {
                            const found = dedupeElements(safeQuerySelectorAll(root, rs));
                            if (found.length > 0) return found.slice(0, MAX_ROWS);
                        }
                    }
                    for (const rs of rowSels) {
                        const found = dedupeElements(safeQuerySelectorAll(document, rs));
                        if (found.length > 0) return found.slice(0, MAX_ROWS);
                    }
                    throw new Error(
                        `No rows matched (containers: ${containerSels.length}, row: ${rowSelector})`
                    );
                };

                const rowElements = pickRowElements();

                const configuredColumns = Array.isArray(inputPayload.columns) ? inputPayload.columns : [];
                const headerTable = rowElements[0] ? rowElements[0].closest('table') : null;
                const inferredColumns = headerTable
                    ? Array.from(headerTable.querySelectorAll('thead th')).map((th) => normalizeText(th.textContent || ''))
                    : [];
                const columns = configuredColumns.length > 0
                    ? configuredColumns.map((column, index) => String(column?.name || `col_${index + 1}`))
                    : inferredColumns;

                const pickFirstMatchingNode = (rowElement, selectorStr) => {
                    const alts = splitTopLevelCommas(selectorStr).filter(Boolean);
                    const sels = alts.length ? alts : [selectorStr];
                    for (const sel of sels) {
                        const node = safeQuerySelector(rowElement, sel);
                        if (node) return node;
                    }
                    return null;
                };

                const cellFromColumn = (rowElement, column) => {
                    const selector = String(column?.selector || '').trim();
                    const attr = String(column?.attr || '').trim();
                    const attrLower = attr.toLowerCase();
                    const node = selector ? pickFirstMatchingNode(rowElement, selector) : null;
                    if (!node) return '';
                    if (attrLower === 'text' || attrLower === 'textcontent') {
                        return normalizeText(node.textContent || '');
                    }
                    if (attrLower === 'innertext') {
                        return normalizeText(node.innerText || node.textContent || '');
                    }
                    if (attrLower === 'html' || attrLower === 'innerhtml') {
                        return normalizeText(node.innerHTML || '');
                    }
                    if (attrLower === 'href' || attrLower === 'src') {
                        if (node instanceof HTMLAnchorElement) {
                            return normalizeText(node.getAttribute('href') || node.href || '');
                        }
                        if (node instanceof HTMLImageElement) {
                            return normalizeText(node.getAttribute('src') || node.src || '');
                        }
                    }
                    if (attr) {
                        const fromAttr = node.getAttribute && node.getAttribute(attr);
                        if (fromAttr != null && String(fromAttr).trim() !== '') {
                            return normalizeText(fromAttr);
                        }
                    }
                    return normalizeText(node.innerText || node.textContent || '');
                };

                const rows = rowElements.map((rowElement) => {
                    if (configuredColumns.length > 0) {
                        let cells = configuredColumns.map((column) => cellFromColumn(rowElement, column));
                        if (cells.every((c) => !String(c || '').trim())) {
                            const blob = normalizeText(rowElement.innerText || rowElement.textContent || '');
                            if (blob) {
                                cells = [
                                    blob,
                                    ...Array(Math.max(0, configuredColumns.length - 1)).fill('')
                                ];
                            }
                        }
                        return cells;
                    }
                    const cells = rowElement.querySelectorAll('td, th');
                    if (cells.length > 0) {
                        return Array.from(cells).map((cell) => normalizeText(cell.textContent || ''));
                    }
                    return [normalizeText(rowElement.innerText || rowElement.textContent || '')];
                });

                return {
                    ok: true,
                    columns: columns.length > 0 ? columns : (rows[0] || []).map((_, index) => `col_${index + 1}`),
                    rows,
                    metadata: {
                        pageUrl: window.location.href,
                        extractedAt: new Date().toISOString(),
                        includeHeader: Boolean(includeHeader),
                        format: String(inputOutputSpec?.format || 'csv'),
                        rowCount: rows.length,
                        frameHref: String(window.location.href || '')
                    }
                };
            } catch (e) {
                return {
                    ok: false,
                    error: String(e?.message || e),
                    columns: [],
                    rows: [],
                    metadata: { pageUrl: String(window.location.href || ''), frameHref: String(window.location.href || '') }
                };
            }
        },
        args: [payload, outputSpec]
    });

    const candidates = (injectionResults || [])
        .map((entry) => entry?.result)
        .filter((r) => r && r.ok === true && Array.isArray(r.rows) && r.rows.length > 0);

    const scoreResult = (r) => {
        const nonEmptyRows = countNonEmptyRows(r.rows);
        return nonEmptyRows * 1_000_000 + r.rows.length;
    };

    let best = null;
    let bestScore = -1;
    for (const r of candidates) {
        const s = scoreResult(r);
        if (s > bestScore) {
            bestScore = s;
            best = r;
        }
    }

    if (!best) {
        const errors = (injectionResults || [])
            .map((entry) => entry?.result?.error)
            .filter(Boolean);
        throw new Error(
            errors.length > 0
                ? `DOM extract failed (all frames): ${errors.join(' | ')}`
                : 'DOM extract produced no rows in any frame'
        );
    }

    const columns = Array.isArray(best.columns) ? best.columns : [];
    const rows = Array.isArray(best.rows) ? best.rows : [];
    const metadata = best.metadata && typeof best.metadata === 'object' ? best.metadata : {};

    if (countNonEmptyRows(rows) <= 0) {
        throw new Error('dom_extract_csv: merged result has no non-empty cells');
    }

    const csvContent = rowsToCsv({ columns, rows });
    return {
        output: {
            format: 'csv',
            columns,
            rows,
            metadata,
            artifacts: [
                {
                    kind: 'csv',
                    fileName: String(payload?.outputSpec?.fileName || outputSpec?.fileName || 'customers-export.csv').trim() || 'customers-export.csv',
                    mimeType: 'text/csv',
                    contentBase64: encodeBase64Utf8(csvContent, { withBom: true })
                }
            ]
        }
    };
};

export const runCustomersExportCsv = async (task, context = {}) => {
    throwIfTaskCancelled(context);
    const payload = task?.taskPayload && typeof task.taskPayload === 'object' ? task.taskPayload : {};
    const normalizedTask = {
        ...task,
        taskPayload: {
            tableSelector: payload.tableSelector || 'table',
            rowSelector: payload.rowSelector || 'tbody tr',
            columns: Array.isArray(payload.columns) ? payload.columns : [],
            outputSpec: payload.outputSpec || {},
            tabUrl: payload.tabUrl || task?.tabUrl || ''
        }
    };
    return runDomExtractCsv(normalizedTask, context);
};
