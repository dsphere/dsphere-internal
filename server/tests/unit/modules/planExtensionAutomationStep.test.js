import { jest, describe, test, expect, beforeEach } from '@jest/globals';
import { __plannerDomCacheTestOnly } from '../../../modules/dsphere_cli/extension/dspherecli.plannerDomCache.js';
import { __plannerTerminalTabularTestOnly } from '../../../modules/dsphere_cli/extension/dspherecli.plannerTerminalTabular.js';

/** Minimal valid planner JSON */
const plannerJson = '{"done":false,"reason":"unit_test","nextAction":{"type":"wait","seconds":1}}';

const callAiModelMock = jest.fn().mockResolvedValue(plannerJson);

const getAllActiveAiModelsMock = jest.fn().mockResolvedValue([
    {
        id: 1,
        provider: 'openai',
        apiKey: 'test-key',
        modelName: 'gpt-4o',
        baseURL: 'https://api.openai.com',
        isActive: true
    }
]);

const getAiModelForModuleMock = jest.fn().mockImplementation(async (_moduleKey, fallback) => {
    if (typeof fallback !== 'function') {
        throw new Error('getAiModelForModule: expected fallback');
    }
    const model = await fallback();
    return { model, fromAssignment: false };
});
const getActiveAiModelMock = jest.fn().mockResolvedValue({
    id: 1,
    provider: 'openai',
    apiKey: 'test-key',
    modelName: 'gpt-4o',
    baseURL: 'https://api.openai.com',
    isActive: true
});

jest.unstable_mockModule('../../../utils/aiModelHelper.js', () => ({
    callAiModel: callAiModelMock,
    callAiModelStream: jest.fn(),
    getAllActiveAiModels: getAllActiveAiModelsMock,
    getAiModelForModule: getAiModelForModuleMock,
    getActiveAiModel: getActiveAiModelMock,
    getActiveConfigForProviderModel: jest.fn(),
    getModuleAssignment: jest.fn(),
    pickEndpoint: jest.fn(),
    resolveAiModelTenantId: jest.fn().mockResolvedValue('tenant-test-1'),
    getTenantAiModeAndPlatformIds: jest.fn().mockResolvedValue({ usePlatform: false, platformIds: [] }),
    fetchEnabledPlatformAiModelRows: jest.fn().mockResolvedValue([]),
    getModuleAssignmentRawValue: jest.fn().mockResolvedValue(''),
    parseModuleAssignmentStoredValue: jest.fn((value) => {
        const v = String(value || '').trim();
        return v ? { kind: 'invalid' } : { kind: 'empty' };
    })
}));

/** `dspherecli.service` imports qa helpers; loading real `qa.service` pulls more `aiModelHelper` exports. */
jest.unstable_mockModule('../../../modules/qa/qa.service.js', () => ({
    getTestCaseById: jest.fn(),
    getTestRunById: jest.fn()
}));

jest.unstable_mockModule('../../../modules/dsphere_cli/extension/browserWorkflowRecording.service.js', () => ({
    buildExtensionPlannerContext: jest.fn().mockResolvedValue(null)
}));

jest.unstable_mockModule('../../../db.js', () => ({
    default: { query: jest.fn().mockResolvedValue([[]]) }
}));

const { planExtensionAutomationStep } = await import('../../../modules/dsphere_cli/http/dspherecli.service.js');

