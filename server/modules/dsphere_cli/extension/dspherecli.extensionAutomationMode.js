/**
 * Resolve planner automation mode for extension bridge.web_task.
 * Explicit taskPayload.automationMode wins; "auto" uses goal + modelDomExtraction + domDatasetReady heuristics.
 */

const FIXED_MODES = new Set(['navigation', 'form_fill', 'general_ui', 'dom_ready_extraction']);

/**
 * @param {{ goal?: string, automationMode?: string, plannerAutomationMode?: string, modelDomExtraction?: boolean, domDatasetReady?: unknown }} payload
 * @returns {'navigation'|'form_fill'|'general_ui'|'dom_ready_extraction'}
 */
export const resolveExtensionAutomationMode = (payload = {}) => {
    const raw = String(
        payload.automationMode || payload.plannerAutomationMode || 'auto'
    ).trim().toLowerCase();
    if (FIXED_MODES.has(raw)) return raw;

    const goal = String(payload.goal || '').trim();
    const modelDom = Boolean(payload.modelDomExtraction);
    const domReady = payload.domDatasetReady === true
        || String(payload.domDatasetReady || '').trim().toLowerCase() === 'true';

    if (modelDom && domReady) return 'dom_ready_extraction';
    if (
        /\b(navigate|open\s+tab|go\s+to|visit|goto\b)/i.test(goal)
        || /^https?:\/\//i.test(goal)
    ) {
        return 'navigation';
    }
    if (/\b(fill|submit|form|login|sign\s*in|password|enter\s+text)\b/i.test(goal)) {
        return 'form_fill';
    }
    return 'general_ui';
};
