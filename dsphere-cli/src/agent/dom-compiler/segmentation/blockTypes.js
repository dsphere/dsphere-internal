/**
 * Block type constants and factory for the structural block tree.
 */

export const BLOCK_TYPE = Object.freeze({
    HEADING:    'heading',
    PARAGRAPH:  'paragraph',
    LIST:       'list',
    LIST_ITEM:  'listItem',
    TABLE:      'table',
    SECTION:    'section',
    CARD:       'card',
    GRID:       'grid',
    COLLECTION: 'collection',
    LINK:       'link',
    IMAGE:      'image',
    DL:         'dl',
    UNKNOWN:    'unknown'
});

let _blockIdSeq = 0;

export function resetBlockIdSequence() {
    _blockIdSeq = 0;
}

/**
 * Create a typed block node.
 * @param {string} type  One of BLOCK_TYPE values.
 * @param {object} [props]
 */
export function createBlock(type, props = {}) {
    _blockIdSeq += 1;
    return {
        id: _blockIdSeq,
        type,
        tag: props.tag || '',
        content: props.content || '',
        title: props.title || '',
        links: Array.isArray(props.links) ? props.links : [],
        metadata: props.metadata && typeof props.metadata === 'object' ? props.metadata : {},
        children: Array.isArray(props.children) ? props.children : [],
        selector: props.selector || null,
        depth: typeof props.depth === 'number' ? props.depth : 0,
        confidence: typeof props.confidence === 'number' ? props.confidence : 0,
        element: props.element || null
    };
}
