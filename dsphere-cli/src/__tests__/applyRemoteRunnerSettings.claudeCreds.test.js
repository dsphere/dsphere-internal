const ORIGINAL_ENV = { ...process.env };
const envKeys = [
    'ANTHROPIC_API_KEY',
    'ANTHROPIC_AUTH_TOKEN',
    'ANTHROPIC_BASE_URL',
    'ANTHROPIC_MODEL'
];

const resetEnv = () => {
    for (const key of envKeys) delete process.env[key];
};

// Important: config.js reads pickEnv(...) at module load time to seed
// config.claudeApiKey / BaseUrl / Model with defaults. So we clear
// envKeys BEFORE the first import, then import config.js once. Each
// test toggles env AFTER import and resets config.claude* to the
// module-load-time baseline between tests.

for (const key of envKeys) delete process.env[key];

const { applyRemoteRunnerSettings, config } = await import('../config.js');

const BASELINE_API_KEY = config.claudeApiKey;     // '' when env clean
const BASELINE_BASE_URL = config.claudeBaseUrl;   // 'https://api.anthropic.com'
const BASELINE_MODEL = config.claudeModel;        // 'claude-opus-4-6'

beforeEach(() => {
    resetEnv();
    config.claudeApiKey = BASELINE_API_KEY;
    config.claudeBaseUrl = BASELINE_BASE_URL;
    config.claudeModel = BASELINE_MODEL;
});

afterAll(() => {
    for (const k of Object.keys(process.env)) delete process.env[k];
    Object.assign(process.env, ORIGINAL_ENV);
});

describe('applyRemoteRunnerSettings — claude credential fields', () => {
    test('no env, no payload → config keeps module-load baseline', () => {
        applyRemoteRunnerSettings({});
        expect(config.claudeApiKey).toBe(BASELINE_API_KEY);
        expect(config.claudeBaseUrl).toBe(BASELINE_BASE_URL);
        expect(config.claudeModel).toBe(BASELINE_MODEL);
    });

    test('no env, payload set → config takes payload', () => {
        applyRemoteRunnerSettings({
            claudeApiKey: 'sk-remote-1',
            claudeBaseUrl: 'https://gateway/anthropic',
            claudeModel: 'MiniMax-M2.7-highspeed'
        });
        expect(config.claudeApiKey).toBe('sk-remote-1');
        expect(config.claudeBaseUrl).toBe('https://gateway/anthropic');
        expect(config.claudeModel).toBe('MiniMax-M2.7-highspeed');
    });

    test('env set, no payload → config unchanged (env does not re-inject; module-load already did)', () => {
        process.env.ANTHROPIC_API_KEY = 'sk-env-key';
        process.env.ANTHROPIC_BASE_URL = 'https://env-gateway';
        process.env.ANTHROPIC_MODEL = 'env-model';

        applyRemoteRunnerSettings({});

        expect(config.claudeApiKey).toBe(BASELINE_API_KEY);
        expect(config.claudeBaseUrl).toBe(BASELINE_BASE_URL);
        expect(config.claudeModel).toBe(BASELINE_MODEL);
    });

    test('env set, payload also set → config unchanged (env wins over remote)', () => {
        process.env.ANTHROPIC_API_KEY = 'sk-env-key';
        process.env.ANTHROPIC_BASE_URL = 'https://env-gateway';
        process.env.ANTHROPIC_MODEL = 'env-model';

        applyRemoteRunnerSettings({
            claudeApiKey: 'sk-remote-1',
            claudeBaseUrl: 'https://gateway/anthropic',
            claudeModel: 'MiniMax-M2.7-highspeed'
        });

        expect(config.claudeApiKey).toBe(BASELINE_API_KEY);
        expect(config.claudeBaseUrl).toBe(BASELINE_BASE_URL);
        expect(config.claudeModel).toBe(BASELINE_MODEL);
    });

    test('ANTHROPIC_AUTH_TOKEN alone counts as env for apiKey', () => {
        process.env.ANTHROPIC_AUTH_TOKEN = 'sk-auth-token';

        applyRemoteRunnerSettings({
            claudeApiKey: 'sk-remote-should-be-ignored',
            claudeBaseUrl: 'https://gateway',
            claudeModel: 'm'
        });

        expect(config.claudeApiKey).toBe(BASELINE_API_KEY);
        expect(config.claudeBaseUrl).toBe('https://gateway');
        expect(config.claudeModel).toBe('m');
    });

    test('per-field independence: only ANTHROPIC_BASE_URL set → apiKey+model come from payload', () => {
        process.env.ANTHROPIC_BASE_URL = 'https://dev-gateway';

        applyRemoteRunnerSettings({
            claudeApiKey: 'sk-remote-1',
            claudeBaseUrl: 'https://remote-gateway',
            claudeModel: 'remote-model'
        });

        expect(config.claudeApiKey).toBe('sk-remote-1');
        expect(config.claudeBaseUrl).toBe(BASELINE_BASE_URL);
        expect(config.claudeModel).toBe('remote-model');
    });

    test('blank/whitespace env string is treated as unset', () => {
        process.env.ANTHROPIC_API_KEY = '   ';

        applyRemoteRunnerSettings({
            claudeApiKey: 'sk-remote-1',
            claudeBaseUrl: '',
            claudeModel: ''
        });

        // focuses on the whitespace-env path for apiKey; blank payload for
        // baseUrl/model is covered by the next test
        expect(config.claudeApiKey).toBe('sk-remote-1');
    });

    test('blank payload string is ignored (keeps baseline)', () => {
        applyRemoteRunnerSettings({
            claudeApiKey: '',
            claudeBaseUrl: '   ',
            claudeModel: null
        });
        expect(config.claudeApiKey).toBe(BASELINE_API_KEY);
        expect(config.claudeBaseUrl).toBe(BASELINE_BASE_URL);
        expect(config.claudeModel).toBe(BASELINE_MODEL);
    });
});
