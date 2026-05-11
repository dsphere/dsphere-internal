const sanitize = (value) => String(value || '').trim();

const compact = (text, max = 400) => {
    const raw = sanitize(text);
    if (!raw) return '';
    if (raw.length <= max) return raw;
    return `${raw.slice(0, max)}...`;
};

export const summarizeExecutionResult = (result = {}) => {
    const stdout = sanitize(result?.stdout);
    const stderr = sanitize(result?.stderr);
    if (result?.timedOut) {
        return {
            success: false,
            summary: 'Command timed out.',
            details: compact(stderr || stdout, 600)
        };
    }
    if (Number(result?.exitCode) === 0) {
        return {
            success: true,
            summary: compact(stdout || 'Command completed successfully.', 200),
            details: compact(stdout, 1200)
        };
    }
    return {
        success: false,
        summary: compact(stderr || `Command failed with exit code ${String(result?.exitCode)}`, 200),
        details: compact(`${stderr}\n${stdout}`.trim(), 1200)
    };
};
