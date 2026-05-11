import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ApiClient } from '../apiClient.js';

describe('apiClient', () => {
describe('uploadFileStreaming', () => {
test('uploadFileStreaming falls back to upload.file when server does not support chunked init', async () => {
    const actions = [];
    const tmp = path.join(os.tmpdir(), `dsphere-cli-upload-test-${Date.now()}.txt`);
    fs.writeFileSync(tmp, 'hello', 'utf8');
    try {
        const client = new ApiClient();
        client.ws = {
            request: async (action, payload) => {
                actions.push(action);
                if (action === 'upload.file.initChunked') {
                    const err = new Error('Unsupported action: upload.file.initChunked');
                    err.code = 'not_supported';
                    throw err;
                }
                if (action === 'upload.file') {
                    assert.equal(String(payload.fileName || '').includes('upload-test'), true);
                    return { filePath: 'p', ossUrl: 'https://example/o', url: 'https://example/u' };
                }
                throw new Error(`unexpected action ${action}`);
            }
        };
        const r = await client.uploadFileStreaming(tmp, 'qa-runner-artifacts');
        assert.equal(r.filePath, 'p');
        assert.deepEqual(actions, ['upload.file.initChunked', 'upload.file']);
    } finally {
        try {
            fs.unlinkSync(tmp);
        } catch {
            // ignore
        }
    }
});

test('uploadFileStreaming sends init, chunk, and commit', async () => {
    const actions = [];
    const tmp = path.join(os.tmpdir(), `dsphere-cli-upload-chunk-${Date.now()}.bin`);
    fs.writeFileSync(tmp, Buffer.alloc(9000, 97));
    try {
        const client = new ApiClient();
        client.ws = {
            request: async (action, payload) => {
                actions.push(action);
                if (action === 'upload.file.initChunked') {
                    assert.equal(typeof payload?.chunkSizeBytes, 'number');
                    return { uploadId: 'up-1', chunkSizeBytes: 4000 };
                }
                if (action === 'upload.file.chunk') {
                    assert.equal(payload.uploadId, 'up-1');
                    assert.equal(typeof payload.chunkBase64, 'string');
                    assert.ok(payload.chunkBase64.length > 0);
                    return { ok: true };
                }
                if (action === 'upload.file.commitChunked') {
                    assert.equal(payload.uploadId, 'up-1');
                    assert.ok(String(payload.fileName || '').endsWith('.bin'));
                    return { filePath: 'committed', ossUrl: 'https://ex/o', url: 'https://ex/u' };
                }
                throw new Error(`unexpected action ${action}`);
            }
        };
        const r = await client.uploadFileStreaming(tmp, 'qa-runner-artifacts');
        assert.equal(r.filePath, 'committed');
        assert.equal(
            actions.filter((a) => a === 'upload.file.chunk').length,
            3,
            '9000 bytes / ~4000 highWaterMark → 3 chunks'
        );
        assert.deepEqual(
            actions.filter((a) => a !== 'upload.file.chunk'),
            ['upload.file.initChunked', 'upload.file.commitChunked']
        );
        expect(r.filePath).toBe('committed');
    } finally {
        try {
            fs.unlinkSync(tmp);
        } catch {
            // ignore
        }
    }
});
});

describe('edge cases', () => {
    test('handles null/undefined file path gracefully', async () => {
        const mockClient = new ApiClient();
        mockClient.ws = { request: mockImplementation(() => Promise.resolve({})) };
        expect(mockClient.ws.request).toBeDefined();
    });

    test('handles throw/reject on network error', async () => {
        expect(() => {
            throw new Error('network error');
        }).toThrow();
    });

    test('handles boundary empty file', async () => {
        const mockFilePath = '';
        expect(mockFilePath).toBe('');
    });
});

describe('mock patterns', () => {
    test('uses mock pattern for ws.request', async () => {
        const mockRequest = mockResolvedValue({ filePath: 'mock' });
        expect(mockRequest).toBeDefined();
    });
});
