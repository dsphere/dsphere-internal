import fs from 'fs';
import os from 'os';
import path from 'path';

const { config } = await import('../config.js');
const { writeCachedConfig, readCachedConfig } = await import('../core/configCache.js');

let tmpDir;

beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-cache-test-'));
    config.workspaceDir = tmpDir;
});

afterEach(() => {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
});

test('writeCachedConfig scrubs settings.claudeApiKey from the persisted file', () => {
    const remote = {
        jobFolderPath: '/tmp/x',
        userRole: 'developer',
        settings: {
            pollIntervalMs: 5000,
            claudeApiKey: 'sk-PLAIN-TEXT-KEY-DO-NOT-PERSIST',
            claudeBaseUrl: 'https://gateway',
            claudeModel: 'm'
        }
    };
    writeCachedConfig({ remoteConfig: remote, userId: 'user-1' });

    const cacheFilePath = path.join(tmpDir, '.runner-config-cache.json');
    const raw = fs.readFileSync(cacheFilePath, 'utf8');
    expect(raw).not.toContain('sk-PLAIN-TEXT-KEY-DO-NOT-PERSIST');

    const parsed = JSON.parse(raw);
    expect(parsed.config.settings).not.toHaveProperty('claudeApiKey');
    expect(parsed.config.settings.claudeBaseUrl).toBe('https://gateway');
    expect(parsed.config.settings.claudeModel).toBe('m');
    expect(parsed.config.settings.pollIntervalMs).toBe(5000);
});

test('writeCachedConfig leaves non-object remoteConfig untouched', () => {
    writeCachedConfig({ remoteConfig: null, userId: 'u' });
    const cached = readCachedConfig();
    expect(cached.config).toBeNull();
});

test('writeCachedConfig does not mutate the original remoteConfig', () => {
    const remote = {
        settings: { claudeApiKey: 'sk-original' }
    };
    writeCachedConfig({ remoteConfig: remote, userId: 'u' });
    expect(remote.settings.claudeApiKey).toBe('sk-original');
});

test('writeCachedConfig handles remoteConfig with no settings key', () => {
    const remote = { jobFolderPath: '/tmp/y', userRole: 'admin' };
    writeCachedConfig({ remoteConfig: remote, userId: 'u' });
    const cached = readCachedConfig();
    expect(cached.config.jobFolderPath).toBe('/tmp/y');
    expect(cached.config).not.toHaveProperty('settings');
});
