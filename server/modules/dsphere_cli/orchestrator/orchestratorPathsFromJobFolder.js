/**
 * Derive orchestrator preparer path roots from Technical Center `runner-workspace`
 * (dsphere_cli_user_configs.job_folder_path), anchored under `<jobFolder>/.runner-workspace/`.
 * Matches the CLI concept in dsphere-cli/src/config.js (RUNNER_WORKSPACE_DIR_NAME).
 */
import path from 'path';

const RUNNER_WORKSPACE_DIR = '.runner-workspace';
/** Public default; matches dsphere-cli `config.skillMarketRepo`. */
export const DEFAULT_SKILL_MARKET_REPO = 'https://github.com/multica-ai/ds-skills-market.git';

/**
 * @param {string} jobFolderPath - absolute or user-resolved runner-workspace root from user config
 * @returns {{ workspaceRootDir: string, knowledgeRootDir: string, skillCacheRootDir: string, skillMarketRepo: string }}
 */
export function orchestratorPathsFromJobFolder(jobFolderPath) {
    const trimmed = String(jobFolderPath || '').trim();
    if (!trimmed) {
        throw new Error('jobFolderPath is required to resolve orchestrator paths');
    }
    const base = path.resolve(trimmed);
    const rw = path.join(base, RUNNER_WORKSPACE_DIR);
    return {
        workspaceRootDir: path.join(rw, 'dsphere', 'workspaces'),
        knowledgeRootDir: path.join(rw, 'knowledge'),
        skillCacheRootDir: path.join(rw, 'skill-cache'),
        skillMarketRepo: DEFAULT_SKILL_MARKET_REPO,
    };
}
