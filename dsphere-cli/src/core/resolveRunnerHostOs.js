/**
 * Host OS key for server-side dsphere_cli_user_configs (windows | macos | linux).
 * Aligns with Technical Center profiles and runner file-queue resolution.
 */
export const resolveRunnerHostOs = () => {
    if (process.platform === 'darwin') return 'macos';
    if (process.platform === 'linux') return 'linux';
    return 'windows';
};
