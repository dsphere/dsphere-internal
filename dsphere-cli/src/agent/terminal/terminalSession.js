import path from 'path';

const sanitize = (value) => String(value || '').trim();

export const createTerminalSession = ({ workspaceDir = process.cwd() } = {}) => {
    const state = {
        cwd: path.resolve(workspaceDir),
        history: []
    };
    const applyCwd = (cwd) => {
        state.cwd = path.resolve(sanitize(cwd) || state.cwd || workspaceDir);
        return state.cwd;
    };
    const record = (row) => {
        state.history.push({
            at: new Date().toISOString(),
            ...(row && typeof row === 'object' ? row : {})
        });
        if (state.history.length > 200) state.history.shift();
    };
    return {
        getCwd: () => state.cwd,
        getHistory: () => state.history.slice(),
        applyCwd,
        record
    };
};
