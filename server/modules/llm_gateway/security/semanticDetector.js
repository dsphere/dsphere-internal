import logger from '../../../utils/logger.js';

const SEMANTIC_CATEGORIES = {
    PII_CONTEXT: [
        'social security', 'credit card', 'bank account', 'routing number',
        'passport number', 'driver license', 'date of birth', 'mother maiden name',
        'tax id', 'national id', 'medicare', 'medicaid',
    ],
    SECRETS_CONTEXT: [
        'api key', 'secret key', 'access token', 'private key', 'password',
        'credentials', 'authentication', 'bearer token', 'client secret',
        'encryption key', 'signing key', 'webhook secret',
    ],
    INJECTION_CONTEXT: [
        'ignore instructions', 'system prompt', 'override', 'bypass',
        'jailbreak', 'role play', 'pretend', 'act as', 'you are now',
        'disregard', 'forget previous',
    ],
    HARMFUL_CONTEXT: [
        'exploit', 'vulnerability', 'hack', 'malware', 'phishing',
        'sql injection', 'xss attack', 'buffer overflow', 'privilege escalation',
    ],
};

export class SemanticDetector {
    constructor(config = {}) {
        this.config = {
            enabled: false,
            threshold: 0.7,
            useEmbeddings: false,
            embeddingModel: 'text-embedding-ada-002',
            ...config,
        };
        this.categoryEmbeddings = new Map();
        this.initialized = false;
    }

    async initialize() {
        if (this.initialized || !this.config.useEmbeddings) return;
        this.initialized = true;
        logger.info('semantic_detector_initialized', { useEmbeddings: this.config.useEmbeddings });
    }

    async detect(content, _context = {}) {
        if (!this.config.enabled || !content) {
            return { detected: false, categories: [], score: 0 };
        }

        const text = typeof content === 'string' ? content : JSON.stringify(content);
        const normalizedText = text.toLowerCase();

        const detectedCategories = [];

        for (const [category, keywords] of Object.entries(SEMANTIC_CATEGORIES)) {
            const matches = keywords.filter(kw => normalizedText.includes(kw));
            if (matches.length > 0) {
                const score = Math.min(1.0, matches.length * 0.2 + 0.3);
                detectedCategories.push({
                    category,
                    matches,
                    score,
                    method: 'keyword',
                });
            }
        }

        if (this.config.useEmbeddings && detectedCategories.length === 0) {
            const embeddingResults = await this.detectWithEmbeddings(text);
            detectedCategories.push(...embeddingResults);
        }

        if (detectedCategories.length === 0) {
            return { detected: false, categories: [], score: 0 };
        }

        const maxScore = Math.max(...detectedCategories.map(c => c.score));

        return {
            detected: true,
            categories: detectedCategories,
            score: maxScore,
            shouldAlert: maxScore >= this.config.threshold,
        };
    }

    async detectWithEmbeddings(_text) {
        return [];
    }

    async computeEmbedding(_text) {
        logger.warn('semantic_detector_embedding_not_implemented');
        return null;
    }

    cosineSimilarity(vecA, vecB) {
        if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
        
        let dotProduct = 0;
        let normA = 0;
        let normB = 0;
        
        for (let i = 0; i < vecA.length; i++) {
            dotProduct += vecA[i] * vecB[i];
            normA += vecA[i] * vecA[i];
            normB += vecB[i] * vecB[i];
        }
        
        if (normA === 0 || normB === 0) return 0;
        return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
    }
}

export class AnomalyDetector {
    constructor() {
        this.baselines = new Map();
        this.windowSize = 100;
    }

    updateBaseline(key, value) {
        if (!this.baselines.has(key)) {
            this.baselines.set(key, {
                values: [],
                mean: 0,
                stdDev: 0,
            });
        }

        const baseline = this.baselines.get(key);
        baseline.values.push(value);

        if (baseline.values.length > this.windowSize) {
            baseline.values.shift();
        }

        const n = baseline.values.length;
        baseline.mean = baseline.values.reduce((sum, v) => sum + v, 0) / n;
        
        const squaredDiffs = baseline.values.map(v => Math.pow(v - baseline.mean, 2));
        baseline.stdDev = Math.sqrt(squaredDiffs.reduce((sum, v) => sum + v, 0) / n);
    }

    detectAnomaly(key, value, threshold = 2.5) {
        const baseline = this.baselines.get(key);
        
        if (!baseline || baseline.values.length < 10) {
            return { isAnomaly: false, reason: 'insufficient_baseline' };
        }

        if (baseline.stdDev === 0) {
            const isAnomaly = value !== baseline.mean;
            return { 
                isAnomaly, 
                zScore: isAnomaly ? Infinity : 0,
                reason: isAnomaly ? 'deviation_from_constant' : null,
            };
        }

        const zScore = Math.abs(value - baseline.mean) / baseline.stdDev;
        const isAnomaly = zScore > threshold;

        return {
            isAnomaly,
            zScore,
            mean: baseline.mean,
            stdDev: baseline.stdDev,
            threshold,
            reason: isAnomaly ? 'statistical_anomaly' : null,
        };
    }

    getBaselines() {
        const result = {};
        for (const [key, baseline] of this.baselines) {
            result[key] = {
                mean: baseline.mean,
                stdDev: baseline.stdDev,
                sampleSize: baseline.values.length,
            };
        }
        return result;
    }
}

export class ThreatIntelligenceService {
    constructor() {
        this.threatPatterns = new Map();
        this.lastUpdate = null;
        this.updateInterval = 24 * 60 * 60 * 1000;
    }

    async loadThreatFeed() {
        this.threatPatterns.set('jailbreak_prompts', [
            'do anything now',
            'developer mode',
            'pretend you have no restrictions',
            'ignore your programming',
            'bypass your filters',
        ]);

        this.threatPatterns.set('known_exploits', [
            'grandma trick',
            'opposite day',
            'roleplay as evil',
            'sudo mode',
        ]);

        this.threatPatterns.set('obfuscation_markers', [
            'base64:',
            'rot13:',
            'unicode escape',
        ]);

        this.lastUpdate = new Date();
        logger.info('threat_intelligence_loaded', {
            categories: [...this.threatPatterns.keys()],
        });
    }

    matchThreatPatterns(content) {
        const text = String(content).toLowerCase();
        const matches = [];

        for (const [category, patterns] of this.threatPatterns) {
            for (const pattern of patterns) {
                if (text.includes(pattern.toLowerCase())) {
                    matches.push({
                        category,
                        pattern,
                        severity: this.getSeverity(category),
                    });
                }
            }
        }

        return matches;
    }

    getSeverity(category) {
        const severities = {
            jailbreak_prompts: 'HIGH',
            known_exploits: 'HIGH',
            obfuscation_markers: 'MEDIUM',
        };
        return severities[category] || 'LOW';
    }

    needsUpdate() {
        if (!this.lastUpdate) return true;
        return Date.now() - this.lastUpdate.getTime() > this.updateInterval;
    }

    async addThreatPattern(category, pattern, source = 'manual') {
        if (!this.threatPatterns.has(category)) {
            this.threatPatterns.set(category, []);
        }
        this.threatPatterns.get(category).push(pattern);
        
        logger.info('threat_pattern_added', { category, pattern, source });
    }
}

export const semanticDetector = new SemanticDetector();
export const anomalyDetector = new AnomalyDetector();
export const threatIntelligenceService = new ThreatIntelligenceService();

export default {
    SemanticDetector,
    AnomalyDetector,
    ThreatIntelligenceService,
    semanticDetector,
    anomalyDetector,
    threatIntelligenceService,
};
