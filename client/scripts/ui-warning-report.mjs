import { ESLint } from 'eslint';
import stylelint from 'stylelint';
import path from 'node:path';

function getModuleName(filePath) {
  const normalized = filePath.replace(/\\/g, '/');
  const match = normalized.match(/\/components\/([^/]+)/);
  if (match?.[1]) {
    if (match[1].includes('.')) {
      return 'components-root';
    }
    return match[1];
  }
  if (normalized.includes('/styles/')) {
    return 'styles';
  }
  if (normalized.endsWith('/index.css') || normalized.endsWith('/App.tsx')) {
    return 'root';
  }
  return 'shared';
}

function ensureBucket(map, moduleName) {
  if (!map.has(moduleName)) {
    map.set(moduleName, {
      eslintWarnings: 0,
      eslintErrors: 0,
      styleWarnings: 0,
      styleErrors: 0,
    });
  }
  return map.get(moduleName);
}

function toRelativePath(filePath) {
  return filePath.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '').replace(/^.*\/client\//, 'client/');
}

function getUiElementName(filePath) {
  const normalized = filePath.replace(/\\/g, '/');
  const baseName = path.basename(normalized);
  return baseName || normalized;
}

function ensureElementBucket(map, key, moduleName, sourceType) {
  if (!map.has(key)) {
    map.set(key, {
      key,
      moduleName,
      sourceTypes: new Set([sourceType]),
      warnings: 0,
      errors: 0,
    });
  } else {
    map.get(key).sourceTypes.add(sourceType);
  }
  return map.get(key);
}

const moduleCounts = new Map();
const uiElementStyleCounts = new Map();

const eslint = new ESLint();
const eslintData = await eslint.lintFiles(['.']);

for (const fileResult of eslintData) {
  const moduleName = getModuleName(fileResult.filePath || '');
  const bucket = ensureBucket(moduleCounts, moduleName);
  const relativePath = toRelativePath(fileResult.filePath || '');
  const elementKey = `${getUiElementName(relativePath)} (${relativePath})`;
  for (const message of fileResult.messages || []) {
    if (message.severity === 2) {
      bucket.eslintErrors += 1;
    } else if (message.severity === 1) {
      bucket.eslintWarnings += 1;
    }

    const isStyleGuardRule =
      message.ruleId === 'no-restricted-syntax' &&
      (
        message.message?.includes('inline styles') ||
        message.message?.includes('raw <button>') ||
        message.message?.includes('raw <input>') ||
        message.message?.includes('raw <select>')
      );

    if (isStyleGuardRule) {
      const elementBucket = ensureElementBucket(
        uiElementStyleCounts,
        elementKey,
        moduleName,
        'eslint-style-guard'
      );
      if (message.severity === 2) {
        elementBucket.errors += 1;
      } else {
        elementBucket.warnings += 1;
      }
    }
  }
}

const stylelintRun = await stylelint.lint({
  files: '**/*.css',
  formatter: 'json',
});

const stylelintData = Array.isArray(stylelintRun.results)
  ? stylelintRun.results
  : JSON.parse(stylelintRun.report || '[]');

for (const fileResult of stylelintData) {
  const moduleName = getModuleName(fileResult.source || '');
  const bucket = ensureBucket(moduleCounts, moduleName);
  const relativePath = toRelativePath(fileResult.source || '');
  const elementKey = `${getUiElementName(relativePath)} (${relativePath})`;
  for (const warning of fileResult.warnings || []) {
    if (warning.severity === 'error') {
      bucket.styleErrors += 1;
    } else {
      bucket.styleWarnings += 1;
    }

    const elementBucket = ensureElementBucket(
      uiElementStyleCounts,
      elementKey,
      moduleName,
      'stylelint'
    );
    if (warning.severity === 'error') {
      elementBucket.errors += 1;
    } else {
      elementBucket.warnings += 1;
    }
  }
}

const rows = [...moduleCounts.entries()].map(([moduleName, counts]) => {
  const totalWarnings = counts.eslintWarnings + counts.styleWarnings;
  const totalErrors = counts.eslintErrors + counts.styleErrors;
  return {
    moduleName,
    ...counts,
    totalWarnings,
    totalErrors,
  };
});

rows.sort((a, b) => {
  if (b.totalWarnings !== a.totalWarnings) {
    return b.totalWarnings - a.totalWarnings;
  }
  if (b.totalErrors !== a.totalErrors) {
    return b.totalErrors - a.totalErrors;
  }
  return a.moduleName.localeCompare(b.moduleName);
});

const generatedAt = new Date().toISOString();

console.log('### UI Guard Warning Report');
console.log('');
console.log(`Generated at: ${generatedAt}`);
console.log('');
console.log('| Module | ESLint Warnings | Style Warnings | Total Warnings | ESLint Errors | Style Errors | Total Errors |');
console.log('|---|---:|---:|---:|---:|---:|---:|');

for (const row of rows) {
  console.log(
    `| ${row.moduleName} | ${row.eslintWarnings} | ${row.styleWarnings} | ${row.totalWarnings} | ${row.eslintErrors} | ${row.styleErrors} | ${row.totalErrors} |`
  );
}

const grandTotals = rows.reduce(
  (acc, row) => {
    acc.eslintWarnings += row.eslintWarnings;
    acc.styleWarnings += row.styleWarnings;
    acc.totalWarnings += row.totalWarnings;
    acc.eslintErrors += row.eslintErrors;
    acc.styleErrors += row.styleErrors;
    acc.totalErrors += row.totalErrors;
    return acc;
  },
  {
    eslintWarnings: 0,
    styleWarnings: 0,
    totalWarnings: 0,
    eslintErrors: 0,
    styleErrors: 0,
    totalErrors: 0,
  }
);

console.log('| **Total** | ' +
  `${grandTotals.eslintWarnings} | ${grandTotals.styleWarnings} | ${grandTotals.totalWarnings} | ` +
  `${grandTotals.eslintErrors} | ${grandTotals.styleErrors} | ${grandTotals.totalErrors} |`);

console.log('');
console.log('### UI Elements With Style Warnings/Errors');
console.log('');
console.log('| UI Element/File | Module | Style Warnings | Style Errors | Source |');
console.log('|---|---|---:|---:|---|');

const elementRows = [...uiElementStyleCounts.values()]
  .filter((row) => row.warnings > 0 || row.errors > 0)
  .sort((a, b) => {
    const aTotal = a.warnings + a.errors;
    const bTotal = b.warnings + b.errors;
    if (bTotal !== aTotal) return bTotal - aTotal;
    return a.key.localeCompare(b.key);
  });

if (elementRows.length === 0) {
  console.log('| _None_ | - | 0 | 0 | - |');
} else {
  for (const row of elementRows) {
    const source = [...row.sourceTypes].sort().join(', ');
    console.log(`| ${row.key} | ${row.moduleName} | ${row.warnings} | ${row.errors} | ${source} |`);
  }
}

console.log('');
console.log('Tip: paste this table into the Migration Backlog section and assign owners per module.');
