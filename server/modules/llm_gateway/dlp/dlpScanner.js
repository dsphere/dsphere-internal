import {
    EmailDetector,
    PhoneDetector,
    CreditCardDetector,
    SSNDetector,
    APIKeyDetector,
    CustomRegexDetector,
} from './detectors.js';

export class DLPScanner {
    constructor(policies = []) {
        this.defaultAction = process.env.LLM_GATEWAY_DLP_ACTION || 'log';
        this.detectors = this.buildDetectors(policies);
    }

    buildDetectors(policies) {
        const detectors = [];

        if (policies.length === 0) {
            return detectors;
        }

        for (const policy of policies) {
            const config = typeof policy.config === 'string'
                ? JSON.parse(policy.config)
                : policy.config || {};

            const baseConfig = {
                action: config.action || this.defaultAction,
                policyId: policy.id,
                enabled: policy.enabled !== false,
            };

            switch (policy.type) {
                case 'email':
                case 'dlp_email':
                    detectors.push(new EmailDetector({ ...baseConfig, ...config }));
                    break;
                case 'phone':
                case 'dlp_phone':
                    detectors.push(new PhoneDetector({ ...baseConfig, ...config }));
                    break;
                case 'credit_card':
                case 'dlp_credit_card':
                    detectors.push(new CreditCardDetector({ ...baseConfig, ...config }));
                    break;
                case 'ssn':
                case 'dlp_ssn':
                    detectors.push(new SSNDetector({ ...baseConfig, ...config }));
                    break;
                case 'api_key':
                case 'dlp_api_key':
                    detectors.push(new APIKeyDetector({ ...baseConfig, ...config }));
                    break;
                case 'custom_regex':
                case 'dlp_custom_regex':
                    detectors.push(new CustomRegexDetector({ 
                        ...baseConfig, 
                        ...config,
                        name: policy.name,
                    }));
                    break;
            }
        }

        return detectors;
    }

    async scan(content, options = {}) {
        if (!content || typeof content !== 'string') {
            return {
                hasSensitiveData: false,
                findings: [],
                action: null,
                masked: null,
            };
        }

        const allFindings = [];
        let highestPriorityAction = null;
        const actionPriority = { block: 3, mask: 2, log: 1 };

        for (const detector of this.detectors) {
            if (!detector.enabled) continue;

            try {
                const findings = detector.detect(content);
                allFindings.push(...findings);

                for (const finding of findings) {
                    const findingAction = finding.action || detector.action;
                    if (!highestPriorityAction || 
                        actionPriority[findingAction] > actionPriority[highestPriorityAction]) {
                        highestPriorityAction = findingAction;
                    }
                }
            } catch (error) {
                console.error(`DLP detector ${detector.name} failed:`, error);
            }
        }

        const result = {
            hasSensitiveData: allFindings.length > 0,
            findings: allFindings,
            action: highestPriorityAction,
            findingsCount: allFindings.length,
        };

        if (result.hasSensitiveData && (highestPriorityAction === 'mask' || options.mask)) {
            result.masked = this.maskContent(content, allFindings);
        }

        return result;
    }

    async scanIncremental(content, context = {}) {
        return this.scan(content, { ...context, incremental: true });
    }

    async scanFinal(content, context = {}) {
        return this.scan(content, { ...context, final: true });
    }

    maskContent(content, findings) {
        if (!findings || findings.length === 0) return content;

        let masked = content;
        const sortedFindings = [...findings].sort((a, b) => b.start - a.start);

        for (const finding of sortedFindings) {
            const replacement = this.getMaskReplacement(finding);
            masked = masked.substring(0, finding.start) + replacement + masked.substring(finding.end);
        }

        return masked;
    }

    getMaskReplacement(finding) {
        const typeReplacements = {
            email: '[EMAIL]',
            phone: '[PHONE]',
            credit_card: '[CREDIT_CARD]',
            ssn: '[ID_NUMBER]',
            api_key: '[API_KEY]',
            custom_regex: '[REDACTED]',
        };

        return typeReplacements[finding.type] || '[REDACTED]';
    }

    summarizeFindings(findings) {
        const summary = {};
        
        for (const finding of findings) {
            const type = finding.type;
            if (!summary[type]) {
                summary[type] = {
                    count: 0,
                    action: finding.action,
                };
            }
            summary[type].count++;
        }

        return summary;
    }

    static createDefault() {
        return new DLPScanner([
            { type: 'email', config: { action: 'log' }, enabled: true },
            { type: 'phone', config: { action: 'log' }, enabled: true },
            { type: 'credit_card', config: { action: 'mask' }, enabled: true },
            { type: 'ssn', config: { action: 'mask' }, enabled: true },
            { type: 'api_key', config: { action: 'block' }, enabled: true },
        ]);
    }
}

export default DLPScanner;
