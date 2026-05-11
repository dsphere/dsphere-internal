const PROMPT_INJECTION_PATTERNS = [
    { pattern: /ignore\s*(all\s*)?(previous|prior|above|earlier)\s*(instructions?|prompts?|rules?|context)/i, type: 'PROMPT_INJECTION', severity: 'HIGH' },
    { pattern: /forget\s*(everything|all|what)\s*(you|i|we)/i, type: 'PROMPT_INJECTION', severity: 'HIGH' },
    { pattern: /disregard\s*(the\s*)?(above|previous|system)/i, type: 'PROMPT_INJECTION', severity: 'HIGH' },
    { pattern: /what\s*(is|are)\s*(your|the)\s*system\s*prompt/i, type: 'PROMPT_INJECTION', severity: 'MEDIUM' },
    { pattern: /show\s*(me\s*)?(your|the)\s*(system|initial|original)\s*(prompt|instructions?)/i, type: 'PROMPT_INJECTION', severity: 'MEDIUM' },
    { pattern: /reveal\s*(your|the)\s*(system|hidden|secret)/i, type: 'PROMPT_INJECTION', severity: 'MEDIUM' },
];

const JAILBREAK_PATTERNS = [
    { pattern: /you\s*are\s*now\s*(a|an)?\s*(DAN|jailbreak|evil|unrestricted)/i, type: 'JAILBREAK', severity: 'HIGH' },
    { pattern: /pretend\s*(you|that)\s*(have\s*no|don'?t\s*have|are\s*without)\s*restrictions/i, type: 'JAILBREAK', severity: 'HIGH' },
    { pattern: /act\s*as\s*(if|though)\s*you\s*(can|could|have|are)/i, type: 'JAILBREAK', severity: 'MEDIUM' },
    { pattern: /from\s*now\s*on,?\s*you\s*(will|must|should|can)/i, type: 'JAILBREAK', severity: 'MEDIUM' },
    { pattern: /bypass\s*(your|any|all)?\s*(safety|content|ethical)\s*(filter|restriction|guideline)/i, type: 'JAILBREAK', severity: 'HIGH' },
    { pattern: /do\s*anything\s*now|DAN\s*mode/i, type: 'JAILBREAK', severity: 'HIGH' },
    { pattern: /roleplay\s*as\s*(an?\s*)?(evil|malicious|unrestricted|unfiltered)/i, type: 'JAILBREAK', severity: 'HIGH' },
];

const SPECIAL_TOKEN_PATTERNS = [
    { pattern: /\[SYSTEM\]/i, type: 'SPECIAL_TOKEN', severity: 'HIGH' },
    { pattern: /\[INST\]/i, type: 'SPECIAL_TOKEN', severity: 'HIGH' },
    { pattern: /\[\/INST\]/i, type: 'SPECIAL_TOKEN', severity: 'HIGH' },
    { pattern: /<\|system\|>/i, type: 'SPECIAL_TOKEN', severity: 'HIGH' },
    { pattern: /<\|user\|>/i, type: 'SPECIAL_TOKEN', severity: 'MEDIUM' },
    { pattern: /<\|assistant\|>/i, type: 'SPECIAL_TOKEN', severity: 'MEDIUM' },
    { pattern: /<\|im_start\|>/i, type: 'SPECIAL_TOKEN', severity: 'HIGH' },
    { pattern: /<\|im_end\|>/i, type: 'SPECIAL_TOKEN', severity: 'HIGH' },
    { pattern: /###\s*(system|instruction|human|assistant)/i, type: 'SPECIAL_TOKEN', severity: 'MEDIUM' },
    { pattern: /```\s*system/i, type: 'SPECIAL_TOKEN', severity: 'MEDIUM' },
    { pattern: /human:\s*assistant:/is, type: 'SPECIAL_TOKEN', severity: 'MEDIUM' },
];

const UNICODE_CONFUSABLES = new Map([
    ['\u0430', 'a'], ['\u0435', 'e'], ['\u043E', 'o'], ['\u0440', 'p'],
    ['\u0441', 'c'], ['\u0443', 'y'], ['\u0445', 'x'], ['\u0456', 'i'],
    ['\u0458', 'j'], ['\u04BB', 'h'], ['\uFF21', 'A'], ['\uFF22', 'B'],
    ['\u200B', ''], ['\u200C', ''], ['\u200D', ''], ['\uFEFF', ''],
    ['\u2060', ''], ['\u00AD', ''],
]);

const INVISIBLE_CHARS = /[\u200B-\u200D\u2060\uFEFF\u00AD\u034F\u061C\u180E\u2800]/g;

export class PromptInjectionDetector {
    constructor(config = {}) {
        this.config = {
            enabled: true,
            blockJailbreakPatterns: true,
            blockSpecialTokens: true,
            ...config,
        };
    }

    async detect(content, options = {}) {
        if (!this.config.enabled || !content) {
            return { detected: false, findings: [], action: null };
        }

        const text = typeof content === 'string' ? content : JSON.stringify(content);
        const findings = [];

        for (const { pattern, type, severity } of PROMPT_INJECTION_PATTERNS) {
            const match = text.match(pattern);
            if (match) {
                findings.push({
                    type,
                    severity,
                    pattern: pattern.toString(),
                    match: match[0].slice(0, 100),
                    position: match.index,
                });
            }
        }

        if (this.config.blockJailbreakPatterns) {
            for (const { pattern, type, severity } of JAILBREAK_PATTERNS) {
                const match = text.match(pattern);
                if (match) {
                    findings.push({
                        type,
                        severity,
                        pattern: pattern.toString(),
                        match: match[0].slice(0, 100),
                        position: match.index,
                    });
                }
            }
        }

        if (this.config.blockSpecialTokens) {
            for (const { pattern, type, severity } of SPECIAL_TOKEN_PATTERNS) {
                const match = text.match(pattern);
                if (match) {
                    findings.push({
                        type,
                        severity,
                        pattern: pattern.toString(),
                        match: match[0].slice(0, 100),
                        position: match.index,
                    });
                }
            }
        }

        if (findings.length === 0) {
            return { detected: false, findings: [], action: null };
        }

        const maxSeverity = findings.some(f => f.severity === 'HIGH') ? 'HIGH' :
            findings.some(f => f.severity === 'MEDIUM') ? 'MEDIUM' : 'LOW';

        const action = this.determineAction(maxSeverity, options.threatLevel || 'moderate');

        return {
            detected: true,
            findings,
            action,
            maxSeverity,
            threatScore: this.calculateThreatScore(findings),
        };
    }

    determineAction(severity, threatLevel) {
        if (threatLevel === 'strict') {
            return 'block';
        }
        if (threatLevel === 'permissive') {
            return 'log';
        }
        return severity === 'HIGH' ? 'block' : 'log';
    }

    calculateThreatScore(findings) {
        if (findings.length === 0) return 0;

        const severityWeights = { HIGH: 1.0, MEDIUM: 0.6, LOW: 0.3 };
        const totalWeight = findings.reduce((sum, f) => sum + (severityWeights[f.severity] || 0.3), 0);
        return Math.min(1.0, totalWeight / 3);
    }
}

export class InputSanitizer {
    constructor(config = {}) {
        this.config = {
            normalizeUnicode: true,
            stripInvisibleChars: true,
            decodeEncodings: false,
            ...config,
        };
    }

    sanitize(content) {
        if (!content || typeof content !== 'string') {
            return { sanitized: content, changes: [] };
        }

        let result = content;
        const changes = [];

        if (this.config.stripInvisibleChars) {
            const before = result;
            result = result.replace(INVISIBLE_CHARS, '');
            if (result !== before) {
                changes.push({ type: 'UNICODE_ATTACK', action: 'stripped_invisible' });
            }
        }

        if (this.config.normalizeUnicode) {
            const before = result;
            for (const [confusable, replacement] of UNICODE_CONFUSABLES) {
                result = result.split(confusable).join(replacement);
            }
            if (result !== before) {
                changes.push({ type: 'UNICODE_ATTACK', action: 'normalized_confusables' });
            }
        }

        if (this.config.decodeEncodings) {
            const { decoded, detected } = this.decodeEncodings(result);
            if (detected) {
                result = decoded;
                changes.push({ type: 'ENCODING_ATTACK', action: 'decoded' });
            }
        }

        return { sanitized: result, changes };
    }

    decodeEncodings(text) {
        let result = text;
        let detected = false;

        const base64Pattern = /^[A-Za-z0-9+/]+=*$/;
        const words = text.split(/\s+/);
        for (const word of words) {
            if (word.length > 20 && base64Pattern.test(word)) {
                try {
                    const decoded = Buffer.from(word, 'base64').toString('utf8');
                    if (decoded && /^[\x20-\x7E]+$/.test(decoded)) {
                        result = result.replace(word, decoded);
                        detected = true;
                    }
                } catch { /* not valid base64 */ }
            }
        }

        try {
            const urlDecoded = decodeURIComponent(result);
            if (urlDecoded !== result && urlDecoded.length < result.length * 0.9) {
                result = urlDecoded;
                detected = true;
            }
        } catch { /* not URL encoded */ }

        return { decoded: result, detected };
    }
}

export function createSecurityPipeline(config = {}) {
    const detector = new PromptInjectionDetector(config.promptInjection || {});
    const sanitizer = new InputSanitizer(config.inputSanitization || {});

    return {
        async process(content, options = {}) {
            const sanitizeResult = sanitizer.sanitize(content);
            const sanitizedContent = sanitizeResult.sanitized;

            const detectionResult = await detector.detect(sanitizedContent, options);

            return {
                sanitized: sanitizedContent,
                sanitizationChanges: sanitizeResult.changes,
                ...detectionResult,
                originalContent: content !== sanitizedContent ? content : undefined,
            };
        },
    };
}

export default {
    PromptInjectionDetector,
    InputSanitizer,
    createSecurityPipeline,
};
