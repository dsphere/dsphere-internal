/**
 * Labeling heuristics for semantic enrichment.
 * Extracted and improved from llmTextConverter.js contact/label logic.
 */

export const normalizeEmail = (value) => {
    const t = String(value || '').trim();
    const m = t.match(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i);
    return m ? String(m[0]).trim() : '';
};

export const normalizePhone = (value) => {
    const t = String(value || '').trim();
    const cleaned = t.replace(/[^\d+().\-\s]/g, '').trim();
    const digits = cleaned.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) return '';
    return cleaned;
};

export const isLikelyLabel = (value) => {
    const t = String(value || '').trim();
    if (!t || t.length > 60) return false;
    if (/[|]/.test(t)) return false;
    if (/[.!?]\s*$/.test(t)) return false;
    return t.split(/\s+/).filter(Boolean).length <= 6;
};

const KV_PATTERN = /^([A-Za-z][A-Za-z\s]{0,40})\s*:\s*(.+)$/;

/**
 * Extract key-value pairs from text lines.
 * Matches patterns like "Price: $100", "Date: 2024-01-01".
 */
export const extractKeyValuePairs = (text) => {
    const pairs = [];
    const lines = String(text || '').split('\n');
    for (const line of lines) {
        const trimmed = line.trim();
        const m = trimmed.match(KV_PATTERN);
        if (m && isLikelyLabel(m[1])) {
            pairs.push({ key: m[1].trim(), value: m[2].trim() });
        }
    }
    return pairs;
};

/**
 * Detect the most likely title for a block:
 * 1. Block's own content if it's a heading
 * 2. First child heading
 * 3. Largest or first strong/b text
 */
export const detectTitle = (block) => {
    if (block.type === 'heading') return block.content;
    if (Array.isArray(block.children)) {
        for (const child of block.children) {
            if (child.type === 'heading' && child.content) return child.content;
        }
    }
    return '';
};

/**
 * Classify a link by its href pattern.
 */
export const classifyLink = (href) => {
    const h = String(href || '').trim();
    if (/^\s*mailto:/i.test(h)) return 'email';
    if (/^\s*tel:/i.test(h)) return 'phone';
    if (/^https?:/i.test(h)) return 'url';
    return 'other';
};

/**
 * Extract contact-specific info from a link object.
 */
export const extractContactFromLink = (link) => {
    const href = String(link?.href || '').trim();
    const text = String(link?.text || '').trim();
    const kind = classifyLink(href);
    if (kind === 'email') {
        const email = normalizeEmail(href.replace(/^\s*mailto:\s*/i, '')) || normalizeEmail(text);
        return email ? { type: 'email', value: email } : null;
    }
    if (kind === 'phone') {
        const phone = normalizePhone(href.replace(/^\s*tel:\s*/i, '')) || normalizePhone(text);
        return phone ? { type: 'phone', value: phone } : null;
    }
    if (kind === 'url' && /website/i.test(text)) {
        return { type: 'website', value: href };
    }
    return null;
};
