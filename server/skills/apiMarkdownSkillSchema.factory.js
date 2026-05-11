import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TOOL_SCHEMA_KEYS = ['name', 'description', 'parameters', 'route', 'permissions', 'nonDelete', 'enabledForAi'];

function safeReadFile(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }
}

function toFingerprint(filePaths) {
  return filePaths
    .map((filePath) => {
      try {
        const stat = fs.statSync(filePath);
        return `${filePath}:${stat.mtimeMs}:${stat.size}`;
      } catch {
        return `${filePath}:missing`;
      }
    })
    .join('|');
}

function readMarkdownFiles(specDir) {
  try {
    if (!fs.existsSync(specDir)) {
      return [];
    }
    return fs
      .readdirSync(specDir)
      .filter((name) => name.toLowerCase().endsWith('.md'))
      .map((name) => path.join(specDir, name))
      .sort();
  } catch {
    return [];
  }
}

function pickToolschemaBlocks(markdownContent) {
  if (!markdownContent) return [];
  const blocks = [];
  const fenceRegex = /```json\s*([\s\S]*?)```/g;
  let match;
  while ((match = fenceRegex.exec(markdownContent)) !== null) {
    const rawJson = String(match[1] || '').trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson);
      if (!parsed || typeof parsed !== 'object') continue;
      const hasRequiredKeys = TOOL_SCHEMA_KEYS.every((key) => Object.prototype.hasOwnProperty.call(parsed, key));
      if (!hasRequiredKeys) continue;
      blocks.push(parsed);
    } catch {
      // Ignore malformed JSON blocks to keep loader fail-safe.
    }
  }
  return blocks;
}

function extractGuidanceFromIndex(markdownContent) {
  if (!markdownContent) return '';
  const sectionRegex = /## Planning Guidance\s*([\s\S]*?)(?:\n## |\n# |$)/i;
  const matched = markdownContent.match(sectionRegex);
  const body = String(matched?.[1] || '').trim();
  if (!body) return '';
  return body
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

function extractUsageGuidance(markdownContent) {
  if (!markdownContent) return '';
  const sectionRegex = /## Usage Guidance\s*([\s\S]*?)(?:\n## |\n# |$)/i;
  const matched = markdownContent.match(sectionRegex);
  const body = String(matched?.[1] || '').trim();
  if (!body) return '';
  return body
    .split('\n')
    .map((line) => line.trim().replace(/^[-*]\s*/, ''))
    .filter(Boolean)
    .join('; ');
}

/**
 * @param {{ specSubdir: string, namePrefix: string }} options - e.g. { specSubdir: 'tickets_api', namePrefix: 'tickets.' }
 */
export function createApiMarkdownSkillSchemaLoader(options) {
  const specSubdir = String(options?.specSubdir || '').trim();
  const namePrefix = String(options?.namePrefix || '').trim();
  if (!specSubdir) throw new Error('specSubdir is required');
  if (!namePrefix) throw new Error('namePrefix is required');

  const specDir = path.join(__dirname, 'specs', specSubdir);
  const indexFile = path.join(specDir, 'index.md');

  let cachedFingerprint = '';
  let cachedSchemas = {};
  let cachedGuidance = '';
  let cachedToolUsageHints = {};

  function refreshCacheIfNeeded() {
    const markdownFiles = readMarkdownFiles(specDir);
    const fingerprint = toFingerprint(markdownFiles);
    if (fingerprint && fingerprint === cachedFingerprint) {
      return;
    }

    const nextSchemas = {};
    let nextGuidance = '';
    const nextToolUsageHints = {};
    for (const filePath of markdownFiles) {
      const content = safeReadFile(filePath);
      if (!content) continue;
      if (filePath === indexFile) {
        nextGuidance = extractGuidanceFromIndex(content);
        continue;
      }
      const blocks = pickToolschemaBlocks(content);
      const usageHint = extractUsageGuidance(content);
      for (const block of blocks) {
        if (block.enabledForAi !== true) continue;
        if (block.nonDelete !== true) continue;
        if (!String(block.name || '').trim().startsWith(namePrefix)) continue;
        nextSchemas[block.name] = {
          description: String(block.description || '').trim(),
          parameters: block.parameters,
        };
        if (usageHint) {
          nextToolUsageHints[block.name] = usageHint;
        }
      }
    }

    cachedFingerprint = fingerprint;
    cachedSchemas = nextSchemas;
    cachedGuidance = nextGuidance;
    cachedToolUsageHints = nextToolUsageHints;
  }

  return {
    getMarkdownSkillSchemas() {
      refreshCacheIfNeeded();
      return { ...cachedSchemas };
    },
    getMarkdownPlanningGuidance() {
      refreshCacheIfNeeded();
      return cachedGuidance;
    },
    getMarkdownToolUsageHints() {
      refreshCacheIfNeeded();
      return { ...cachedToolUsageHints };
    },
    resetCacheForTests() {
      cachedFingerprint = '';
      cachedSchemas = {};
      cachedGuidance = '';
      cachedToolUsageHints = {};
    },
  };
}

export { TOOL_SCHEMA_KEYS };
