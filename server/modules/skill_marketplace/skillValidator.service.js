import JSZip from 'jszip';

const REQUIRED_FILES = ['SKILL.md'];
const MAX_PACKAGE_SIZE_BYTES = 15 * 1024 * 1024;
const MAX_FILES_COUNT = 500;

const _logger = {
    info: (...args) => console.log('[skillValidator]', ...args),
    warn: (...args) => console.warn('[skillValidator]', ...args),
    error: (...args) => console.error('[skillValidator]', ...args)
};

const parseJsonSafe = (text) => {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
};

const parseYamlSafe = async (text) => {
    try {
        const { parse } = await import('yaml');
        return parse(text);
    } catch {
        return null;
    }
};

/**
 * Validates a skill package ZIP buffer.
 * @param {Buffer|ArrayBuffer} zipBuffer - The ZIP file contents
 * @returns {Promise<{valid: boolean, errors: string[], warnings: string[], metadata: object|null}>}
 */
export const validateSkillPackage = async (zipBuffer) => {
    const errors = [];
    const warnings = [];
    let metadata = null;

    if (!zipBuffer) {
        errors.push('No ZIP buffer provided');
        return { valid: false, errors, warnings, metadata };
    }

    const bufferSize = zipBuffer.byteLength || zipBuffer.length || 0;
    if (bufferSize > MAX_PACKAGE_SIZE_BYTES) {
        errors.push(`Package size (${Math.round(bufferSize / 1024 / 1024)}MB) exceeds maximum allowed (${Math.round(MAX_PACKAGE_SIZE_BYTES / 1024 / 1024)}MB)`);
        return { valid: false, errors, warnings, metadata };
    }

    let zip;
    try {
        zip = await JSZip.loadAsync(zipBuffer);
    } catch (err) {
        errors.push(`Invalid ZIP file: ${err.message || 'Failed to parse'}`);
        return { valid: false, errors, warnings, metadata };
    }

    const files = Object.keys(zip.files || {});
    if (files.length === 0) {
        errors.push('ZIP archive is empty');
        return { valid: false, errors, warnings, metadata };
    }

    if (files.length > MAX_FILES_COUNT) {
        errors.push(`Too many files in package (${files.length}). Maximum allowed: ${MAX_FILES_COUNT}`);
        return { valid: false, errors, warnings, metadata };
    }

    // Check for required files (case-insensitive, can be in subdirectory)
    for (const requiredFile of REQUIRED_FILES) {
        const pattern = new RegExp(`(^|/)${requiredFile}$`, 'i');
        const found = files.some((name) => pattern.test(name));
        if (!found) {
            errors.push(`Missing required file: ${requiredFile}`);
        }
    }

    // Find and parse SKILL.md
    const skillMdPath = files.find((name) => /(^|\/)skill\.md$/i.test(name));
    if (skillMdPath) {
        try {
            const skillMdContent = await zip.file(skillMdPath)?.async('string');
            if (skillMdContent) {
                const parsed = parseSkillMd(skillMdContent);
                metadata = { ...metadata, ...parsed };
                if (!parsed.name) {
                    warnings.push('SKILL.md does not contain a heading (# Title)');
                }
                if (!parsed.description) {
                    warnings.push('SKILL.md does not contain a description paragraph');
                }
            }
        } catch (err) {
            warnings.push(`Failed to parse SKILL.md: ${err.message || 'Unknown error'}`);
        }
    }

    // Find and validate manifest
    const manifestPath = files.find((name) => /(^|\/)(skill-manifest|manifest)\.(json|yaml|yml)$/i.test(name));
    if (manifestPath) {
        try {
            const manifestContent = await zip.file(manifestPath)?.async('string');
            if (manifestContent) {
                const isYaml = /\.ya?ml$/i.test(manifestPath);
                const manifest = isYaml
                    ? await parseYamlSafe(manifestContent)
                    : parseJsonSafe(manifestContent);

                if (manifest) {
                    const manifestValidation = validateManifest(manifest);
                    errors.push(...manifestValidation.errors);
                    warnings.push(...manifestValidation.warnings);
                    metadata = { ...metadata, manifest };
                } else {
                    errors.push(`Failed to parse ${manifestPath}: Invalid ${isYaml ? 'YAML' : 'JSON'}`);
                }
            }
        } catch (err) {
            errors.push(`Failed to read manifest: ${err.message || 'Unknown error'}`);
        }
    } else {
        warnings.push('No manifest file found (skill-manifest.json or manifest.json recommended)');
    }

    // Check for potentially dangerous files
    const dangerousPatterns = [
        /\.(exe|dll|so|dylib|bat|cmd|sh|ps1)$/i,
        /node_modules\//i,
        /\.git\//i,
        /__pycache__\//i,
        /\.env$/i,
    ];
    const dangerousFiles = files.filter((name) =>
        dangerousPatterns.some((pattern) => pattern.test(name))
    );
    if (dangerousFiles.length > 0) {
        warnings.push(`Package contains potentially problematic files: ${dangerousFiles.slice(0, 5).join(', ')}${dangerousFiles.length > 5 ? '...' : ''}`);
    }

    return {
        valid: errors.length === 0,
        errors,
        warnings,
        metadata
    };
};

