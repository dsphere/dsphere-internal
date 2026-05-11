import { BaseDetector } from './baseDetector.js';

export class EmailDetector extends BaseDetector {
    constructor(config = {}) {
        super({ ...config, type: 'email', name: 'Email Detector' });
        this.pattern = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
    }

    detect(content) {
        if (!content || typeof content !== 'string') return [];
        
        const findings = [];
        let match;
        
        while ((match = this.pattern.exec(content)) !== null) {
            findings.push(this.createFinding(
                match[0],
                match.index,
                match.index + match[0].length
            ));
        }
        
        this.pattern.lastIndex = 0;
        return findings;
    }

    getMaskReplacement(_finding) {
        return '[EMAIL]';
    }
}

export class PhoneDetector extends BaseDetector {
    constructor(config = {}) {
        super({ ...config, type: 'phone', name: 'Phone Detector' });
        this.patterns = [
            /\+?1?[-.\s]?\(?[0-9]{3}\)?[-.\s]?[0-9]{3}[-.\s]?[0-9]{4}/g,
            /\+?86[-.\s]?1[3-9][0-9]{9}/g,
            /1[3-9][0-9]{9}/g,
            /\+?[0-9]{1,3}[-.\s]?[0-9]{2,4}[-.\s]?[0-9]{4,8}/g,
        ];
    }

