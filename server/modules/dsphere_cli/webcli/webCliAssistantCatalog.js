/**
 * Build the same plain-text catalog the DSphere CLI sends to `planUnknownCliCommand`,
 * for the web AI chat "CLI assistant" mode.
 */
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..');

let cachedCatalog = null;

export async function getWebCliAssistantCatalogText() {
    if (cachedCatalog != null) return cachedCatalog;
    try {
        const catHref = pathToFileURL(path.join(REPO_ROOT, 'dsphere-cli/src/commands/cliPlannerHelpCatalog.js')).href;
        const regHref = pathToFileURL(path.join(REPO_ROOT, 'dsphere-cli/src/commands/commandRegistry.js')).href;
        const [{ buildCliPlannerHelpCatalogFromEntries }, { commandEntries }] = await Promise.all([
            import(catHref),
            import(regHref)
        ]);
        cachedCatalog = buildCliPlannerHelpCatalogFromEntries(commandEntries);
    } catch (err) {
        console.warn('[web-cli-assistant] full catalog import failed:', err?.message || err);
        try {
            const { CLI_PLANNER_DETAILED_REFERENCE } = await import(
                pathToFileURL(path.join(REPO_ROOT, 'dsphere-cli/src/commands/cliPlannerHelpCatalog.js')).href
            );
            cachedCatalog = String(CLI_PLANNER_DETAILED_REFERENCE || '').trim();
        } catch (err2) {
            console.warn('[web-cli-assistant] detailed reference import failed:', err2?.message || err2);
            cachedCatalog = [
                'DSphere CLI: use `dsphere help` for the full command list.',
                'Natural language: `dsphere message --message "..."` translates intent to runnable `dsphere` commands.',
                'In-app parity: `dsphere internal --message "..."` uses the same assistant over the runner WebSocket.'
            ].join('\n');
        }
    }
    return cachedCatalog;
}
