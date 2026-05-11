import path from 'node:path';

export const AUTOMATION_BASE_DIR = 'automation';

export const safeAutomationTaskSessionSegment = (taskSessionId) => {
    const raw = String(taskSessionId || 'unknown').trim() || 'unknown';
    return raw.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120);
};

export const resolveAutomationTaskDir = ({
    workspaceDir,
    taskSessionId,
    subdir = ''
}) => {
    const root = String(workspaceDir || '').trim();
    if (!root) {
        throw new Error('workspaceDir is required to resolve automation task directory');
    }
    const seg = safeAutomationTaskSessionSegment(taskSessionId);
    const relBase = path.join(AUTOMATION_BASE_DIR, seg);
    const relPath = String(subdir || '').trim() ? path.join(relBase, String(subdir)) : relBase;
    const absPath = path.join(root, relPath);
    return {
        root,
        taskSegment: seg,
        absPath,
        relPath: relPath.split(path.sep).join('/')
    };
};
