export class BaseDetector {
    constructor(config = {}) {
        this.type = config.type || 'base';
        this.name = config.name || 'Base Detector';
        this.action = config.action || 'log';
        this.enabled = config.enabled !== false;
        this.policyId = config.policyId || null;
    }

    detect(_content) {
        throw new Error('detect() must be implemented by subclass');
    }

    mask(content, findings) {
        let masked = content;
        
        const sortedFindings = [...findings].sort((a, b) => b.start - a.start);
        
        for (const finding of sortedFindings) {
            const replacement = this.getMaskReplacement(finding);
            masked = masked.substring(0, finding.start) + replacement + masked.substring(finding.end);
        }
        
        return masked;
    }

    getMaskReplacement(_finding) {
        return `[${this.type.toUpperCase()}]`;
    }

    createFinding(match, start, end, extra = {}) {
        return {
            type: this.type,
            detector: this.name,
            match,
            start,
            end,
            action: this.action,
            policyId: this.policyId,
            ...extra,
        };
    }
}

export default BaseDetector;