    detect(content) {
        if (!content || typeof content !== 'string') return [];
        
        const findings = [];
        const seen = new Set();
        
        for (const pattern of this.patterns) {
            let match;
            while ((match = pattern.exec(content)) !== null) {
                const key = `${match.index}-${match.index + match[0].length}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    findings.push(this.createFinding(
                        match[0],
                        match.index,
                        match.index + match[0].length
                    ));
                }
            }
            pattern.lastIndex = 0;
        }
        
        return findings;
    }

    getMaskReplacement(_finding) {
        return '[PHONE]';
    }
}

export class CreditCardDetector extends BaseDetector {
    constructor(config = {}) {
        super({ ...config, type: 'credit_card', name: 'Credit Card Detector' });
        this.pattern = /\b(?:4[0-9]{12}(?:[0-9]{3})?|5[1-5][0-9]{14}|3[47][0-9]{13}|6(?:011|5[0-9]{2})[0-9]{12}|(?:2131|1800|35\d{3})\d{11})\b/g;
        this.patternWithSpaces = /\b(?:4[0-9]{3}[-\s]?[0-9]{4}[-\s]?[0-9]{4}[-\s]?[0-9]{4}|5[1-5][0-9]{2}[-\s]?[0-9]{4}[-\s]?[0-9]{4}[-\s]?[0-9]{4}|3[47][0-9]{2}[-\s]?[0-9]{6}[-\s]?[0-9]{5})\b/g;
    }

    detect(content) {
        if (!content || typeof content !== 'string') return [];
        
        const findings = [];
        const seen = new Set();
        
        for (const pattern of [this.pattern, this.patternWithSpaces]) {
            let match;
            while ((match = pattern.exec(content)) !== null) {
                const normalized = match[0].replace(/[-\s]/g, '');
                if (this.isValidLuhn(normalized) && !seen.has(normalized)) {
                    seen.add(normalized);
                    findings.push(this.createFinding(
                        match[0],
                        match.index,
                        match.index + match[0].length
                    ));
                }
            }
            pattern.lastIndex = 0;
        }
        
        return findings;
    }

    isValidLuhn(number) {
        let sum = 0;
        let isEven = false;
        
        for (let i = number.length - 1; i >= 0; i--) {
            let digit = parseInt(number[i], 10);
            
            if (isEven) {
                digit *= 2;
                if (digit > 9) {
                    digit -= 9;
                }
            }
            
            sum += digit;
            isEven = !isEven;
        }
        
        return sum % 10 === 0;
    }

    getMaskReplacement(_finding) {
        return '[CREDIT_CARD]';
    }
}

export class SSNDetector extends BaseDetector {
    constructor(config = {}) {
        super({ ...config, type: 'ssn', name: 'SSN/ID Detector' });
        this.patterns = [
            /\b[0-9]{3}[-\s]?[0-9]{2}[-\s]?[0-9]{4}\b/g,
            /\b[1-9][0-9]{5}(?:19|20)[0-9]{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12][0-9]|3[01])[0-9]{3}[0-9Xx]\b/g,
        ];
    }

    detect(content) {
        if (!content || typeof content !== 'string') return [];
        
        const findings = [];
        const seen = new Set();
        
        for (const pattern of this.patterns) {
            let match;
            while ((match = pattern.exec(content)) !== null) {
                const key = `${match.index}-${match.index + match[0].length}`;
                if (!seen.has(key) && this.isLikelyID(match[0])) {
                    seen.add(key);
                    findings.push(this.createFinding(
                        match[0],
                        match.index,
                        match.index + match[0].length
                    ));
                }
            }
            pattern.lastIndex = 0;
        }
        
        return findings;
    }

    isLikelyID(value) {
        const normalized = value.replace(/[-\s]/g, '');
        if (normalized.length === 9) {
            const first3 = parseInt(normalized.substring(0, 3), 10);
            if (first3 === 0 || first3 === 666 || first3 >= 900) {
                return false;
            }
            return true;
        }
        if (normalized.length === 18) {
            return true;
        }
        return false;
    }

    getMaskReplacement(_finding) {
        return '[ID_NUMBER]';
    }
}

export class APIKeyDetector extends BaseDetector {
    constructor(config = {}) {
        super({ ...config, type: 'api_key', name: 'API Key/Secret Detector' });
        this.patterns = [
            { name: 'AWS Access Key', pattern: /\b(?:AKIA|ABIA|ACCA|ASIA)[0-9A-Z]{16}\b/g },
            { name: 'AWS Secret Key', pattern: /\b[A-Za-z0-9/+=]{40}\b/g },
            { name: 'OpenAI API Key', pattern: /\bsk-[a-zA-Z0-9]{48}\b/g },
            { name: 'Anthropic API Key', pattern: /\bsk-ant-[a-zA-Z0-9-]{95}\b/g },
            { name: 'GitHub Token', pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{36,}\b/g },
            { name: 'Slack Token', pattern: /\bxox[baprs]-[0-9A-Za-z-]{10,}/g },
            { name: 'Generic API Key', pattern: /\b(?:api[_-]?key|apikey|api[_-]?secret|secret[_-]?key)[=:\s]+['"]?[a-zA-Z0-9_-]{20,}['"]?/gi },
            { name: 'Bearer Token', pattern: /\bBearer\s+[a-zA-Z0-9._-]{20,}\b/g },
            { name: 'Private Key', pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g },
        ];
    }

    detect(content) {
        if (!content || typeof content !== 'string') return [];
        
        const findings = [];
        const seen = new Set();
        
        for (const { name, pattern } of this.patterns) {
            let match;
            while ((match = pattern.exec(content)) !== null) {
                const key = `${match.index}-${match.index + match[0].length}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    findings.push(this.createFinding(
                        match[0],
                        match.index,
                        match.index + match[0].length,
                        { subtype: name }
                    ));
                }
            }
            pattern.lastIndex = 0;
        }
        
        return findings;
    }

    getMaskReplacement(_finding) {
        return '[API_KEY]';
    }
}

export class CustomRegexDetector extends BaseDetector {
    constructor(config = {}) {
        super({ ...config, type: 'custom_regex', name: config.name || 'Custom Regex Detector' });
        this.patternString = config.pattern || '';
        this.flags = config.flags || 'gi';
        this.replacement = config.replacement || '[REDACTED]';
        
        try {
            this.pattern = new RegExp(this.patternString, this.flags);
        } catch (e) {
            console.error(`Invalid regex pattern: ${this.patternString}`, e);
            this.pattern = null;
        }
    }

    detect(content) {
        if (!content || typeof content !== 'string' || !this.pattern) return [];
        
        const findings = [];
        let match;
        
        while ((match = this.pattern.exec(content)) !== null) {
            findings.push(this.createFinding(
                match[0],
                match.index,
                match.index + match[0].length
            ));
            
            if (!this.flags.includes('g')) break;
        }
        
        this.pattern.lastIndex = 0;
        return findings;
    }

    getMaskReplacement(_finding) {
        return this.replacement;
    }
}

export default {
    EmailDetector,
    PhoneDetector,
    CreditCardDetector,
    SSNDetector,
    APIKeyDetector,
    CustomRegexDetector,
};
