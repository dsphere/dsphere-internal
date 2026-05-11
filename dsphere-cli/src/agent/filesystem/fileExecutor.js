import fsPromises from 'fs/promises';
import path from 'path';

const sanitize = (value) => String(value || '').trim();
const MAX_READ_BYTES = 200 * 1024;
const MAX_SEARCH_RESULTS = 200;
const MAX_TEXT_SCAN_BYTES = 256 * 1024;
const SKIP_DIRS = new Set(['.git', 'node_modules', '.runner-workspace', 'dist', 'build']);

const isLikelyTextFile = (filePath) => {
    const ext = path.extname(filePath).toLowerCase();
    if (!ext) return true;
    return [
        '.txt', '.md', '.json', '.js', '.jsx', '.ts', '.tsx', '.css', '.scss',
        '.html', '.xml', '.yml', '.yaml', '.env', '.sh', '.ps1', '.py', '.java',
        '.go', '.rb', '.php', '.c', '.cpp', '.h', '.hpp', '.sql'
    ].includes(ext);
};

const walkForSearch = async ({ baseDir, query, recursive, maxResults }) => {
    const results = [];
    const lowered = query.toLowerCase();
    const queue = [baseDir];
    while (queue.length > 0 && results.length < maxResults) {
        const dir = queue.shift();
        let entries = [];
        try {
            entries = await fsPromises.readdir(dir, { withFileTypes: true });
        } catch {
            continue;
        }
        for (const entry of entries) {
            if (results.length >= maxResults) break;
            const fullPath = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (!recursive) continue;
                if (SKIP_DIRS.has(entry.name.toLowerCase())) continue;
                queue.push(fullPath);
                continue;
            }
            const nameHit = entry.name.toLowerCase().includes(lowered);
            let contentHit = false;
            if (!nameHit && isLikelyTextFile(fullPath)) {
                try {
                    const stat = await fsPromises.stat(fullPath);
                    if (Number(stat?.size || 0) <= MAX_TEXT_SCAN_BYTES) {
                        const raw = await fsPromises.readFile(fullPath, 'utf8');
                        contentHit = raw.toLowerCase().includes(lowered);
                    }
                } catch {
                    contentHit = false;
                }
            }
            if (nameHit || contentHit) {
                results.push({
                    path: fullPath,
                    matchType: nameHit ? 'name' : 'content'
                });
            }
        }
    }
    return results;
};

export const executeFilesystemPlanStep = async (step = {}, { workspaceDir = process.cwd() } = {}) => {
    const tool = sanitize(step?.tool).toLowerCase();
    const targetPath = sanitize(step?.targetPath || step?.path || workspaceDir);
    const query = sanitize(step?.query);
    const content = typeof step?.content === 'string' ? step.content : '';
    const recursive = Boolean(step?.recursive);
    const maxResults = Math.max(1, Math.min(MAX_SEARCH_RESULTS, Number(step?.maxResults || 40) || 40));
    const dryRun = Boolean(step?.dryRun);
    const maxDeleteCount = Math.max(1, Math.min(5000, Number(step?.maxDeleteCount || 200) || 200));
    try {
        if (tool === 'read_file') {
            const stat = await fsPromises.stat(targetPath);
            if (!stat.isFile()) throw new Error('target_is_not_file');
            const raw = await fsPromises.readFile(targetPath, 'utf8');
            const truncated = Buffer.byteLength(raw, 'utf8') > MAX_READ_BYTES;
            const contentPreview = truncated ? raw.slice(0, MAX_READ_BYTES) : raw;
            return {
                ok: true,
                tool,
                path: targetPath,
                result: {
                    bytes: Number(stat.size || 0),
                    truncated,
                    content: contentPreview
                }
            };
        }
        if (tool === 'write_file') {
            await fsPromises.mkdir(path.dirname(targetPath), { recursive: true });
            await fsPromises.writeFile(targetPath, content, 'utf8');
            return { ok: true, tool, path: targetPath, result: { bytesWritten: Buffer.byteLength(content, 'utf8') } };
        }
        if (tool === 'append_file') {
            await fsPromises.mkdir(path.dirname(targetPath), { recursive: true });
            await fsPromises.appendFile(targetPath, content, 'utf8');
            return { ok: true, tool, path: targetPath, result: { bytesAppended: Buffer.byteLength(content, 'utf8') } };
        }
        if (tool === 'list_directory') {
            const entries = await fsPromises.readdir(targetPath, { withFileTypes: true });
            return {
                ok: true,
                tool,
                path: targetPath,
                result: {
                    entries: entries.slice(0, 500).map((entry) => ({
                        name: entry.name,
                        type: entry.isDirectory() ? 'directory' : 'file'
                    }))
                }
            };
        }
        if (tool === 'search_files') {
            const searchBase = targetPath || workspaceDir;
            const matches = await walkForSearch({
                baseDir: searchBase,
                query,
                recursive,
                maxResults
            });
            return {
                ok: true,
                tool,
                path: searchBase,
                query,
                result: { matches }
            };
        }
        if (tool === 'create_directory') {
            await fsPromises.mkdir(targetPath, { recursive: true });
            return { ok: true, tool, path: targetPath, result: { created: true } };
        }
        if (tool === 'delete_file') {
            const stat = await fsPromises.stat(targetPath);
            if (!stat.isFile()) throw new Error('delete_file_only_supports_files');
            if (dryRun) {
                return { ok: true, tool, path: targetPath, result: { dryRun: true, wouldDelete: true } };
            }
            await fsPromises.unlink(targetPath);
            return { ok: true, tool, path: targetPath, result: { deleted: true } };
        }
        if (tool === 'delete_files_by_extension') {
            const extension = sanitize(step?.extension).toLowerCase();
            if (!extension.startsWith('.')) throw new Error('invalid_extension');
            const entries = await fsPromises.readdir(targetPath, { withFileTypes: true });
            const candidates = entries
                .filter((entry) => entry.isFile() && path.extname(entry.name).toLowerCase() === extension)
                .map((entry) => path.join(targetPath, entry.name));
            if (candidates.length > maxDeleteCount) {
                throw new Error(`delete_count_exceeds_limit:${candidates.length}>${maxDeleteCount}`);
            }
            if (dryRun) {
                return {
                    ok: true,
                    tool,
                    path: targetPath,
                    result: {
                        dryRun: true,
                        extension,
                        candidateCount: candidates.length,
                        candidatePaths: candidates.slice(0, 200)
                    }
                };
            }
            const deleted = [];
            const failed = [];
            for (const fullPath of candidates) {
                try {
                    const stat = await fsPromises.lstat(fullPath);
                    if (stat.isSymbolicLink()) {
                        failed.push({ path: fullPath, error: 'symlink_delete_blocked' });
                        continue;
                    }
                    await fsPromises.unlink(fullPath);
                    deleted.push(fullPath);
                } catch (error) {
                    failed.push({ path: fullPath, error: sanitize(error?.message || error) });
                }
            }
            return {
                ok: failed.length <= 0,
                tool,
                path: targetPath,
                result: {
                    extension,
                    deletedCount: deleted.length,
                    deletedPaths: deleted.slice(0, 200),
                    failedCount: failed.length,
                    failedDeletes: failed.slice(0, 200),
                    partial: failed.length > 0
                }
            };
        }
        return {
            ok: false,
            tool,
            path: targetPath,
            error: 'unsupported_filesystem_tool'
        };
    } catch (error) {
        return {
            ok: false,
            tool,
            path: targetPath,
            query,
            error: sanitize(error?.message || error)
        };
    }
};
