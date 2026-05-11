import path from 'path';
import os from 'os';
import { FILESYSTEM_ALLOWED_TOOLS } from './toolSchema.js';

const sanitize = (value) => String(value || '').trim();
const isSafeExtension = (value) => /^\.[a-z0-9]{1,10}$/i.test(sanitize(value).toLowerCase());
const SAFE_BULK_EXTENSIONS = new Set(['.exe', '.zip', '.log', '.tmp', '.bak', '.rar', '.7z', '.msi']);
const WINDOWS_SYSTEM_SEGMENTS = new Set([
    'windows',
    'program files',
    'program files (x86)',
    'programdata',
    'system32',
    '$recycle.bin'
]);
const MAC_SYSTEM_SEGMENTS = new Set([
    'system',
    'library',
    'private',
    'volumes'
]);
const ACTIVE_SYSTEM_SEGMENTS = process.platform === 'win32'
    ? WINDOWS_SYSTEM_SEGMENTS
    : MAC_SYSTEM_SEGMENTS;

const hasHiddenOrSystemSegment = (targetPath = '') => {
    const segments = String(targetPath || '')
        .replace(/\\/g, '/')
        .split('/')
        .map((segment) => segment.trim().toLowerCase())
        .filter(Boolean);
    return segments.some((segment) => segment.startsWith('.') || ACTIVE_SYSTEM_SEGMENTS.has(segment));
};

const hasSymlinkTraversalHint = (targetPath = '') => {
    const source = String(targetPath || '').replace(/\\/g, '/');
    return source.includes('/../') || source.endsWith('/..');
};

const isSubPath = (parentPath = '', candidatePath = '') => {
    const parent = path.resolve(parentPath);
    const candidate = path.resolve(candidatePath);
    const rel = path.relative(parent, candidate);
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

export const validateFilesystemPlanStep = (step = {}, { workspaceDir = process.cwd() } = {}) => {
    const safeWorkspace = path.resolve(workspaceDir);
    const userDownloadsDir = path.resolve(path.join(os.homedir(), 'Downloads'));
    const userHomeDir = path.resolve(os.homedir());
    const userMacTrashDir = path.resolve(path.join(os.homedir(), '.Trash'));
    const tool = sanitize(step?.tool).toLowerCase();
    const done = Boolean(step?.done);

    if (!done && !tool) {
        throw new Error('filesystem_validation_missing_tool');
    }
    if (!done && !FILESYSTEM_ALLOWED_TOOLS.includes(tool)) {
        throw new Error('filesystem_validation_invalid_tool');
    }
    if (done) return { ...step };

    const targetPathRaw = sanitize(step?.targetPath || step?.path || safeWorkspace);
    const targetPath = path.resolve(targetPathRaw);
    const query = sanitize(step?.query).toLowerCase();
    const extension = sanitize(step?.extension).toLowerCase();
    const inWorkspace = isSubPath(safeWorkspace, targetPath);
    const inDownloads = isSubPath(userDownloadsDir, targetPath);
    const inHome = isSubPath(userHomeDir, targetPath);
    const inMacTrash = process.platform === 'darwin' && isSubPath(userMacTrashDir, targetPath);

    if (hasSymlinkTraversalHint(targetPathRaw)) {
        throw new Error('filesystem_validation_symlink_traversal_blocked');
    }
    if (!inWorkspace && hasHiddenOrSystemSegment(targetPath)) {
        throw new Error('filesystem_validation_hidden_or_system_path_blocked');
    }

    if (!inWorkspace) {
        const isScopedDownloadsOrHomeAccess = (
            (tool === 'delete_files_by_extension' && SAFE_BULK_EXTENSIONS.has(extension))
            || (tool === 'search_files' && /\*\.[a-z0-9]{1,10}\b/i.test(query))
            || (tool === 'delete_file' && SAFE_BULK_EXTENSIONS.has(path.extname(targetPath).toLowerCase()))
            || tool === 'list_directory'
        ) && (inDownloads || inHome);
        const isScopedHomeReadOnly = inHome && (tool === 'read_file' || tool === 'search_files' || tool === 'list_directory');
        if (!isScopedDownloadsOrHomeAccess && !isScopedHomeReadOnly) {
            throw new Error('filesystem_validation_path_outside_workspace');
        }
    }

    if (inMacTrash && (tool === 'delete_file' || tool === 'delete_files_by_extension')) {
        throw new Error('filesystem_validation_trash_destructive_blocked');
    }

    if (
        tool === 'delete_file'
        && (
            targetPath.toLowerCase() === safeWorkspace.toLowerCase()
            || targetPath === path.parse(targetPath).root
        )
    ) {
        throw new Error('filesystem_validation_delete_root_blocked');
    }

    if (tool === 'search_files' && !sanitize(step?.query)) {
        throw new Error('filesystem_validation_missing_query');
    }
    if (tool === 'delete_files_by_extension' && !SAFE_BULK_EXTENSIONS.has(extension)) {
        throw new Error('filesystem_validation_invalid_extension');
    }

    return {
        ...step,
        tool,
        targetPath
    };
};
