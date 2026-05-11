import path from 'path';
import { hasDangerousPattern } from './safetyRules.js';

const sanitize = (value) => String(value || '').trim();

export const validateTerminalPlanStep = (step, { workspaceDir = process.cwd() } = {}) => {
    const safeWorkspace = path.resolve(workspaceDir);
    const safeCwd = path.resolve(sanitize(step?.cwd || safeWorkspace));
    const text = [
        sanitize(step?.command),
        ...(Array.isArray(step?.args) ? step.args.map((item) => sanitize(item)) : []),
        sanitize(step?.script)
    ].filter(Boolean).join(' ');

    if (!step?.done && !sanitize(step?.command) && !sanitize(step?.script)) {
        throw new Error('terminal_validation_missing_command');
    }
    if (hasDangerousPattern(text)) {
        throw new Error('terminal_validation_blocked_dangerous_pattern');
    }
    const withinWorkspace = safeCwd.toLowerCase().startsWith(safeWorkspace.toLowerCase());
    if (!withinWorkspace) {
        throw new Error('terminal_validation_cwd_outside_workspace');
    }
    return {
        ...step,
        cwd: safeCwd
    };
};
