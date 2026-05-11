import { takePlannerTerminalTabularForBridge } from './dspherecli.plannerTerminalTabular.js';

/**
 * Build CSV/TSV text and base64 artifacts for extension bridge complete —
 * mirrors extension taskRunner rowsToDelimited + UTF-8 BOM encoding.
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

export const rowsToDelimitedExtensionArtifact = ({ columns = [], rows = [], delimiter = ',' } = {}) => {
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

export const encodeBase64Utf8WithBom = (value) => {
    const contentBytes = Buffer.from(String(value || ''), 'utf8');
    return Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), contentBytes]).toString('base64');
};

/**
 * When the extension returns tabular rows without contentBase64, attach one artifact (BOM UTF-8).
 * @param {object} result normalized bridge result
 * @param {{ taskPayload?: object, outputSpec?: object }} task bridge task row
 * @returns {object}
 */
/**
 * If the extension set `metadata.serverStoredPlannerTabular`, pull columns/rows from
 * the server plan-step store (one-shot `take`).
 * @param {object} result
 * @param {{ taskSessionId?: string }} task
 * @returns {object}
 */
export const mergePlannerStoredTabularIntoBridgeResult = (result, task) => {
    const out = result && typeof result === 'object' && !Array.isArray(result) ? result : {};
    const output = out.output && typeof out.output === 'object' ? out.output : null;
    if (!output || !task?.taskSessionId) return out;
    const meta = output.metadata && typeof output.metadata === 'object' ? output.metadata : {};
    if (!meta.serverStoredPlannerTabular) return out;
    const blob = takePlannerTerminalTabularForBridge(task.taskSessionId);
    if (!blob || !Array.isArray(blob.columns) || !Array.isArray(blob.rows)) return out;
    output.columns = blob.columns;
    output.rows = blob.rows;
    const nextMeta = { ...meta };
    delete nextMeta.serverStoredPlannerTabular;
    if (blob.plannerReason && !String(nextMeta.plannerReason || '').trim()) {
        nextMeta.plannerReason = blob.plannerReason;
    }
    output.metadata = nextMeta;
    return out;
};

export const enrichBridgeCompleteResultWithTabularArtifact = (result, task) => {
    const out = result && typeof result === 'object' && !Array.isArray(result) ? result : {};
    const output = out.output && typeof out.output === 'object' ? out.output : null;
    if (!output) return out;
    const fmt = String(output.format || '').trim().toLowerCase();
    const meta = output.metadata && typeof output.metadata === 'object' ? output.metadata : {};
    const modelDom = Boolean(meta.modelDomExtraction);
    const wantsDelimited = fmt === 'csv' || fmt === 'tsv' || modelDom;
    if (!wantsDelimited) return out;
    const artifacts = Array.isArray(output.artifacts) ? output.artifacts : [];
    const hasB64 = artifacts.some((a) => String(a?.contentBase64 || '').trim().length > 0);
    if (hasB64) return out;
    const columns = Array.isArray(output.columns) ? output.columns : [];
    const rows = Array.isArray(output.rows) ? output.rows : [];
    const hasNonEmptyCell = rows.some(
        (row) => Array.isArray(row) && row.some((c) => String(c ?? '').trim().length > 0)
    );
    if (!hasNonEmptyCell || columns.length <= 0) return out;

    const resolvedFormat = fmt === 'tsv' ? 'tsv' : 'csv';
    const delimiter = resolvedFormat === 'tsv' ? '\t' : ',';
    const body = rowsToDelimitedExtensionArtifact({ columns, rows, delimiter });

    const payload = task?.taskPayload && typeof task.taskPayload === 'object' ? task.taskPayload : {};
    const outSpecTask = task?.outputSpec && typeof task.outputSpec === 'object' ? task.outputSpec : {};
    const nestedOutSpec = payload?.outputSpec && typeof payload.outputSpec === 'object' ? payload.outputSpec : {};
    const fileName = String(
        nestedOutSpec?.fileName || outSpecTask?.fileName || (resolvedFormat === 'tsv' ? 'export.tsv' : 'export.csv')
    ).trim() || (resolvedFormat === 'tsv' ? 'export.tsv' : 'export.csv');
    const mimeType = resolvedFormat === 'tsv' ? 'text/tab-separated-values' : 'text/csv';

    output.format = resolvedFormat;
    output.artifacts = [{
        kind: resolvedFormat,
        fileName,
        mimeType,
        contentBase64: encodeBase64Utf8WithBom(body)
    }];
    return out;
};
