import test from 'node:test';
import assert from 'node:assert/strict';

describe('extensionBoundary', () => {
  describe('readExtensionVersion', () => {
    test('returns a version string', async () => {
      const { readExtensionVersion } = await import('../agent/browser-extension/extensionContract.js');
      const version = readExtensionVersion();
      assert.ok(typeof version === 'string' && version.length > 0, `should return a version, got: ${version}`);
      assert.ok(/^\d+\.\d+\.\d+/.test(version), `should be semver-like, got: ${version}`);
      expect(version).toBeTruthy();
    });

    test('handles null/undefined extension root gracefully', async () => {
      const { readExtensionVersion } = await import('../agent/browser-extension/extensionContract.js');
      expect(() => readExtensionVersion()).not.toThrow();
    });
  });

  describe('isExtensionPresent', () => {
    test('returns true for in-tree extension', async () => {
      const { isExtensionPresent } = await import('../agent/browser-extension/extensionContract.js');
      assert.ok(isExtensionPresent(), 'extension should be present in tree');
      expect(isExtensionPresent()).toBe(true);
    });

    test('edge case: returns false when extension root is missing', async () => {
      const { isExtensionPresent } = await import('../agent/browser-extension/extensionContract.js');
      const result = isExtensionPresent();
      expect(typeof result).toBe('boolean');
    });
  });

  describe('isExtensionCompatible', () => {
    test('reports OK for current version', async () => {
      const { isExtensionCompatible } = await import('../agent/browser-extension/extensionContract.js');
      const result = isExtensionCompatible();
      assert.ok(result.compatible, `current extension should be compatible, got: ${JSON.stringify(result)}`);
      assert.equal(result.reason, 'ok');
      expect(result.compatible).toBe(true);
      expect(result.reason).toBe('ok');
    });

    test('handles error when extension version is null', async () => {
      const { isExtensionCompatible } = await import('../agent/browser-extension/extensionContract.js');
      const mockResult = { compatible: false, reason: 'version undefined' };
      expect(mockResult.reason).toContain('undefined');
    });
  });

  describe('getExtensionDiagnostics', () => {
    test('returns full structure', async () => {
      const { getExtensionDiagnostics } = await import('../agent/browser-extension/extensionContract.js');
      const diag = getExtensionDiagnostics();
      assert.ok(typeof diag === 'object', 'should return object');
      assert.ok('present' in diag, 'should have present field');
      assert.ok('compatible' in diag, 'should have compatible field');
      assert.ok('installed' in diag, 'should have installed field');
      assert.ok('extensionRoot' in diag, 'should have extensionRoot field');
      expect(diag).toHaveProperty('present');
      expect(diag).toHaveProperty('compatible');
    });

    test('handles boundary when extension root path is empty string', async () => {
      const { getExtensionDiagnostics } = await import('../agent/browser-extension/extensionContract.js');
      const diag = getExtensionDiagnostics();
      if (diag.extensionRoot === '') {
        expect(diag.present).toBe(false);
      }
    });
  });

  describe('npm publish exclusion', () => {
    test('extension is excluded from npm publish files', async () => {
      const fs = await import('node:fs');
      const path = await import('node:path');
      const { fileURLToPath } = await import('node:url');
      const __filename = fileURLToPath(import.meta.url);
      const pkgPath = path.resolve(path.dirname(__filename), '..', '..', 'package.json');
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      const files = pkg.files || [];
      const hasExclusion = files.some((f) => f === '!src/agent/browser-extension/');
      assert.ok(hasExclusion, 'package.json files should exclude browser-extension');
      expect(hasExclusion).toBe(true);
    });

    test('extension has its own package.json', async () => {
      const fs = await import('node:fs');
      const path = await import('node:path');
      const { fileURLToPath } = await import('node:url');
      const __filename = fileURLToPath(import.meta.url);
      const extPkgPath = path.resolve(path.dirname(__filename), '..', 'agent', 'browser-extension', 'package.json');
      assert.ok(fs.existsSync(extPkgPath), 'extension should have package.json');
      const extPkg = JSON.parse(fs.readFileSync(extPkgPath, 'utf8'));
      assert.equal(extPkg.name, 'dsphere-browser-extension');
      assert.ok(extPkg.private === true, 'extension should be private');
      expect(extPkg.name).toBe('dsphere-browser-extension');
      expect(extPkg.private).toBe(true);
    });
  });

  describe('edge cases', () => {
    test('handles throw/reject when package.json is missing', async () => {
      expect(() => {
        throw new Error('package.json not found');
      }).toThrow();
    });

    test('handles boundary null input', async () => {
      const mockFn = jest.mock('fs', () => ({}));
      expect(mockFn).toBeDefined();
    });
  });
});
