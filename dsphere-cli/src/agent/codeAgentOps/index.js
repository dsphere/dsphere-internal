import { cursorCodeAgentOps } from './cursorCodeAgentOps.js';
import { qoderCodeAgentOps } from './qoderCodeAgentOps.js';
import { claudeCodeAgentOps } from './claudeCodeAgentOps.js';
import { traeCodeAgentOps } from './traeCodeAgentOps.js';
import { antigravityCodeAgentOps } from './antigravityCodeAgentOps.js';

const normalize = (value) => String(value || '').trim().toLowerCase();

const OPS_BY_TYPE = {
    cursor: cursorCodeAgentOps,
    qoder: qoderCodeAgentOps,
    claude_code: claudeCodeAgentOps,
    trae: traeCodeAgentOps,
    antigravity: antigravityCodeAgentOps
};

export const SUPPORTED_CODE_AGENT_TYPES = Object.freeze(Object.keys(OPS_BY_TYPE));

// Subset of agents the orchestrator V1 runtime can actually drive end-to-end
// with a canonical message stream. Non-listed agents stay usable for the
// legacy runPrint-based callers (codePlannerRelay, codingAgentCommand).
export const ORCHESTRATOR_SUPPORTED_TYPES = Object.freeze(['claude_code', 'cursor']);

export const resolveCodeAgentOpsByType = (agentType) => {
    const key = normalize(agentType);
    if (!key) return null;
    return OPS_BY_TYPE[key] || null;
};

export const resolveCodeAgentOpsFromPlannerResult = (plannerResult = {}) => {
    const rawType = plannerResult?.codeAgent?.agentType;
    const ops = resolveCodeAgentOpsByType(rawType);
    return {
        agentType: normalize(rawType),
        ops
    };
};
