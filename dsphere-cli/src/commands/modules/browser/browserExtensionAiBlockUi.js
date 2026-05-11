import {
    c,
    S,
    BOLD,
    RESET,
    WHITE,
    GRAY,
    DIM,
    BR_CYAN,
    BR_GREEN,
    BR_BLUE,
    BR_YELLOW,
    BR_MAGENTA,
    BG_BLUE,
    BG_CYAN,
    BG_GREEN,
    BG_RED,
    BG_GRAY,
    printRole,
    printBody,
    printMeta,
    printDivider,
    renderConversationBlock
} from '../../commandHandlers.js';

export const STEP_BLOCK_WIDTH = 84;

/** Matches `clientPrompt` layout from `planExtensionAutomationStep` (server). */
const PLANNER_CLIENT_PROMPT_USER_MARKER = '\n\nUser Prompt:\n';
const PLANNER_SYSTEM_PROMPT_CLIP = 2000;
const PLANNER_USER_JSON_CLIP = 24_000;
const PLANNER_USER_JSON_CLIP_VERBOSE = 500_000;
const PLANNER_USER_JSON_TAIL = 1400;
export const PLANNER_AI_RESPONSE_CLIP_VERBOSE = 80_000;

const clipText = (value, limit = 2800) => {
    const raw = String(value || '');
    if (raw.length <= limit) return raw;
    const omitted = raw.length - limit;
    return `${raw.slice(0, limit)}\n    ${c(DIM, `… ${omitted.toLocaleString()} chars truncated`)}`;
};

const splitPlannerClientPrompt = (full) => {
    const raw = String(full || '').trim();
    if (!raw) return { systemPart: '', userPart: '' };
    const idx = raw.indexOf(PLANNER_CLIENT_PROMPT_USER_MARKER);
    if (idx < 0) {
        return { systemPart: '', userPart: raw };
    }
    let systemPart = raw.slice(0, idx).trim();
    if (systemPart.toLowerCase().startsWith('system prompt:')) {
        systemPart = systemPart.slice('system prompt:'.length).trim();
    }
    const userPart = raw.slice(idx + PLANNER_CLIENT_PROMPT_USER_MARKER.length).trim();
    return { systemPart, userPart };
};

export const buildPlannerClientPromptDisplayLines = (promptText, verbose) => {
    const { systemPart, userPart } = splitPlannerClientPrompt(promptText);
    const lines = [];
    const sysCap = verbose ? Number.POSITIVE_INFINITY : PLANNER_SYSTEM_PROMPT_CLIP;
    const userCap = verbose ? PLANNER_USER_JSON_CLIP_VERBOSE : PLANNER_USER_JSON_CLIP;
    const systemShown = Number.isFinite(sysCap) ? clipText(systemPart, sysCap) : systemPart;
    const userShown = userPart.length <= userCap ? userPart : clipText(userPart, userCap);
    if (systemPart) {
        lines.push(`${c(DIM, 'system')}  ${systemShown}`);
    }
    if (userPart) {
        lines.push(`${c(DIM, 'user')}  ${userShown}`);
        if (!verbose && userPart.length > userCap && userPart.length > PLANNER_USER_JSON_TAIL) {
            const tail = userPart.slice(-PLANNER_USER_JSON_TAIL);
            lines.push(`${c(DIM, `… tail (${PLANNER_USER_JSON_TAIL} chars)`)}  ${tail}`);
        }
    }
    if (lines.length <= 0) {
        lines.push(String(promptText || '').trim() || '(empty)');
    }
    return lines;
};

export const wrapTextLines = (text, width = STEP_BLOCK_WIDTH) => {
    const raw = String(text || '').replace(/\r/g, '');
    const lines = raw.split('\n');
    const wrapped = [];
    for (const line of lines) {
        if (!line) {
            wrapped.push('');
            continue;
        }
        let rest = line;
        while (rest.length > width) {
            wrapped.push(rest.slice(0, width));
            rest = rest.slice(width);
        }
        wrapped.push(rest);
    }
    return wrapped;
};

const stripAnsi = (text) => String(text || '').replace(/\x1b\[[0-9;]*m/g, '');

export const modelColorForProvider = (badgeText = '') => {
    const raw = String(badgeText || '').trim().toLowerCase();
    const provider = raw.split('/')[0].trim();
    if (!provider) return BR_BLUE;
    if (provider.includes('minimax')) return BR_CYAN;
    if (provider.includes('cursor')) return BR_GREEN;
    if (provider.includes('claude') || provider.includes('anthropic')) return BR_MAGENTA;
    if (provider.includes('openai')) return BR_BLUE;
    if (provider.includes('qwen') || provider.includes('alibaba')) return BR_YELLOW;
    if (provider.includes('gemini') || provider.includes('google')) return BR_GREEN;
    if (provider.includes('deepseek')) return BR_CYAN;
    if (provider.includes('codeagent')) {
        if (raw.includes('/cursor')) return BR_GREEN;
        if (raw.includes('/claude')) return BR_MAGENTA;
        if (raw.includes('/qoder')) return BR_YELLOW;
        return BR_BLUE;
    }
    return BR_BLUE;
};

/**
 * Bordered conversation block for AI step output.
 */
export const printStepBlock = ({ title, lines = [], tone = 'info', rightBadge = '' }) => {
    const badgeText = String(rightBadge || '').trim();
    const titleText = String(title || '').trim();
    const speaker = titleText || 'Step';
    const borderColor = tone === 'success' ? BR_GREEN
        : tone === 'warn' ? '\x1b[91m'
        : GRAY;
    const labelColor = tone === 'success' ? BR_GREEN
        : tone === 'warn' ? '\x1b[91m'
        : BR_CYAN;
    renderConversationBlock({
        speaker,
        model: badgeText || undefined,
        labelColor,
        modelColor: badgeText ? modelColorForProvider(badgeText) : GRAY,
        borderColor,
        bodyColor: WHITE,
        text: Array.isArray(lines) && lines.length > 0 ? lines.join('\n') : ''
    });
};

/** Provider/model from one planner conversation row (extension progress payload). */
export const formatAiModelLabelFromPlannerRow = (row) => {
    const request = row?.request && typeof row.request === 'object' ? row.request : {};
    const model = request?.model && typeof request.model === 'object' ? request.model : {};
    const modelName = String(model?.modelName || '').trim();
    if (!modelName) return '';
    const provider = String(model?.provider || '').trim() || 'unknown';
    return `${provider}/${modelName}`;
};
