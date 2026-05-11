import { jest } from '@jest/globals';

const mockDb = {
    query: jest.fn()
};

const mockEncryption = {
    decryptApiKey: jest.fn()
};

const mockCreate = jest.fn();
const mockOpenAI = jest.fn(() => ({
    chat: {
        completions: {
            create: mockCreate
        }
    }
}));

jest.unstable_mockModule('../../../db.js', () => ({
    default: mockDb
}));

jest.unstable_mockModule('../../../utils/apiKeyEncryption.js', () => mockEncryption);


jest.unstable_mockModule('openai', () => ({
    default: mockOpenAI
}));

const { 
    getActiveAiModel, 
    getInvoiceTextParsingModel,
    getInvoiceImageParsingModel,
    getInvoiceParsingModel, 
    callAiModel, 
    callAiModelWithTools,
    callAiModelForJson,
    getAllActiveAiModels,
    hasActiveAiModel,
    parseModuleAssignmentStoredValue,
    formatAiProviderConnectionError
} = await import('../../../utils/aiModelHelper.js');

describe('AI Model Helper', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('formatAiProviderConnectionError', () => {
        test('detects ENOTFOUND with hostname in cause chain', () => {
            const inner = new Error('getaddrinfo failed');
            inner.code = 'ENOTFOUND';
            inner.hostname = 'api.deepseek.com';
            const outer = new Error('fetch failed');
            outer.cause = inner;
            const msg = formatAiProviderConnectionError(outer);
            expect(msg).toContain('api.deepseek.com');
            expect(msg).toContain('DNS');
        });
        test('returns null for unrelated errors', () => {
            expect(formatAiProviderConnectionError(new Error('401'))).toBeNull();
        });
    });

    describe('parseModuleAssignmentStoredValue', () => {
        test('parses ai provider::model', () => {
            expect(parseModuleAssignmentStoredValue('openai::gpt-4o')).toEqual({
                kind: 'ai',
                provider: 'openai',
                modelName: 'gpt-4o'
            });
        });
        test('parses vibe::uuid', () => {
            const id = '550e8400-e29b-41d4-a716-446655440000';
            expect(parseModuleAssignmentStoredValue(`vibe::${id}`)).toEqual({
                kind: 'vibe',
                ruleId: id
            });
        });
        test('parses codeagent::uuid', () => {
            const id = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';
            expect(parseModuleAssignmentStoredValue(`codeagent::${id}`)).toEqual({
                kind: 'codeagent',
                agentId: id
            });
        });
        test('empty string', () => {
            expect(parseModuleAssignmentStoredValue('')).toEqual({ kind: 'empty' });
        });
        test('invalid without separator', () => {
            expect(parseModuleAssignmentStoredValue('noseparator')).toEqual({ kind: 'invalid' });
        });
    });

    describe('getActiveAiModel', () => {
        test('should return decrypted model config when found', async () => {
            const mockRows = [{
                id: 1,
                provider: 'DeepSeek',
                api_key: 'encrypted_key',
                model_name: 'deepseek-chat',
                base_url: 'https://api.deepseek.com',
                updated_at: new Date().toISOString()
            }];
            mockDb.query.mockResolvedValue([mockRows]);
            mockEncryption.decryptApiKey.mockResolvedValue('decrypted_key');

            const result = await getActiveAiModel('test', 'test-tenant');

            expect(result).toEqual(expect.objectContaining({
                provider: 'deepseek',
                apiKey: 'decrypted_key',
                modelName: 'deepseek-chat',
                baseURL: 'https://api.deepseek.com'
            }));
        });

        test('should throw error if no model found', async () => {
            mockDb.query.mockResolvedValue([[]]);

            await expect(getActiveAiModel('test', 'test-tenant')).rejects.toThrow('No active AI model found');
        });

        test('should throw error if decryption fails', async () => {
             const mockRows = [{
                provider: 'DeepSeek',
                api_key: 'encrypted_key'
            }];
            mockDb.query.mockResolvedValue([mockRows]);
            mockEncryption.decryptApiKey.mockResolvedValue(null);

            await expect(getActiveAiModel('test', 'test-tenant')).rejects.toThrow('Failed to decrypt AI model API key');
        });
    });

    describe('invoice parsing model resolution', () => {
        test('should resolve text model from first active when module assignments empty', async () => {
            // ai_module_model.invoice_text_parse (empty)
            mockDb.query.mockResolvedValueOnce([[]]);
            // ai_module_model.invoice_parse (empty)
            mockDb.query.mockResolvedValueOnce([[]]);
            // getActiveAiModel (legacy invoice fallback is first active only)
            mockDb.query.mockResolvedValueOnce([[{
                provider: 'DeepSeek',
                api_key: 'encrypted_key',
                model_name: 'deepseek-chat',
                base_url: 'url'
            }]]);
            mockEncryption.decryptApiKey.mockResolvedValue('decrypted_key');

            const result = await getInvoiceTextParsingModel('test-tenant');

            expect(result.provider).toBeTruthy();
            expect(result).toBeTruthy();
        });

        test('should fallback to active model when no invoice text model setting exists', async () => {
            // ai_module_model.invoice_text_parse (empty)
            mockDb.query.mockResolvedValueOnce([[]]);
            // ai_module_model.invoice_parse (empty)
            mockDb.query.mockResolvedValueOnce([[]]);
            // getActiveAiModel query
            mockDb.query.mockResolvedValueOnce([[{
                provider: 'Fallback',
                api_key: 'encrypted_key',
                model_name: 'fallback-model',
                base_url: 'url'
            }]]);
            mockEncryption.decryptApiKey.mockResolvedValue('decrypted_key');

            const result = await getInvoiceTextParsingModel('test-tenant');

            expect(result.provider).toBeTruthy();
            expect(result).toBeTruthy();
        });

        test('should fallback to active model if legacy provider target is unavailable', async () => {
            // ai_module_model.invoice_text_parse (empty)
            mockDb.query.mockResolvedValueOnce([[]]);
            // ai_module_model.invoice_parse (empty)
            mockDb.query.mockResolvedValueOnce([[]]);
            // getActiveAiModel query
            mockDb.query.mockResolvedValueOnce([[{
                provider: 'Fallback',
                api_key: 'encrypted_key',
                model_name: 'fallback-model',
                base_url: 'url'
            }]]);
            mockEncryption.decryptApiKey.mockResolvedValue('decrypted_key');

            const result = await getInvoiceTextParsingModel('test-tenant');

            expect(result.provider).toBeTruthy();
            expect(result).toBeTruthy();
        });

        test('should resolve invoice image model by explicit module assignment', async () => {
            // ai_module_model_assignments.invoice_image_parse
            mockDb.query.mockResolvedValueOnce([[{ v: 'OpenAI::gpt-4.1' }]]);
            // active assigned model query
            mockDb.query.mockResolvedValueOnce([[{
                id: 12,
                provider: 'OpenAI',
                api_key: 'encrypted_key',
                model_name: 'gpt-4.1',
                base_url: 'https://api.openai.com/v1',
                updated_at: new Date().toISOString()
            }]]);
            mockEncryption.decryptApiKey.mockResolvedValue('decrypted_key');

            const result = await getInvoiceImageParsingModel('test-tenant');
            expect(result.provider).toBeTruthy();
            expect(result).toBeTruthy();
        });

        test('legacy getInvoiceParsingModel remains available as text parse alias', async () => {
            mockDb.query.mockResolvedValueOnce([[]]); // invoice_text_parse
            mockDb.query.mockResolvedValueOnce([[]]); // invoice_parse
            mockDb.query.mockResolvedValueOnce([[{
                provider: 'Fallback',
                api_key: 'encrypted_key',
                model_name: 'fallback-model',
                base_url: 'url'
            }]]);
            mockEncryption.decryptApiKey.mockResolvedValue('decrypted_key');

            const result = await getInvoiceParsingModel('test-tenant');
            expect(result.provider).toBeTruthy();
            expect(result).toBeTruthy();
        });
    });

    describe('callAiModel', () => {
        test('should call OpenAI with correct parameters and return content', async () => {
            const aiModel = {
                apiKey: 'test_key',
                baseURL: 'https://api.test.com',
                modelName: 'test-model'
            };
            const messages = [{ role: 'user', content: 'hello' }];
            const options = { temperature: 0.7 };

            mockCreate.mockResolvedValue({
                choices: [{ message: { content: 'AI response' } }]
            });

            const result = await callAiModel(aiModel, messages, options);

            expect(mockOpenAI).toHaveBeenCalledWith({
                baseURL: 'https://api.test.com',
                apiKey: 'test_key'
            });
            expect(mockCreate).toHaveBeenCalledWith({
                messages,
                model: 'test-model',
                temperature: 0.7
            });
            expect(result).toBe('AI response');
        });

        test('returns usage metadata when returnMetadata is enabled', async () => {
            const aiModel = {
                apiKey: 'test_key',
                baseURL: 'https://api.test.com',
                modelName: 'test-model',
                provider: 'openai',
                _source: 'platform',
                platformModelConfigId: 22,
                billingInputCreditsPer1mTokens: 100,
                billingOutputCreditsPer1mTokens: 250,
            };
            const messages = [{ role: 'user', content: 'hello' }];

            mockCreate.mockResolvedValue({
                choices: [{ message: { content: 'AI response' } }],
                usage: {
                    prompt_tokens: 50,
                    completion_tokens: 25,
                    total_tokens: 75,
                },
            });

            const result = await callAiModel(aiModel, messages, { returnMetadata: true });

            expect(result).toEqual(expect.objectContaining({
                content: 'AI response',
                modelSource: 'platform',
                platformModelConfigId: 22,
                usage: {
                    prompt_tokens: 50,
                    completion_tokens: 25,
                    total_tokens: 75,
                },
            }));
        });

        test('normalizes provider usage fields input_tokens/output_tokens', async () => {
            const aiModel = {
                apiKey: 'test_key',
                baseURL: 'https://api.test.com',
                modelName: 'test-model',
                provider: 'openai',
            };
            const messages = [{ role: 'user', content: 'hello' }];

            mockCreate.mockResolvedValue({
                choices: [{ message: { content: 'AI response' } }],
                usage: {
                    input_tokens: 120,
                    output_tokens: 80,
                },
            });

            const result = await callAiModel(aiModel, messages, { returnMetadata: true });

            expect(result).toEqual(expect.objectContaining({
                usage: {
                    prompt_tokens: 120,
                    completion_tokens: 80,
                    total_tokens: 200,
                },
            }));
        });

        test('passes request timeout and maxRetries as second argument to create', async () => {
            const aiModel = {
                apiKey: 'test_key',
                baseURL: 'https://api.test.com',
                modelName: 'test-model'
            };
            const messages = [{ role: 'user', content: 'hello' }];

            mockCreate.mockResolvedValue({
                choices: [{ message: { content: 'ok' } }]
            });

            await callAiModel(aiModel, messages, {
                temperature: 0.2,
                requestTimeoutMs: 125000,
                maxRetries: 0,
                _meta: { operation: 'test_op' }
            });

            expect(mockCreate).toHaveBeenCalledWith(
                {
                    messages,
                    model: 'test-model',
                    temperature: 0.2
                },
                { timeout: 125_000, maxRetries: 0 }
            );
        });

        test('omits temperature when provider is minimax and value is 0', async () => {
            const aiModel = {
                apiKey: 'test_key',
                baseURL: 'https://api.minimax.chat/v1',
                modelName: 'MiniMax-M2.7-highspeed',
                provider: 'minimax',
            };
            const messages = [{ role: 'user', content: 'hello' }];
            mockCreate.mockResolvedValue({
                choices: [{ message: { content: 'ok' } }],
            });

            await callAiModel(aiModel, messages, { temperature: 0 });

            expect(mockCreate).toHaveBeenCalledWith({
                messages,
                model: 'MiniMax-M2.7-highspeed',
            });
        });
    });

    describe('callAiModelWithTools', () => {
        test('omits temperature=0 for minimax tool-calling requests', async () => {
            const aiModel = {
                apiKey: 'test_key',
                baseURL: 'https://api.minimax.chat/v1',
                modelName: 'MiniMax-M2.7-highspeed',
                provider: 'minimax',
            };
            const messages = [{ role: 'user', content: 'hello' }];
            mockCreate.mockResolvedValue({
                choices: [{ finish_reason: 'stop', message: { content: 'tool-free response' } }],
                usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
            });

            const result = await callAiModelWithTools(aiModel, messages, [], async () => 'ok', {
                temperature: 0,
                returnMetadata: true,
            });

            const requestBody = mockCreate.mock.calls[0]?.[0] || {};
            expect(requestBody).toEqual(expect.objectContaining({
                model: 'MiniMax-M2.7-highspeed',
                tools: [],
            }));
            expect(Object.prototype.hasOwnProperty.call(requestBody, 'temperature')).toBe(false);
            expect(result).toEqual(expect.objectContaining({ content: 'tool-free response' }));
        });

        test('retries without tools when minimax returns invalid chat setting (2013)', async () => {
            const aiModel = {
                apiKey: 'test_key',
                baseURL: 'https://api.minimax.chat/v1',
                modelName: 'MiniMax-M2.7-highspeed',
                provider: 'minimax',
            };
            const messages = [{ role: 'user', content: 'hello' }];
            const toolDefs = [{
                type: 'function',
                function: {
                    name: 'tickets_list',
                    description: 'list tickets',
                    parameters: { type: 'object', properties: {} },
                },
            }];
            const invalidSettingError = new Error('400 invalid params, invalid chat setting (2013)');
            invalidSettingError.error = { message: 'invalid params, invalid chat setting (2013)' };
            mockCreate
                .mockRejectedValueOnce(invalidSettingError)
                .mockResolvedValueOnce({
                    choices: [{ finish_reason: 'stop', message: { content: 'fallback plain response' } }],
                    usage: { prompt_tokens: 3, completion_tokens: 4, total_tokens: 7 },
                });

            const result = await callAiModelWithTools(aiModel, messages, toolDefs, async () => 'ok', {
                temperature: 0,
                returnMetadata: true,
            });

            expect(mockCreate).toHaveBeenCalledTimes(2);
            const firstCallBody = mockCreate.mock.calls[0]?.[0] || {};
            expect(firstCallBody).toEqual(expect.objectContaining({
                model: 'MiniMax-M2.7-highspeed',
                tools: toolDefs,
            }));
            const secondCallBody = mockCreate.mock.calls[1]?.[0] || {};
            expect(secondCallBody).toEqual(expect.objectContaining({
                model: 'MiniMax-M2.7-highspeed',
            }));
            expect(Array.isArray(secondCallBody.messages)).toBe(true);
            expect(secondCallBody.messages[0]).toEqual(messages[0]);
            expect(Object.prototype.hasOwnProperty.call(secondCallBody, 'tools')).toBe(false);
            expect(result).toEqual(expect.objectContaining({
                content: 'fallback plain response',
                usage: { prompt_tokens: 3, completion_tokens: 4, total_tokens: 7 },
            }));
        });

        test('returns graceful response when minimax fallback also fails with 2013', async () => {
            const aiModel = {
                apiKey: 'test_key',
                baseURL: 'https://api.minimax.chat/v1',
                modelName: 'MiniMax-M2.7-highspeed',
                provider: 'minimax',
            };
            const messages = [{ role: 'user', content: 'hello' }];
            const toolDefs = [{
                type: 'function',
                function: {
                    name: 'tickets_list',
                    description: 'list tickets',
                    parameters: { type: 'object', properties: {} },
                },
            }];
            const invalidSettingError1 = new Error('400 invalid params, invalid chat setting (2013)');
            invalidSettingError1.error = { message: 'invalid params, invalid chat setting (2013)' };
            const invalidSettingError2 = new Error('400 invalid params, invalid chat setting (2013)');
            invalidSettingError2.error = { message: 'invalid params, invalid chat setting (2013)' };
            mockCreate
                .mockRejectedValueOnce(invalidSettingError1)
                .mockRejectedValueOnce(invalidSettingError2);

            const result = await callAiModelWithTools(aiModel, messages, toolDefs, async () => 'ok', {
                temperature: 0,
                returnMetadata: true,
            });

            expect(mockCreate).toHaveBeenCalledTimes(2);
            expect(result).toEqual(expect.objectContaining({
                provider: 'minimax',
                modelName: 'MiniMax-M2.7-highspeed',
                usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
                toolCallCount: 0,
            }));
            expect(String(result.content || '')).toContain('invalid chat setting 2013');
        });
    });

    describe('callAiModelForJson', () => {
        test('should parse valid JSON response', async () => {
            mockCreate.mockResolvedValue({
                choices: [{ message: { content: '{"key": "value"}' } }]
            });

            const result = await callAiModelForJson({}, []);
            expect(result).toEqual({ key: 'value' });
        });

        test('should strip markdown code blocks', async () => {
            mockCreate.mockResolvedValue({
                choices: [{ message: { content: '```json\n{"key": "value"}\n```' } }]
            });

            const result = await callAiModelForJson({}, []);
            expect(result).toEqual({ key: 'value' });
        });

        test('should strip plain code blocks', async () => {
            mockCreate.mockResolvedValue({
                choices: [{ message: { content: '```\n{"key": "value"}\n```' } }]
            });

            const result = await callAiModelForJson({}, []);
            expect(result).toEqual({ key: 'value' });
        });

        test('should return parsed json with metadata when requested', async () => {
            mockCreate.mockResolvedValue({
                choices: [{ message: { content: '{"key": "value"}' } }],
                usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }
            });

            const result = await callAiModelForJson({
                provider: 'openai',
                modelName: 'gpt-4o',
                _source: 'platform',
                platformModelConfigId: 7,
                billingInputCreditsPer1mTokens: 100,
                billingOutputCreditsPer1mTokens: 200,
            }, [], { returnMetadata: true });

            expect(result).toEqual(expect.objectContaining({
                data: { key: 'value' },
                modelSource: 'platform',
                platformModelConfigId: 7,
                usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
            }));
        });

        test('should throw error on invalid JSON', async () => {
            mockCreate.mockResolvedValue({
                choices: [{ message: { content: 'invalid json' } }]
            });

            await expect(callAiModelForJson({}, [])).rejects.toThrow('Failed to parse AI response as JSON');
        });
    });

    describe('getAllActiveAiModels', () => {
        test('should return all active models with decrypted keys', async () => {
            const mockRows = [
                { provider: 'p1', api_key: 'enc1', model_name: 'm1', base_url: 'u1' },
                { provider: 'p2', api_key: 'enc2', model_name: 'm2', base_url: 'u2' }
            ];
            mockDb.query.mockResolvedValue([mockRows]);
            mockEncryption.decryptApiKey.mockResolvedValueOnce('dec1').mockResolvedValueOnce('dec2');

            const result = await getAllActiveAiModels('test-tenant');

            expect(result).toHaveLength(2);
            expect(result[0].apiKey).toBe('dec1');
            expect(result[1].apiKey).toBe('dec2');
        });

        test('should filter out models where decryption fails', async () => {
            const mockRows = [
                { provider: 'p1', api_key: 'enc1' },
                { provider: 'p2', api_key: 'enc2' }
            ];
            mockDb.query.mockResolvedValue([mockRows]);
            mockEncryption.decryptApiKey.mockResolvedValueOnce('dec1').mockResolvedValueOnce(null);

            const result = await getAllActiveAiModels('test-tenant');

            expect(result).toHaveLength(1);
            expect(result[0].provider).toBe('p1');
        });
    });

    describe('hasActiveAiModel', () => {
        test('should return true if count > 0', async () => {
            mockDb.query.mockResolvedValue([[{ count: 1 }]]);
            const result = await hasActiveAiModel('test-tenant');
            expect(result).toBe(true);
        });

        test('should return false if count is 0', async () => {
            mockDb.query.mockResolvedValue([[{ count: 0 }]]);
            const result = await hasActiveAiModel('test-tenant');
            expect(result).toBe(false);
        });

        test('handles null response from DB', async () => {
            mockDb.query.mockResolvedValue([[{ count: null }]]);
            const result = await hasActiveAiModel('test-tenant');
            expect(result).toBe(false);
        });
    });
});