describe('planExtensionAutomationStep (extension web task planner)', () => {
    beforeEach(() => {
        __plannerDomCacheTestOnly.reset();
        __plannerTerminalTabularTestOnly.reset();
        jest.clearAllMocks();
        callAiModelMock.mockResolvedValue(plannerJson);
        getAiModelForModuleMock.mockImplementation(async (_moduleKey, fallback) => {
            const model = await fallback();
            return { model, fromAssignment: false };
        });
        getAllActiveAiModelsMock.mockResolvedValue([
            {
                id: 1,
                provider: 'openai',
                apiKey: 'test-key',
                modelName: 'gpt-4o',
                baseURL: 'https://api.openai.com',
                isActive: true
            }
        ]);
    });

    test('forwards screenshot to the model as image_url when useVision and imageInput.dataBase64 are set', async () => {
        const tinyPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

        const result = await planExtensionAutomationStep({
            goal: 'find exhibitors',
            useVision: true,
            imageInput: { dataBase64: tinyPng, mimeType: 'image/png' },
            pageContext: {
                url: 'https://example.com/dir',
                title: 'Directory',
                domHtml: '<html><body><div>Exhibitor A</div></body></html>'
            },
            history: [],
            skipPlannerMemory: true
        });

        expect(result.planningMode).toBe('vision');
        expect(callAiModelMock).toHaveBeenCalledTimes(1);
        const [, messages] = callAiModelMock.mock.calls[0];
        expect(Array.isArray(messages)).toBe(true);
        const userMsg = messages.find((m) => m && m.role === 'user');
        expect(userMsg).toBeTruthy();
        expect(Array.isArray(userMsg.content)).toBe(true);

        const textPart = userMsg.content.find((c) => c && c.type === 'text');
        const imagePart = userMsg.content.find((c) => c && c.type === 'image_url');
        expect(textPart?.text).toBeTruthy();
        expect(JSON.parse(textPart.text).pageContext.domHtml).toContain('Exhibitor A');

        expect(imagePart?.image_url?.url).toBe(`data:image/png;base64,${tinyPng}`);
    });

    test('uses text-only user message (no image_url) when useVision is true but screenshot bytes are empty', async () => {
        const result = await planExtensionAutomationStep({
            goal: 'find exhibitors',
            useVision: true,
            imageInput: { dataBase64: '', mimeType: 'image/png' },
            pageContext: { url: 'https://example.com/', title: 'T' },
            skipPlannerMemory: true
        });

        expect(result.planningMode).toBe('text');
        expect(callAiModelMock).toHaveBeenCalledTimes(1);
        const [, messages] = callAiModelMock.mock.calls[0];
        const userMsg = messages.find((m) => m && m.role === 'user');
        expect(typeof userMsg.content).toBe('string');
        expect(userMsg.content).toContain('pageContext');
        expect(userMsg.content).not.toContain('image_url');
    });

    test('uses text-only path when useVision is false even if image bytes exist', async () => {
        await planExtensionAutomationStep({
            goal: 'find exhibitors',
            useVision: false,
            imageInput: { dataBase64: 'YWJj', mimeType: 'image/png' },
            pageContext: { url: 'https://example.com/', title: 'T' },
            skipPlannerMemory: true
        });

        const [, messages] = callAiModelMock.mock.calls[0];
        const userMsg = messages.find((m) => m && m.role === 'user');
        expect(typeof userMsg.content).toBe('string');
    });

    test('modelDomExtraction: parses extractor_script action', async () => {
        callAiModelMock.mockResolvedValue(JSON.stringify({
            done: false,
            reason: 'extract',
            nextAction: {
                type: 'extractor_script',
                extractorScript: 'return { columns: [\"Name\", \"City\"], rows: [[\"Acme\", \"Paris\"]] };'
            }
        }));

        const result = await planExtensionAutomationStep({
            goal: 'export list',
            useVision: false,
            modelDomExtraction: true,
            pageContext: { url: 'https://example.com/', domHtml: '<div>Acme</div>' },
            skipPlannerMemory: true
        });

        expect(result.nextAction.type).toBe('extractor_script');
        expect(String(result.nextAction.extractorScript || '')).toContain('columns');
        const [, messages] = callAiModelMock.mock.calls[0];
        const sys = String(messages.find((m) => m.role === 'system')?.content || '');
        expect(sys).toContain('extractor_script');
        expect(sys).toContain('modelDomExtraction');
    });

    test('adds stuckHint when last three history steps repeat the same action fingerprint', async () => {
        const scrollAction = { type: 'scroll', selector: '', text: '', key: '', direction: 'down', amount: 500 };
        const history = [
            { step: 1, action: { ...scrollAction }, observation: 'ok' },
            { step: 2, action: { ...scrollAction }, observation: 'ok' },
            { step: 3, action: { ...scrollAction }, observation: 'ok' }
        ];
        await planExtensionAutomationStep({
            goal: 'export exhibitors',
            useVision: false,
            pageContext: { url: 'https://example.com/', title: 'Dir' },
            history,
            skipPlannerMemory: true,
            modelDomExtraction: true
        });
        const [, messages] = callAiModelMock.mock.calls[0];
        const userMsg = messages.find((m) => m && m.role === 'user');
        const raw = typeof userMsg.content === 'string'
            ? userMsg.content
            : userMsg.content.find((c) => c.type === 'text')?.text;
        const parsed = JSON.parse(raw);
        expect(parsed.stuckHint).toBeTruthy();
        expect(String(parsed.stuckHint)).toContain('CRITICAL');
        expect(String(parsed.stuckHint)).toContain('extractor_script');
    });

    test('user JSON places history before pageContext for logging and model order', async () => {
        await planExtensionAutomationStep({
            goal: 'export rows',
            useVision: false,
            pageContext: { url: 'https://example.com/', domHtml: '<div id="listing">a</div>' },
            history: [{ step: 1, action: { type: 'scroll', direction: 'down' }, observation: 'ok' }],
            skipPlannerMemory: true
        });
        const [, messages] = callAiModelMock.mock.calls[0];
        const userMsg = messages.find((m) => m && m.role === 'user');
        const raw = typeof userMsg.content === 'string'
            ? userMsg.content
            : userMsg.content.find((c) => c.type === 'text')?.text;
        const iHist = raw.indexOf('"history"');
        const iPage = raw.indexOf('"pageContext"');
        expect(iHist).toBeGreaterThan(-1);
        expect(iPage).toBeGreaterThan(-1);
        expect(iHist).toBeLessThan(iPage);
    });

    test('modelDomExtraction: coerces extract_table planner output to wait', async () => {
        callAiModelMock.mockResolvedValue(JSON.stringify({
            done: false,
            nextAction: { type: 'extract_table', tableSelector: 'table', rowSelector: 'tr', columns: [] }
        }));

        const result = await planExtensionAutomationStep({
            goal: 'export',
            modelDomExtraction: true,
            pageContext: { url: 'https://example.com/' },
            skipPlannerMemory: true
        });
        expect(result.nextAction.type).toBe('wait');
    });

    test('modelDomExtraction: parses extractor_script after thinking-fence prose', async () => {
        const payload = {
            done: false,
            reason: 'extract',
            nextAction: {
                type: 'extractor_script',
                extractorScript: 'return { columns: [\"Name\"], rows: [[\"Acme\"]] };'
            }
        };
        callAiModelMock.mockResolvedValue(
            'Preamble with brace { "noise": true } still incomplete\n`</think>`\n' + JSON.stringify(payload)
        );

        const result = await planExtensionAutomationStep({
            goal: 'export list',
            useVision: false,
            modelDomExtraction: true,
            pageContext: { url: 'https://example.com/', domHtml: '<div/>' },
            skipPlannerMemory: true
        });

        expect(result.nextAction.type).toBe('extractor_script');
        expect(String(result.nextAction.extractorScript || '')).toContain('Acme');
    });

    test('modelDomExtraction: parses extractor_script JSON after `</think>` close tag (no backticks)', async () => {
        const payload = {
            done: false,
            reason: 'extract',
            nextAction: {
                type: 'extractor_script',
                extractorScript: 'return { columns: [\"Name\"], rows: [[\"Beta\"]] };'
            }
        };
        callAiModelMock.mockResolvedValue(
            `Preamble thinking prose here\n</think>\n${JSON.stringify(payload)}`
        );

        const result = await planExtensionAutomationStep({
            goal: 'export list',
            useVision: false,
            modelDomExtraction: true,
            pageContext: { url: 'https://example.com/', domHtml: '<div/>' },
            skipPlannerMemory: true
        });

        expect(result.nextAction.type).toBe('extractor_script');
        expect(String(result.nextAction.extractorScript || '')).toContain('Beta');
    });

    test('modelDomExtraction: finish with columns and rows coerces to emit_extracted_data (CSV wire)', async () => {
        callAiModelMock.mockResolvedValue(JSON.stringify({
            done: true,
            reason: 'Extracted all rows.',
            nextAction: {
                type: 'finish',
                columns: ['Exhibitor Name', 'Email'],
                rows: [['Acme Co', 'a@ex.com']]
            }
        }));

        const result = await planExtensionAutomationStep({
            goal: 'export csv',
            useVision: false,
            modelDomExtraction: true,
            pageContext: { url: 'https://example.com/', domHtml: '<div/>' },
            skipPlannerMemory: true
        });

        expect(result.nextAction.type).toBe('emit_extracted_data');
        expect(result.nextAction.rows).toEqual([['Acme Co', 'a@ex.com']]);
        expect(result.done).toBe(true);
    });

    test('modelDomExtraction: finish with extractorScript coerces to extractor_script (CSV wire)', async () => {
        callAiModelMock.mockResolvedValue(JSON.stringify({
            done: true,
            reason: 'Extracted all rows.',
            nextAction: {
                type: 'finish',
                extractorScript: 'return { columns: ["Name"], rows: [["Acme"]] };'
            }
        }));

        const result = await planExtensionAutomationStep({
            goal: 'export csv',
            useVision: false,
            modelDomExtraction: true,
            pageContext: { url: 'https://example.com/', domHtml: '<div/>' },
            skipPlannerMemory: true
        });

        expect(result.nextAction.type).toBe('extractor_script');
        expect(String(result.nextAction.extractorScript || '')).toContain('columns');
        expect(result.done).toBe(true);
    });

    test('modelDomExtraction: emit_extracted_data accepts rows as array of objects (header keys)', async () => {
        callAiModelMock.mockResolvedValue(JSON.stringify({
            done: true,
            reason: 'Successfully extracted exhibitors.',
            nextAction: {
                type: 'emit_extracted_data',
                columns: ['Name', 'Email'],
                rows: [
                    { Name: 'Acme Co', Email: 'a@ex.com' },
                    { Name: 'Beta Ltd', Email: 'b@ex.com' }
                ]
            }
        }));

        const result = await planExtensionAutomationStep({
            goal: 'export csv',
            useVision: false,
            modelDomExtraction: true,
            pageContext: { url: 'https://example.com/', domHtml: '<div/>' },
            skipPlannerMemory: true
        });

        expect(result.nextAction.type).toBe('emit_extracted_data');
        expect(result.nextAction.columns).toEqual(['Name', 'Email']);
        expect(result.nextAction.rows).toEqual([
            ['Acme Co', 'a@ex.com'],
            ['Beta Ltd', 'b@ex.com']
        ]);
        expect(result.done).toBe(true);
    });

    test('vision: uses module-assigned planner model', async () => {
        const tinyPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
        getAllActiveAiModelsMock.mockResolvedValue([
            {
                id: 1,
                provider: 'anthropic',
                apiKey: 'k',
                modelName: 'claude-3',
                baseURL: 'https://x',
                isActive: true
            },
            {
                id: 42,
                provider: 'openai',
                apiKey: 'test-key',
                modelName: 'extension-assigned-planner',
                baseURL: 'https://api.openai.com',
                isActive: true
            }
        ]);
        getAiModelForModuleMock.mockImplementation(async (moduleKey) => {
            if (moduleKey === 'dsphere_cli_extension_plan_step') {
                return {
                    model: {
                        id: 42,
                        provider: 'openai',
                        apiKey: 'test-key',
                        modelName: 'extension-assigned-planner',
                        baseURL: 'https://api.openai.com'
                    },
                    fromAssignment: true
                };
            }
            throw new Error('unexpected module ' + moduleKey);
        });

        await planExtensionAutomationStep({
            goal: 'find exhibitors',
            useVision: true,
            imageInput: { dataBase64: tinyPng, mimeType: 'image/png' },
            pageContext: { url: 'https://example.com/', title: 'T' },
            skipPlannerMemory: true
        });

        expect(callAiModelMock).toHaveBeenCalledTimes(1);
        const [aiModel] = callAiModelMock.mock.calls[0];
        expect(aiModel.modelName).toBe('extension-assigned-planner');
    });

    test('vision: keeps module-assigned planner model when set', async () => {
        const tinyPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
        getAllActiveAiModelsMock.mockResolvedValue([
            {
                id: 2,
                provider: 'anthropic',
                apiKey: 'k',
                modelName: 'claude-vision',
                baseURL: 'https://x',
                isActive: true
            },
            {
                id: 10,
                provider: 'openai',
                apiKey: 'k',
                modelName: 'gpt-4o-mini',
                baseURL: 'https://api.openai.com',
                isActive: true
            },
            {
                id: 11,
                provider: 'openai',
                apiKey: 'k',
                modelName: 'gpt-4o',
                baseURL: 'https://api.openai.com',
                isActive: true
            }
        ]);
        getAiModelForModuleMock.mockImplementation(async (moduleKey) => {
            if (moduleKey === 'dsphere_cli_extension_plan_step') {
                return {
                    model: {
                        id: 10,
                        provider: 'openai',
                        apiKey: 'k',
                        modelName: 'gpt-4o-mini',
                        baseURL: 'https://api.openai.com'
                    },
                    fromAssignment: true
                };
            }
            throw new Error('unexpected module ' + moduleKey);
        });

        await planExtensionAutomationStep({
            goal: 'find exhibitors',
            useVision: true,
            imageInput: { dataBase64: tinyPng, mimeType: 'image/png' },
            pageContext: { url: 'https://example.com/', title: 'T' },
            skipPlannerMemory: true
        });

        const [aiModel] = callAiModelMock.mock.calls[0];
        expect(aiModel.modelName).toBe('gpt-4o-mini');
        expect(aiModel.provider).toBe('openai');
    });

    test('reuse_server with empty cache returns miss without calling the model', async () => {
        callAiModelMock.mockClear();
        const out = await planExtensionAutomationStep({
            goal: 'find exhibitors',
            bridgeTaskSessionId: 'br-task-1',
            plannerDomSupply: 'reuse_server',
            pageContext: { url: 'https://example.com/dir', title: 'Directory' },
            history: [],
            skipPlannerMemory: true
        });
        expect(callAiModelMock).not.toHaveBeenCalled();
        expect(out.domCache?.status).toBe('miss');
        expect(out.nextAction?.type).toBe('wait');
    });

    test('reuse_server merges cached domHtml when URL matches bridge task session', async () => {
        const tid = 'br-task-dom-cache-2';
        callAiModelMock.mockResolvedValueOnce(plannerJson);
        await planExtensionAutomationStep({
            goal: 'find exhibitors',
            bridgeTaskSessionId: tid,
            plannerDomSupply: 'full',
            pageContext: {
                url: 'https://example.com/dir',
                title: 'Directory',
                domHtml: '<html><body><div>Exhibitor A</div></body></html>'
            },
            history: [],
            skipPlannerMemory: true
        });
        expect(callAiModelMock).toHaveBeenCalledTimes(1);

        callAiModelMock.mockResolvedValueOnce(plannerJson);
        await planExtensionAutomationStep({
            goal: 'find exhibitors',
            bridgeTaskSessionId: tid,
            plannerDomSupply: 'reuse_server',
            pageContext: { url: 'https://example.com/dir', title: 'Directory' },
            history: [],
            skipPlannerMemory: true
        });
        expect(callAiModelMock).toHaveBeenCalledTimes(2);
        const [, messages2] = callAiModelMock.mock.calls[1];
        const userMsg = messages2.find((m) => m && m.role === 'user');
        const raw = Array.isArray(userMsg?.content)
            ? userMsg.content.find((c) => c && c.type === 'text')?.text
            : userMsg?.content;
        const parsed = JSON.parse(String(raw || '{}'));
        expect(parsed.pageContext.domHtml).toContain('Exhibitor A');
        expect(parsed.pageContext.domSnapshotMeta.domCacheHit).toBe(true);
        expect(__plannerDomCacheTestOnly.size()).toBe(1);
    });

    test('emit_extracted_data with bridgeTaskSessionId stores tabular server-side and omits wire rows', async () => {
        callAiModelMock.mockResolvedValueOnce(JSON.stringify({
            done: true,
            reason: 'exported',
            nextAction: {
                type: 'emit_extracted_data',
                columns: ['Name'],
                rows: [['Acme']]
            }
        }));
        const tid = 'bridge-terminal-tab-1';
        const out = await planExtensionAutomationStep({
            goal: 'list',
            modelDomExtraction: true,
            bridgeTaskSessionId: tid,
            pageContext: { url: 'https://example.com/dir', domHtml: '<p>Acme</p>' },
            history: [],
            skipPlannerMemory: true
        });
        expect(out.plannerTerminalTabular?.stored).toBe(true);
        expect(out.nextAction?.rows).toBeUndefined();
        expect(out.nextAction?.columns).toEqual(['Name']);
        const blob = __plannerTerminalTabularTestOnly.peek(tid);
        expect(blob?.rows).toEqual([['Acme']]);
    });

    test('deterministic block extract returns emit_extracted_data without full planner JSON when gates pass', async () => {
        callAiModelMock
            .mockResolvedValueOnce(JSON.stringify({ row: { title: 'Alpha', detail: 'd1', url: '' } }))
            .mockResolvedValueOnce(JSON.stringify({ row: { title: 'Beta', detail: 'd2', url: '' } }));
        const out = await planExtensionAutomationStep({
            goal: 'export listing',
            modelDomExtraction: true,
            automationMode: 'dom_ready_extraction',
            domDatasetReady: true,
            deterministicExtraction: true,
            useVision: false,
            pageContext: {
                url: 'https://example.com/list',
                title: 'L',
                domHtml: '<html><body><p>x</p></body></html>',
                domHtmlSegments: [
                    '<section><h2>Item A</h2><p>text a</p></section>',
                    '<section><h2>Beta</h2><p>text b</p></section>'
                ]
            },
            history: [],
            skipPlannerMemory: true
        });
        expect(out.deterministicExtract).toBe(true);
        expect(out.resolvedAutomationMode).toBe('dom_ready_extraction');
        expect(out.nextAction?.type).toBe('emit_extracted_data');
        expect(out.done).toBe(true);
        expect(out.nextAction?.columns).toEqual(['title', 'detail', 'url']);
        expect(Array.isArray(out.nextAction?.rows)).toBe(true);
        expect(out.nextAction.rows).toHaveLength(2);
        expect(out.nextAction.rows[0][0]).toBe('Alpha');
        expect(out.nextAction.rows[1][0]).toBe('Beta');
        expect(String(out.clientPrompt || '')).toContain('deterministic');
    });

    test('modelDomExtraction caps LLM-ready text and omits raw domHtml in planner payload', async () => {
        const prev = process.env.DSPHERE_EXTENSION_PLANNER_MODEL_DOM_MAX_UTF8_BYTES;
        process.env.DSPHERE_EXTENSION_PLANNER_MODEL_DOM_MAX_UTF8_BYTES = '9000';
        try {
            const filler = 'y'.repeat(60_000);
            const domHtml = `<div class="hit">${filler}</div>`;
            const domLlmMarkdownText = `# Listing\n\n${filler}`;
            callAiModelMock.mockResolvedValueOnce(plannerJson);
            await planExtensionAutomationStep({
                goal: 'export csv',
                useVision: false,
                modelDomExtraction: true,
                pageContext: {
                    url: 'https://example.com/list',
                    title: 'L',
                    domHtml,
                    domLlmMarkdownText
                },
                history: [],
                skipPlannerMemory: true
            });
            const [, messages] = callAiModelMock.mock.calls[0];
            const userMsg = messages.find((m) => m && m.role === 'user');
            const raw = typeof userMsg.content === 'string'
                ? userMsg.content
                : userMsg.content.find((c) => c.type === 'text')?.text;
            const parsed = JSON.parse(raw);
            expect(parsed.pageContext.plannerDomModelTruncated).toBe(true);
            expect(parsed.pageContext.plannerDomModelSupplyNote).toMatch(/LLM-ready|raw domHtml is omitted/i);
            expect(parsed.pageContext.domHtml).toBeUndefined();
            expect(Buffer.byteLength(parsed.pageContext.domLlmMarkdownText, 'utf8')).toBeLessThanOrEqual(9500);
            expect(parsed.pageContext.domLlmMarkdownText.length).toBeLessThan(domLlmMarkdownText.length);
        } finally {
            if (prev === undefined) delete process.env.DSPHERE_EXTENSION_PLANNER_MODEL_DOM_MAX_UTF8_BYTES;
            else process.env.DSPHERE_EXTENSION_PLANNER_MODEL_DOM_MAX_UTF8_BYTES = prev;
        }
    });

    test('handles empty goal string', async () => {
        const result = await planExtensionAutomationStep({
            goal: '',
            useVision: false,
            pageContext: { url: 'https://example.com/', title: 'T' },
            skipPlannerMemory: true
        });
        expect(result).toBeDefined();
    });

    test('handles null pageContext gracefully', async () => {
        const result = await planExtensionAutomationStep({
            goal: 'test goal',
            useVision: false,
            pageContext: null,
            skipPlannerMemory: true
        });
        expect(result).toBeDefined();
    });
});
