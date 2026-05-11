/**
 * CLI-to-Extension compatibility contract.
 *
 * Defines version negotiation, capability checks, and the interface boundary
 * between the core CLI and the browser extension package.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const EXTENSION_ROOT = path.dirname(__filename);

/**
 * Minimum extension version the CLI requires for bridge workflows.
 * Bump when the CLI uses new extension bridge actions or fields.
 */
export const MIN_SUPPORTED_EXTENSION_VERSION = '1.2.0';

/**
 * Read the extension's manifest to get its version.
 * Returns null if the manifest is missing or unparseable.
 */
export const readExtensionVersion = () => {
    try {
        const manifestPath = path.join(EXTENSION_ROOT, 'manifest.json');
        const raw = fs.readFileSync(manifestPath, 'utf8');
        const manifest = JSON.parse(raw);
        return String(manifest?.version || '').trim() || null;
    } catch {
        return null;
    }
};

/**
 * Parse a semver-like version string into [major, minor, patch].
 */
const parseVersion = (version) => {
    const parts = String(version || '').split('.').map(Number);
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
};

/**
 * Check whether the installed extension version satisfies the minimum requirement.
 */
export const isExtensionCompatible = () => {
    const installed = readExtensionVersion();
    if (!installed) return { compatible: false, reason: 'not_installed', installed: null };
    const [iMaj, iMin, iPatch] = parseVersion(installed);
    const [rMaj, rMin, rPatch] = parseVersion(MIN_SUPPORTED_EXTENSION_VERSION);
    const compatible = (iMaj > rMaj)
        || (iMaj === rMaj && iMin > rMin)
        || (iMaj === rMaj && iMin === rMin && iPatch >= rPatch);
    return {
        compatible,
        reason: compatible ? 'ok' : 'version_too_old',
        installed,
        required: MIN_SUPPORTED_EXTENSION_VERSION
    };
};

/**
 * Check whether the extension source exists at the expected path.
 */
export const isExtensionPresent = () => {
    try {
        return fs.existsSync(path.join(EXTENSION_ROOT, 'manifest.json'));
    } catch {
        return false;
    }
};

/**
 * Return a diagnostic summary of extension availability.
 */
export const getExtensionDiagnostics = () => ({
    present: isExtensionPresent(),
    ...isExtensionCompatible(),
    extensionRoot: EXTENSION_ROOT
});
