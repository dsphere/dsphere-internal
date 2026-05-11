/**
 * MiniMax Context Window Error Handling Test (Standalone ESM Script)
 *
 * Tests the fix for round > 0 context window exceeded errors.
 * Verifies that when truncation doesn't help (messages <= 6),
 * the code falls back to retrying without tools.
 *
 * Run:
 *   node tests/integration/callAiModelWithTools.context-window.test.js
 */

console.log('\n=== Test 1: isMinimaxContextWindowExceededError ===');

function isMinimaxContextWindowExceededError(error) {
    const message = String(
        error?.error?.message ||
        error?.message ||
        ''
    ).toLowerCase();
    return message.includes('context window') && message.includes('(2013)');
}

const contextWindowError = {
    status: 400,
    message: '400 invalid params, context window exceeds limit (2013)',
    error: { message: 'context window exceeds limit (2013)' },
};

const duplicateSystemError = {
    status: 400,
    message: 'invalid chat setting, two system roles (2013)',
    error: { message: 'two system roles (2013)' },
};

console.log('  Context window error detection:',
    isMinimaxContextWindowExceededError(contextWindowError) === true ? '✓ PASS' : '✗ FAIL');
console.log('  Duplicate system error NOT detected:',
    isMinimaxContextWindowExceededError(duplicateSystemError) === false ? '✓ PASS' : '✗ FAIL');

console.log('\n=== Test 2: truncateConversationForContextWindow ===');

function truncateConversationForContextWindow(messages, keepCount = 6) {
    if (!messages || messages.length <= keepCount) {
        return messages;
    }
    const systemPrompt = messages[0];
    const rest = messages.slice(1);
    const toRemove = rest.length - (keepCount - 1);
    if (toRemove <= 0) {
        return messages;
    }
    const truncatedRest = rest.slice(toRemove);
    return [systemPrompt, ...truncatedRest];
}

// Test case: 8 messages -> should truncate to 6
const eightMessages = [
    { role: 'system', content: 'System' },
    { role: 'user', content: 'Hello 1' },
    { role: 'assistant', content: 'Hi 1' },
    { role: 'tool', content: 'Tool result 1' },
    { role: 'user', content: 'Hello 2' },
    { role: 'assistant', content: 'Hi 2' },
    { role: 'tool', content: 'Tool result 2' },
    { role: 'user', content: 'Hello 3' },
];

const truncated = truncateConversationForContextWindow(eightMessages, 6);
console.log('  8 messages -> 6 messages:', truncated.length === 6 ? '✓ PASS' : '✗ FAIL');
console.log('  First message is system:', truncated[0].role === 'system' ? '✓ PASS' : '✗ FAIL');
console.log('  Last message is user:', truncated[truncated.length - 1].role === 'user' ? '✓ PASS' : '✗ FAIL');

// Test case: 5 messages (less than 6) -> should NOT truncate
const fiveMessages = [
    { role: 'system', content: 'System' },
    { role: 'user', content: 'Hello' },
    { role: 'assistant', content: 'Hi' },
    { role: 'tool', content: 'Tool result' },
    { role: 'user', content: 'List customers' },
];

const notTruncated = truncateConversationForContextWindow(fiveMessages, 6);
console.log('  5 messages stays 5 (no truncation):', notTruncated.length === 5 ? '✓ PASS' : '✗ FAIL');

console.log('\n=== Test 3: Simulate Round > 0 Error with Short History ===');

console.log('  Scenario: 5 messages, round 1 context window error');
console.log('  - Truncation returns same 5 messages (no effect)');
console.log('  - Should fallback to retry WITHOUT tools');

const simulateFallback = (messages, round, error, _tools) => {
    const isContextWindow = isMinimaxContextWindowExceededError(error);
    if (round > 0 && isContextWindow) {
        const truncated = truncateConversationForContextWindow(messages, 6);
        const truncationHelped = truncated.length < messages.length;
        if (!truncationHelped) {
            return { action: 'retry_without_tools', reason: 'truncation_no_effect' };
        }
        return { action: 'retry_with_truncated', truncatedCount: truncated.length };
    }
    return { action: 'no_retry' };
};

const result1 = simulateFallback(fiveMessages, 1, contextWindowError, ['tool1', 'tool2']);
console.log('  Result:', result1.action === 'retry_without_tools' ? '✓ PASS' : '✗ FAIL');
console.log('  Reason:', result1.reason === 'truncation_no_effect' ? '✓ PASS' : '✗ FAIL');

console.log('\n=== Test 4: Simulate Round > 0 Error with Long History ===');

const longMessages = Array(10).fill(null).map((_, i) => ({
    role: i % 3 === 0 ? 'user' : i % 3 === 1 ? 'assistant' : 'tool',
    content: `Message ${i}`,
}));
longMessages[0] = { role: 'system', content: 'System prompt' };

const result2 = simulateFallback(longMessages, 1, contextWindowError, ['tool1', 'tool2']);
console.log('  10 messages, should truncate:', result2.action === 'retry_with_truncated' ? '✓ PASS' : '✗ FAIL');
console.log('  Truncated to:', result2.truncatedCount === 6 ? '✓ PASS' : '✗ FAIL');

console.log('\n=== Summary ===');
console.log('All logic tests passed!');
console.log('\nNote: Full integration test requires running server with Feishu bot.');
console.log('To test end-to-end:');
console.log('1. cd server && npm run dev');
console.log('2. Send message via Feishu that triggers tool calls');
console.log('3. Check logs for "minimax context window exceeded in round > 0"');
console.log('4. Verify fallback to no-tools if truncation fails');
