import path from 'path';

const sanitize = (value) => String(value || '').trim();

export const splitShellLikeArgs = (value) => {
    const source = sanitize(value);
    if (!source) return [];
    const tokens = [];
    let current = '';
    let quote = null;
    for (let i = 0; i < source.length; i++) {
        const ch = source[i];
        if ((ch === '"' || ch === '\'') && !quote) {
            quote = ch;
            continue;
        }
        if (quote && ch === quote) {
            quote = null;
            continue;
        }
        if (!quote && /\s/.test(ch)) {
            if (current) {
                tokens.push(current);
                current = '';
            }
            continue;
        }
        if (ch === '\\' && i + 1 < source.length) {
            const next = source[i + 1];
            if (next === '"' || next === '\'' || next === '\\') {
                current += next;
                i++;
                continue;
            }
        }
        current += ch;
    }
    if (current) tokens.push(current);
    return tokens;
};

export const parseCommandText = (value) => {
    const parts = splitShellLikeArgs(value);
    if (parts.length <= 0) return { command: '', args: [] };
    return {
        command: sanitize(parts[0]),
        args: parts.slice(1).map((item) => sanitize(item)).filter(Boolean)
    };
};

export const normalizeTerminalPlanStep = (step = {}, { workspaceDir = process.cwd() } = {}) => {
    const normalized = step && typeof step === 'object' ? step : {};
    const fromText = parseCommandText(normalized.commandText || normalized.cmd || '');
    const command = sanitize(normalized.command || fromText.command);
    const args = Array.isArray(normalized.args)
        ? normalized.args.map((item) => sanitize(item)).filter(Boolean)
        : fromText.args;
    const cwdRaw = sanitize(normalized.cwd || workspaceDir);
    const cwd = path.resolve(cwdRaw || workspaceDir);
    const timeoutMs = Math.max(
        500,
        Math.min(300_000, Number(normalized.timeoutMs || normalized.timeout || 90_000) || 90_000)
    );
    const script = sanitize(normalized.script || '');
    const done = Boolean(normalized.done);
    const reason = sanitize(normalized.reason || normalized.summary || '');
    const expectedResult = sanitize(normalized.expectedResult || normalized.expected_result || '');
    const shell = sanitize(normalized.shell || '');
    return {
        done,
        reason,
        expectedResult,
        command,
        args,
        cwd,
        timeoutMs,
        script,
        shell
    };
};
