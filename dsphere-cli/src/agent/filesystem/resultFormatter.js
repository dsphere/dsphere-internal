const sanitize = (value) => String(value || '').trim();

const compact = (text, max = 320) => {
    const raw = sanitize(text);
    if (!raw) return '';
    if (raw.length <= max) return raw;
    return `${raw.slice(0, max)}...`;
};

export const summarizeFilesystemExecutionResult = (result = {}) => {
    const tool = sanitize(result?.tool);
    if (!result?.ok) {
        const rawError = sanitize(result?.error || `${tool} failed`);
        const summaryCode = /outside_workspace|blocked|invalid_extension|exceeds_limit|symlink/i.test(rawError)
            ? 'file_blocked_scope'
            : 'file_step_failed';
        return {
            success: false,
            summary: `${summaryCode}: ${compact(rawError, 200)}`,
            details: compact(JSON.stringify(result || {}), 1200)
        };
    }
    if (tool === 'read_file') {
        const bytes = Number(result?.result?.bytes || 0);
        const truncated = Boolean(result?.result?.truncated);
        return {
            success: true,
            summary: `file_read_ok: Read file (${bytes} bytes${truncated ? ', truncated' : ''}).`,
            details: compact(result?.result?.content || '', 1200)
        };
    }
    if (tool === 'list_directory') {
        const count = Array.isArray(result?.result?.entries) ? result.result.entries.length : 0;
        return {
            success: true,
            summary: `file_listed_count: Listed directory (${count} entries).`,
            details: compact(JSON.stringify(result?.result?.entries || []), 1200)
        };
    }
    if (tool === 'search_files') {
        const count = Array.isArray(result?.result?.matches) ? result.result.matches.length : 0;
        return {
            success: true,
            summary: `file_search_match_count: Search completed (${count} matches).`,
            details: compact(JSON.stringify(result?.result?.matches || []), 1200)
        };
    }
    if (tool === 'delete_files_by_extension') {
        const count = Number(result?.result?.deletedCount || 0);
        const extension = sanitize(result?.result?.extension || '');
        const failedCount = Number(result?.result?.failedCount || 0);
        const dryRun = Boolean(result?.result?.dryRun);
        if (dryRun) {
            const candidateCount = Number(result?.result?.candidateCount || 0);
            return {
                success: true,
                summary: `file_delete_preview_count: Preview ${candidateCount} ${extension || '(unknown)'} file(s) for delete.`,
                details: compact(JSON.stringify(result?.result?.candidatePaths || []), 1200)
            };
        }
        if (failedCount > 0) {
            return {
                success: false,
                summary: `file_delete_partial: Deleted ${count} ${extension || '(unknown)'} file(s), ${failedCount} failed.`,
                details: compact(JSON.stringify(result?.result?.failedDeletes || []), 1200)
            };
        }
        return {
            success: true,
            summary: `file_deleted_count: Deleted ${count} ${extension || '(unknown)'} file(s).`,
            details: compact(JSON.stringify(result?.result?.deletedPaths || []), 1200)
        };
    }
    return {
        success: true,
        summary: compact(`${tool} completed successfully.`, 200),
        details: compact(JSON.stringify(result?.result || {}), 1200)
    };
};
