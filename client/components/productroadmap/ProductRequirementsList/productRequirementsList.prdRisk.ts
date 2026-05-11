import type { ParsedRiskReport } from './productRequirementsList.types';

export function parseRiskReport(text?: string): ParsedRiskReport | null {
    if (!text || !text.trim()) return null;
    const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
    let section: 'none' | 'topRisks' | 'mitigations' | 'compliance' = 'none';
    const parsed: ParsedRiskReport = {
        topRisks: [],
        mitigations: [],
        compliance: [],
        rawBody: text
    };

    for (const line of lines) {
        if (line.startsWith('模型:')) {
            parsed.model = line.replace(/^模型:\s*/, '');
            section = 'none';
            continue;
        }
        if (line.startsWith('提示词版本:')) {
            parsed.promptVersion = line.replace(/^提示词版本:\s*/, '');
            section = 'none';
            continue;
        }
        if (line.startsWith('置信度:')) {
            const raw = line.replace(/^置信度:\s*/, '').trim();
            const parsedValue = Number.parseInt(raw, 10);
            parsed.confidence = Number.isNaN(parsedValue) ? undefined : parsedValue;
            section = 'none';
            continue;
        }
        if (line.startsWith('总体风险：')) {
            parsed.overallRisk = line.replace(/^总体风险：\s*/, '');
            section = 'none';
            continue;
        }
        if (line.startsWith('主要风险：')) {
            section = 'topRisks';
            continue;
        }
        if (line.startsWith('缓解计划：')) {
            section = 'mitigations';
            continue;
        }
        if (line.startsWith('合规与监管评估：')) {
            section = 'compliance';
            continue;
        }
        if (line.startsWith('决策建议：')) {
            parsed.decision = line.replace(/^决策建议：\s*/, '');
            section = 'none';
            continue;
        }

        const normalizedLine = line.replace(/^\d+\)\s*/, '').replace(/^-+\s*/, '').trim();
        if (!normalizedLine) continue;
        if (section === 'topRisks') parsed.topRisks.push(normalizedLine);
        if (section === 'mitigations') parsed.mitigations.push(normalizedLine);
        if (section === 'compliance') parsed.compliance.push(normalizedLine);
    }

    return parsed;
}
