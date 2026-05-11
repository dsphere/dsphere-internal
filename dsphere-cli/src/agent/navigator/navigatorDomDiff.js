/**
 * Navigator DOM Diff — structural fingerprinting and incremental diffing.
 *
 * Used by the navigator engine to send compact diffs instead of full DOM
 * on subsequent steps, reducing WS payload size and LLM token cost.
 */
import crypto from 'node:crypto';

/**
 * Compute a structural fingerprint of HTML by hashing the tag skeleton.
 * Strips text content and attribute values, keeping only tag names, ids, and class names.
 */
export const computeDomFingerprint = (html) => {
    const s = String(html || '');
    if (!s) return '';
    const skeleton = s.replace(/>([^<]*)</g, '><')
        .replace(/\s(style|data-[a-z-]+|on[a-z]+)="[^"]*"/gi, '')
        .replace(/\s(style|data-[a-z-]+|on[a-z]+)='[^']*'/gi, '');
    return crypto.createHash('sha256').update(skeleton, 'utf8').digest('hex').slice(0, 32);
};

/**
 * Compute a compact structural diff between two HTML strings.
 * Returns a JSON-serializable diff object with:
 * - `baseFingerprint`: fingerprint of previousHtml
 * - `currentFingerprint`: fingerprint of currentHtml
 * - `patches`: array of { op: 'replace'|'insert'|'delete', path, value? }
 *
 * Uses a line-based diff on the tag structure for simplicity and speed.
 * Falls back to full replacement if the diff is larger than the original.
 */
export const computeDomDiff = (previousHtml, currentHtml) => {
    const prev = String(previousHtml || '');
    const curr = String(currentHtml || '');
    const baseFingerprint = computeDomFingerprint(prev);
    const currentFingerprint = computeDomFingerprint(curr);

    if (prev === curr) {
        return { baseFingerprint, currentFingerprint, patches: [], unchanged: true };
    }

    const prevLines = prev.split('\n');
    const currLines = curr.split('\n');
    const patches = [];

    const maxLines = Math.max(prevLines.length, currLines.length);
    let changeStart = -1;

    for (let i = 0; i < maxLines; i++) {
        const pLine = i < prevLines.length ? prevLines[i] : undefined;
        const cLine = i < currLines.length ? currLines[i] : undefined;

        if (pLine !== cLine) {
            if (changeStart < 0) changeStart = i;
        } else if (changeStart >= 0) {
            patches.push({
                op: 'replace',
                start: changeStart,
                end: i,
                lines: currLines.slice(changeStart, i)
            });
            changeStart = -1;
        }
    }
    if (changeStart >= 0) {
        patches.push({
            op: 'replace',
            start: changeStart,
            end: maxLines,
            lines: currLines.slice(changeStart)
        });
    }

    const diffSize = JSON.stringify(patches).length;
    const fullSize = curr.length;
    // Avoid fullReplacement for small payloads: patch JSON overhead dominates vs. short `curr`.
    const minSizeForFullReplaceHeuristic = 80;

    if (
        fullSize >= minSizeForFullReplaceHeuristic &&
        diffSize >= fullSize * 0.8
    ) {
        return { baseFingerprint, currentFingerprint, patches: null, fullReplacement: true };
    }

    return { baseFingerprint, currentFingerprint, patches };
};

/**
 * Apply a diff to reconstruct the current HTML from the base.
 * Used for testing and server-side reconstruction.
 */
export const applyDomDiff = (baseHtml, diff) => {
    if (!diff) return baseHtml;
    if (diff.unchanged) return baseHtml;
    if (diff.fullReplacement) return null;
    if (!diff.patches || diff.patches.length === 0) return baseHtml;

    const lines = String(baseHtml || '').split('\n');
    const sortedPatches = [...diff.patches].sort((a, b) => b.start - a.start);

    for (const patch of sortedPatches) {
        if (patch.op === 'replace') {
            const deleteCount = (patch.end || patch.start + 1) - patch.start;
            lines.splice(patch.start, deleteCount, ...(patch.lines || []));
        }
    }
    return lines.join('\n');
};
