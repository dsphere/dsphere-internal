import path from 'path';
import os from 'os';

const sanitize = (value) => String(value || '').trim();
const expandHomePath = (value = '') => {
    const raw = sanitize(value);
    if (!raw) return '';
    if (raw === '~') return os.homedir();
    if (raw.startsWith('~/') || raw.startsWith('~\\')) {
        return path.join(os.homedir(), raw.slice(2));
    }
    return raw;
};

export const FILESYSTEM_ALLOWED_TOOLS = [
    'read_file',
    'write_file',
    'append_file',
    'list_directory',
    'search_files',
    'create_directory',
    'delete_file',
    'delete_files_by_extension'
];

export const normalizeFilesystemPlanStep = (step = {}, { workspaceDir = process.cwd() } = {}) => {
    const normalized = step && typeof step === 'object' ? step : {};
    const tool = sanitize(normalized.tool).toLowerCase();
    const done = Boolean(normalized.done);
    const reason = sanitize(normalized.reason || normalized.summary || '');
    const pathValue = sanitize(normalized.path || '');
    const query = sanitize(normalized.query || '');
    const extension = sanitize(normalized.extension || '').toLowerCase();
    const content = typeof normalized.content === 'string' ? normalized.content : '';
    const recursive = Boolean(normalized.recursive);
    const maxResults = Math.max(1, Math.min(200, Number(normalized.maxResults || 40) || 40));
    const dryRun = Boolean(normalized.dryRun);
    const maxDeleteCount = Math.max(1, Math.min(5000, Number(normalized.maxDeleteCount || 200) || 200));
    const confidence = Number(normalized.confidence || 0);
    const expectedResult = sanitize(normalized.expectedResult || normalized.expected_result || '');
    const resolvedPathInput = expandHomePath(pathValue || '.');
    const targetPath = path.isAbsolute(resolvedPathInput)
        ? path.resolve(resolvedPathInput)
        : path.resolve(workspaceDir, resolvedPathInput);
    return {
        done,
        reason,
        tool,
        path: pathValue,
        targetPath,
        query,
        extension,
        content,
        recursive,
        maxResults,
        dryRun,
        maxDeleteCount,
        confidence,
        expectedResult
    };
};
