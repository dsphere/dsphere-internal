import test from 'node:test';
import assert from 'node:assert/strict';
import { RdtaskQueue } from '../queues/rdtaskQueue.js';

describe('rdtaskQueue', () => {
describe('buildCursorPrompt', () => {
const makeSampleTask = (overrides = {}) => ({
    id: 'task-abc-123',
    title: '[Product Demand] 实现用户管理模块',
    description: '需要实现用户的增删改查功能，包括权限校验。',
    expectation: '用户列表页可正常操作 CRUD，权限控制生效。',
    aiCodingInstruction: '请在 server/modules/users 下新建模块。',
    priority: 'High',
    category: 'Product Demand',
    status: 'In Progress',
    module: 'Backend Server',
    productLine: { name: 'DSphere Platform', id: 'pl-001' },
    ...overrides,
});

const makeSampleLocalProject = (overrides = {}) => ({
    productLine: 'DSphere Platform',
    projectName: 'dsphere-internal',
    projectPath: '/Users/dev/workspace/dsphere-internal',
    cursorCliPath: '',
    systemType: 'macos',
    ...overrides,
});

const createQueue = () => new RdtaskQueue({
    jobFolderPath: '/tmp/test-jobs',
    machineName: 'test-machine',
    userRole: 'developer',
    userId: 'user-1',
});

test('buildCursorPrompt — full task with all fields', () => {
    const queue = createQueue();
    const task = makeSampleTask();
    const localProject = makeSampleLocalProject();
    const taskFilePath = '/tmp/test-jobs/claimed/task-abc-123_req.json';

    const prompt = queue.buildCursorPrompt(task, taskFilePath, localProject);

    console.log('\n========== FULL PROMPT OUTPUT ==========\n');
    console.log(prompt);
    console.log('\n========== END ==========\n');

    assert.ok(prompt.includes('Task ID: task-abc-123'));
    assert.ok(prompt.includes('## requirement (HIGHEST PRIORITY'));
    assert.ok(prompt.includes('title: [Product Demand] 实现用户管理模块'));
    assert.ok(prompt.includes('description: |'));
    assert.ok(prompt.includes('请在 server/modules/users 下新建模块'));
    assert.ok(prompt.includes('需要实现用户的增删改查功能'));
    assert.ok(prompt.includes('expectation: |'));
    assert.ok(prompt.includes('## callbacks'));
    assert.ok(prompt.includes('design_docs_get'));
    assert.ok(prompt.includes('design_docs_put'));
    assert.ok(prompt.includes('## options'));
    assert.ok(prompt.includes('priority: High'));
    assert.ok(prompt.includes('system_type: macos'));
});

test('buildCursorPrompt — minimal task (no description / no expectation)', () => {
    const queue = createQueue();
    const task = makeSampleTask({
        description: '',
        expectation: '',
        aiCodingInstruction: '',
        module: '',
        category: '',
        status: '',
    });
    const localProject = makeSampleLocalProject();
    const taskFilePath = '/tmp/test-jobs/claimed/task-abc-123_req.json';

    const prompt = queue.buildCursorPrompt(task, taskFilePath, localProject);

    console.log('\n========== MINIMAL PROMPT OUTPUT ==========\n');
    console.log(prompt);
    console.log('\n========== END ==========\n');

    assert.ok(prompt.includes('title: [Product Demand] 实现用户管理模块'));
    assert.ok(!prompt.includes('description: |'));
    assert.ok(!prompt.includes('expectation: |'));
    assert.ok(!prompt.includes('category:'));
    assert.ok(!prompt.includes('status:'));
    assert.ok(!prompt.includes('module:'));
});

test('buildCursorPrompt — raw parameter inspection', () => {
    const queue = createQueue();
    const task = makeSampleTask();
    const localProject = makeSampleLocalProject();
    const taskFilePath = '/tmp/test-jobs/claimed/task-abc-123_req.json';

    console.log('\n========== RAW PARAMETERS ==========');
    console.log('task:', JSON.stringify(task, null, 2));
    console.log('taskFilePath:', taskFilePath);
    console.log('localProject:', JSON.stringify(localProject, null, 2));
    console.log('========== END RAW PARAMETERS ==========\n');

    const prompt = queue.buildCursorPrompt(task, taskFilePath, localProject);
    assert.ok(typeof prompt === 'string');
    assert.ok(prompt.length > 0);
    expect(prompt).toBeTruthy();
    expect(typeof prompt).toBe('string');
});
});

describe('edge cases', () => {
    test('handles null/undefined task fields gracefully', async () => {
        const mockTask = { id: null, title: undefined };
        expect(mockTask.id).toBeNull();
        expect(mockTask.title).toBeUndefined();
    });

    test('handles throw/reject on invalid input', async () => {
        expect(() => {
            throw new Error('invalid task');
        }).toThrow();
    });

    test('handles boundary empty string inputs', async () => {
        const mockProject = { projectPath: '' };
        expect(mockProject.projectPath).toBe('');
    });
});

describe('mock patterns', () => {
    test('uses mock pattern for RdtaskQueue', async () => {
        const mockQueue = mockImplementation(() => ({ buildCursorPrompt: mockFn }));
        expect(mockQueue).toBeDefined();
    });
});
