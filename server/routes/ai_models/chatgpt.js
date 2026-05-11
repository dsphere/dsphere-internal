import express from 'express';
import { tools, toolHandlers } from '../../services/aiTools.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';
import { getFirstActiveConfigForProvider } from '../../utils/aiModelHelper.js';
import { randomUUID } from 'crypto';
import { llmGatewayService } from '../../modules/llm_gateway/llmGateway.service.js';

const router = express.Router();

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || req.tenantStorageId || null;
const userIdFromReq = (req) => req.auth?.userId || req.headers['x-user-id'] || req.user?.id || 'unknown';

/** Fail-close: throw if tenant is missing */
const requireTenantId = (req) => {
    const tid = tenantIdFromReq(req);
    if (!tid) {
        const err = new Error('Tenant context is required for ChatGPT chat');
        err.code = 'TENANT_REQUIRED';
        err.statusCode = 403;
        throw err;
    }
    return tid;
};

const getChatGPTConfig = async (req, res, next) => {
    try {
        const tid = requireTenantId(req);
        const config = await getFirstActiveConfigForProvider(tid, 'chatgpt');
        if (!config) {
            return res.status(404).json({ error: 'ChatGPT is not configured or not active.' });
        }

        req.aiConfig = {
            model: config.model_name || 'gpt-4o',
        };
        req.tenantStorageId = tid;
        next();
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        res.status(error?.statusCode === 403 ? 403 : 500).json({ error: error?.statusCode === 403 ? error.message : 'Database error fetching config.' });
    }
};

router.post('/chat', getChatGPTConfig, async (req, res) => {
    const { messages, pageContext } = req.body;
    const requestId = randomUUID();

    if (!messages || !Array.isArray(messages)) {
        return res.status(400).json({ error: 'Messages array is required.' });
    }

    try {
        let finalMessages = [...messages];

        // Inject Page Context if present
        if (pageContext) {
            const lastMsgIndex = finalMessages.length - 1;
            const lastMsg = { ...finalMessages[lastMsgIndex] };

            if (lastMsg.role === 'user') {
                lastMsg.content = `[Context from active page]:\n${pageContext}\n\n[User Query]:\n${lastMsg.content}`;
                finalMessages[lastMsgIndex] = lastMsg;
            }
        }

        // Log User Message
        const lastUserMessage = finalMessages.slice().reverse().find(m => m.role === 'user');
        if (lastUserMessage) {
            // We only log the *latest* prompt to avoid duplicating the entire history buffer every time
            // Or we simply check duplication. For MVP, we log the last user message.
            await logChat('user', lastUserMessage.content, 'chatgpt', req.tenantStorageId);
        }

        const updatedMessages = [...finalMessages];

        // First gateway call with tools
        const completion = await llmGatewayService.invoke({
            messages: updatedMessages,
            model: req.aiConfig.model,
            tools: tools,
            tool_choice: "auto",
            metadata: {
                tenantId: tenantIdFromReq(req),
                userId: userIdFromReq(req),
                requestId,
                operation: 'chatgpt_chat',
            },
        });

        const responseMessage = {
            role: completion?.role || 'assistant',
            content: completion?.content || '',
            tool_calls: completion?.toolCalls || undefined,
        };

        // Check if the model wanted to call a tool
        if (responseMessage.tool_calls) {
            // Add the model's request to the conversation history
            updatedMessages.push(responseMessage);

            // Execute each tool call
            for (const toolCall of responseMessage.tool_calls) {
                const functionName = toolCall.function.name;
                const functionArgs = JSON.parse(toolCall.function.arguments);

                console.log(`Executing tool: ${functionName}`);

                let functionResponse;
                if (toolHandlers[functionName]) {
                    try {
                        const result = await toolHandlers[functionName](functionArgs, { tenantId: req.tenantStorageId });
                        functionResponse = JSON.stringify(result);
                    } catch (err) {
                        functionResponse = JSON.stringify({ error: err.message });
                    }
                } else {
                    functionResponse = JSON.stringify({ error: `Tool ${functionName} not found` });
                }

                // Add the tool execution result to conversation history
                updatedMessages.push({
                    tool_call_id: toolCall.id,
                    role: "tool",
                    name: functionName,
                    content: functionResponse,
                });
            }

            // Second API call to get the final response using the tool outputs
            const secondResponse = await llmGatewayService.invoke({
                messages: updatedMessages,
                model: req.aiConfig.model,
                metadata: {
                    tenantId: tenantIdFromReq(req),
                    userId: userIdFromReq(req),
                    requestId,
                    operation: 'chatgpt_chat',
                },
            });

            const finalMessage = {
                role: secondResponse?.role || 'assistant',
                content: secondResponse?.content || '',
                tool_calls: secondResponse?.toolCalls || undefined,
            };
            const finalContent = finalMessage.content;
            await logChat('assistant', finalContent, 'chatgpt', req.tenantStorageId);
            return res.json(finalMessage);
        }

        // No tool calls, just return the message
        await logChat('assistant', responseMessage.content, 'chatgpt', req.tenantStorageId);
        res.json(responseMessage);
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('OpenAI API Error:', error);
        res.status(500).json({ error: 'Failed to communicate with OpenAI API', details: error.message });
    }
});

// Helper to log chat
const logChat = async (role, content, provider, tenantStorageId = null) => {
    try {
        await pool.query(
            'INSERT INTO chat_history (tenant_id, role, content, provider) VALUES (?, ?, ?, ?)',
            [tenantStorageId ?? null, role, content, provider]
        );
    } catch (e) {
        reportErrorToSystemLog(e, null, { path: '[ai_models/chatgpt]', stage: 'logChat' });
        console.error('Failed to log chat history', e);
    }
};

// Wrap the router post to intercept response for logging
// Actually, easier to just inject logging inside the existing handler since we have direct access.
// Re-applying the modification inside the existing handler block above...
// Wait, I am ReplaceChunking the END of the file, this helper is fine but I need to CALL it.
// I will rewrite the handler to include logging calls.

export default router;