/**
 * Parse SKILL.md content to extract name and description.
 */
const parseSkillMd = (content) => {
    const lines = String(content || '').split(/\r?\n/).map((line) => line.trim());
    const heading = lines.find((line) => /^#\s+/.test(line));
    const name = heading ? heading.replace(/^#\s+/, '').trim() : '';

    const paragraphs = String(content || '')
        .split(/\r?\n\r?\n/g)
        .map((part) => part.replace(/\r?\n/g, ' ').trim())
        .filter(Boolean);
    const description = paragraphs.find((p) => !p.startsWith('#')) || '';

    return { name, description };
};

/**
 * Validate manifest object structure.
 */
const validateManifest = (manifest) => {
    const errors = [];
    const warnings = [];

    if (typeof manifest !== 'object' || manifest === null) {
        errors.push('Manifest must be an object');
        return { errors, warnings };
    }

    // Required fields
    if (!manifest.name || typeof manifest.name !== 'string') {
        warnings.push('Manifest should have a "name" field');
    }

    // Version validation
    if (manifest.version) {
        const versionPattern = /^\d+\.\d+(\.\d+)?(-[\w.]+)?$/;
        if (!versionPattern.test(String(manifest.version))) {
            warnings.push(`Manifest version "${manifest.version}" does not follow semver format`);
        }
    } else {
        warnings.push('Manifest should have a "version" field');
    }

    // Tags validation
    if (manifest.tags) {
        if (!Array.isArray(manifest.tags)) {
            warnings.push('Manifest "tags" should be an array');
        } else {
            const invalidTags = manifest.tags.filter((tag) => typeof tag !== 'string');
            if (invalidTags.length > 0) {
                warnings.push('Some manifest tags are not strings');
            }
        }
    }

    // Skill IDs validation
    if (manifest.skillIds || manifest.skill_ids || manifest.runtime_skill_ids) {
        const skillIds = manifest.skillIds || manifest.skill_ids || manifest.runtime_skill_ids;
        if (!Array.isArray(skillIds)) {
            warnings.push('Manifest "skillIds" should be an array');
        }
    }

    return { errors, warnings };
};

/**
 * Quick validation check for upload form (before full extraction).
 */
export const quickValidateUpload = async (file) => {
    const errors = [];

    if (!file) {
        errors.push('No file provided');
        return { valid: false, errors };
    }

    const fileName = String(file.name || file.originalname || '').toLowerCase();
    if (!fileName.endsWith('.zip')) {
        errors.push('File must be a ZIP archive (.zip)');
    }

    const fileSize = file.size || file.byteLength || 0;
    if (fileSize > MAX_PACKAGE_SIZE_BYTES) {
        errors.push(`File size (${Math.round(fileSize / 1024 / 1024)}MB) exceeds maximum (${Math.round(MAX_PACKAGE_SIZE_BYTES / 1024 / 1024)}MB)`);
    }

    if (fileSize < 100) {
        errors.push('File is too small to be a valid skill package');
    }

    return { valid: errors.length === 0, errors };
};

export default {
    validateSkillPackage,
    quickValidateUpload
};
