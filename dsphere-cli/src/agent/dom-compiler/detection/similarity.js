/**
 * Structure hashing and similarity functions for repetition detection.
 */

/**
 * Produce a structural fingerprint from a block's tag + children tag pattern.
 * Ignores text content -- only shape matters.
 */
export function hashBlockStructure(block) {
    if (!block) return '';
    const parts = [block.type, block.tag];
    if (Array.isArray(block.children)) {
        for (const child of block.children) {
            parts.push(child.type + ':' + child.tag);
            if (Array.isArray(child.children) && child.children.length > 0) {
                parts.push('[' + child.children.map((c) => c.type + ':' + c.tag).join(',') + ']');
            }
        }
    }
    return parts.join('|');
}

/**
 * Jaccard similarity of two sets (arrays treated as sets).
 * Returns 0..1 where 1 = identical sets.
 */
export function jaccardSimilarity(arrA, arrB) {
    const setA = new Set(arrA);
    const setB = new Set(arrB);
    if (setA.size === 0 && setB.size === 0) return 1;
    let intersection = 0;
    for (const item of setA) {
        if (setB.has(item)) intersection += 1;
    }
    const union = setA.size + setB.size - intersection;
    return union === 0 ? 0 : intersection / union;
}

/**
 * Compare two block structures for similarity.
 * Returns 0..1 score.
 */
export function structureSimilarity(blockA, blockB) {
    const hashA = hashBlockStructure(blockA);
    const hashB = hashBlockStructure(blockB);
    if (hashA === hashB) return 1;

    const partsA = hashA.split('|');
    const partsB = hashB.split('|');
    return jaccardSimilarity(partsA, partsB);
}
