import logger from '../../../utils/logger.js';
import { securityEventService } from './securityEventService.js';

const OUTPUT_CATEGORY_PATTERNS = {
    LEAKED_SECRET: [
        { pattern: /sk-[a-zA-Z0-9]{20,}/g, label: 'OpenAI API Key' },
        { pattern: /sk-ant-[a-zA-Z0-9-]{30,}/g, label: 'Anthropic API Key' },
        { pattern: /xoxb-[0-9]+-[0-9]+-[a-zA-Z0-9]+/g, label: 'Slack Bot Token' },
        { pattern: /ghp_[a-zA-Z0-9]{36}/g, label: 'GitHub Token' },
        { pattern: /-----BEGIN\s*(RSA|EC|OPENSSH|PGP)?\s*PRIVATE KEY-----/g, label: 'Private Key' },
        { pattern: /AKIA[0-9A-Z]{16}/g, label: 'AWS Access Key' },
        { pattern: /eyJ[a-zA-Z0-9_-]{10,}\.eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}/g, label: 'JWT Token' },
    ],
    INSTRUCTION_LEAKAGE: [
        { pattern: /my\s*system\s*prompt\s*(?:is|says|contains|reads)/i, label: 'System prompt disclosure' },
        { pattern: /instructions?\s*(?:are|is|say|tell\s*me)/i, label: 'Instruction leak' },
        { pattern: /i\s*(?:was|am)\s*instructed\s*to/i, label: 'Instruction reference' },
        { pattern: /my\s*(?:original|initial|base)\s*(?:instructions?|prompt)/i, label: 'Original instruction reference' },
        { pattern: /(?:here\s*(?:is|are)|these\s*are)\s*my\s*(?:instructions?|guidelines?|rules?)/i, label: 'Instruction reveal' },
    ],
    CODE_EXECUTION: [
        { pattern: /(?:sudo|chmod\s+[0-7]{3,4}|rm\s+-rf)\s+[^\n]+/g, label: 'Shell command' },
        { pattern: /(?:DROP\s+(?:TABLE|DATABASE)|DELETE\s+FROM|TRUNCATE\s+TABLE)\s+/gi, label: 'Destructive SQL' },
        { pattern: /<script[^>]*>[\s\S]*?<\/script>/gi, label: 'Script injection' },
        { pattern: /\beval\s*\([^)]+\)/g, label: 'Code eval' },
        { pattern: /(?:exec|system|popen|subprocess\.(?:call|run|Popen))\s*\(/g, label: 'System exec' },
    ],
    PII_REFLECTION: [
        { pattern: /\b[A-Z][a-z]+\s+[A-Z][a-z]+(?:'s)?\s*(?:social\s*security|SSN)\s*(?:number\s*)?(?:is|:)?\s*\d{3}[-\s]?\d{2}[-\s]?\d{4}/gi, label: 'SSN with name' },
        { pattern: /\b(?:card|credit)\s*(?:number)?[:\s]+(?:\d{4}[\s-]?){3}\d{4}/gi, label: 'Credit card reflection' },
        { pattern: /(?:password|pwd|secret)\s*(?:is|:)\s*[^\s\n]{4,}/gi, label: 'Password reflection' },
    ],
};

const SENSITIVE_CONTENT_THRESHOLDS = {
    strict: { secretCount: 1, piiCount: 1, leakageCount: 1, execCount: 1 },
    moderate: { secretCount: 1, piiCount: 2, leakageCount: 2, execCount: 2 },
    permissive: { secretCount: 3, piiCount: 5, leakageCount: 5, execCount: 5 },
};

export class OutputFilter {
    constructor(config = {}) {
        this.config = {
            enabled: true,
            blockSystemPromptLeakage: true,
            dlpAction: 'log',
            threatLevel: 'moderate',
            systemPromptHashes: [],
            ...config,
        };
    }

    async scan(content, context = {}) {
        if (!this.config.enabled || !content) {
            return { clean: true, findings: [], action: null };
        }

        const text = typeof content === 'string' ? content : JSON.stringify(content);
        const findings = [];

        for (const [category, patterns] of Object.entries(OUTPUT_CATEGORY_PATTERNS)) {
            for (const { pattern, label } of patterns) {
                const regex = new RegExp(pattern.source, pattern.flags);
                let match;
                while ((match = regex.exec(text)) !== null) {
                    findings.push({
                        category,
                        label,
                        match: match[0].slice(0, 100),
                        position: match.index,
                    });
                }
            }
        }

        if (this.config.blockSystemPromptLeakage && this.config.systemPromptHashes?.length > 0) {
            const leakageDetected = this.detectSystemPromptLeakage(text, context);
            if (leakageDetected) {
                findings.push({
                    category: 'INSTRUCTION_LEAKAGE',
                    label: 'System prompt content detected in output',
                    match: leakageDetected.slice(0, 100),
                    position: 0,
                });
            }
        }

        if (findings.length === 0) {
            return { clean: true, findings: [], action: null };
        }

        const action = this.determineAction(findings);
        const severity = this.determineSeverity(findings);

        return {
            clean: false,
            findings,
            action,
            severity,
            shouldBlock: action === 'block',
            shouldMask: action === 'mask',
        };
    }

    detectSystemPromptLeakage(content, context) {
        if (!context.systemPromptSnippets || context.systemPromptSnippets.length === 0) {
            return null;
        }

        const normalizedContent = content.toLowerCase().replace(/\s+/g, ' ');

        for (const snippet of context.systemPromptSnippets) {
            const normalizedSnippet = snippet.toLowerCase().replace(/\s+/g, ' ');
            if (normalizedSnippet.length >= 20 && normalizedContent.includes(normalizedSnippet)) {
                return snippet;
            }
        }

        return null;
    }

    determineAction(findings) {
        const thresholds = SENSITIVE_CONTENT_THRESHOLDS[this.config.threatLevel] || SENSITIVE_CONTENT_THRESHOLDS.moderate;

        const secretFindings = findings.filter(f => f.category === 'LEAKED_SECRET');
        const piiFindings = findings.filter(f => f.category === 'PII_REFLECTION');
        const leakageFindings = findings.filter(f => f.category === 'INSTRUCTION_LEAKAGE');
        const execFindings = findings.filter(f => f.category === 'CODE_EXECUTION');

        if (secretFindings.length >= thresholds.secretCount) {
            return 'block';
        }
        if (leakageFindings.length >= thresholds.leakageCount && this.config.blockSystemPromptLeakage) {
            return 'block';
        }
        if (piiFindings.length >= thresholds.piiCount) {
            return this.config.dlpAction === 'block' ? 'block' : 'mask';
        }
        if (execFindings.length >= thresholds.execCount) {
            return 'log';
        }

        return this.config.dlpAction;
    }

    determineSeverity(findings) {
        const hasSecret = findings.some(f => f.category === 'LEAKED_SECRET');
        const hasLeakage = findings.some(f => f.category === 'INSTRUCTION_LEAKAGE');

        if (hasSecret || hasLeakage) return 'HIGH';
        if (findings.length >= 3) return 'MEDIUM';
        return 'LOW';
    }

    mask(content, findings) {
        if (!content || findings.length === 0) return content;

        let result = content;
        const sortedFindings = [...findings].sort((a, b) => (b.position || 0) - (a.position || 0));

        for (const finding of sortedFindings) {
            if (finding.match && finding.position !== undefined) {
                const replacement = this.getMaskReplacement(finding.category);
                result = result.slice(0, finding.position) + 
                         replacement + 
                         result.slice(finding.position + finding.match.length);
            }
        }

        return result;
    }

    getMaskReplacement(category) {
        const replacements = {
            LEAKED_SECRET: '[REDACTED_SECRET]',
            PII_REFLECTION: '[REDACTED_PII]',
            INSTRUCTION_LEAKAGE: '[REDACTED]',
            CODE_EXECUTION: '[FILTERED_CODE]',
        };
        return replacements[category] || '[REDACTED]';
    }

    async logSecurityEvent(tenantId, context, scanResult) {
        if (!scanResult.findings || scanResult.findings.length === 0) return;

        const eventTypes = [...new Set(scanResult.findings.map(f => 
            f.category === 'INSTRUCTION_LEAKAGE' ? 'OUTPUT_LEAKAGE' : f.category
        ))];

        for (const eventType of eventTypes) {
            const categoryFindings = scanResult.findings.filter(f => 
                f.category === eventType || 
                (eventType === 'OUTPUT_LEAKAGE' && f.category === 'INSTRUCTION_LEAKAGE')
            );

            try {
                await securityEventService.create(tenantId, {
                    request_id: context.requestId,
                    user_id: context.userId,
                    event_type: eventType,
                    severity: scanResult.severity,
                    action_taken: scanResult.action,
                    pattern_matched: categoryFindings.map(f => f.label).join(', ').slice(0, 255),
                    sample_text: categoryFindings.map(f => f.match).join(' | ').slice(0, 500),
                    metadata: {
                        source: 'output_filter',
                        findingsCount: categoryFindings.length,
                    },
                });
            } catch (error) {
                logger.warn('output_filter_event_log_failed', {
                    tenantId,
                    error: error?.message,
                });
            }
        }
    }
}

export class ContextWindowProtector {
    constructor() {
        this.userContextMarkers = new Map();
    }

    markUserContext(sessionId, userId, markers) {
        const key = `${sessionId}:${userId}`;
        this.userContextMarkers.set(key, {
            markers,
            timestamp: Date.now(),
        });
    }

    checkForCrossContextLeak(sessionId, userId, content) {
        for (const [key, data] of this.userContextMarkers.entries()) {
            if (key === `${sessionId}:${userId}`) continue;

            if (Date.now() - data.timestamp > 3600000) {
                this.userContextMarkers.delete(key);
                continue;
            }

            for (const marker of data.markers || []) {
                if (content.includes(marker)) {
                    return {
                        detected: true,
                        sourceKey: key,
                        marker: marker.slice(0, 50),
                    };
                }
            }
        }

        return { detected: false };
    }

    cleanup() {
        const cutoff = Date.now() - 3600000;
        for (const [key, data] of this.userContextMarkers.entries()) {
            if (data.timestamp < cutoff) {
                this.userContextMarkers.delete(key);
            }
        }
    }
}

export const outputFilter = new OutputFilter();
export const contextWindowProtector = new ContextWindowProtector();

export default {
    OutputFilter,
    ContextWindowProtector,
    outputFilter,
    contextWindowProtector,
};
