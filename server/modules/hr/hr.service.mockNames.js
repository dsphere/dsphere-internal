import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseImportsFromSource(src) {
  const regex = /import\s*\{([^}]+)\}\s*from\s*['"]\.\/hr\.service\.js['"]/gs;
  const names = [];
  let match = regex.exec(src);
  while (match) {
    names.push(
      ...match[1]
        .split(',')
        .map((s) => s.trim().split(/\s+/)[0])
        .filter(Boolean)
    );
    match = regex.exec(src);
  }
  return names;
}

function parseHrServiceImportsFromControllers() {
  const fileNames = fs.readdirSync(__dirname)
    .filter((name) => /^hr\.controller\..+\.js$/.test(name));
  const names = new Set();
  for (const fileName of fileNames) {
    const controllerPath = path.join(__dirname, fileName);
    const src = fs.readFileSync(controllerPath, 'utf8');
    parseImportsFromSource(src).forEach((name) => names.add(name));
  }
  if (names.size === 0) {
    throw new Error('[hr.service.mockNames] Could not find hr.service.js imports in split controller files');
  }
  return Array.from(names);
}

export const HR_SERVICE_MOCK_NAMES = parseHrServiceImportsFromControllers();
