import express from 'express';
import { tools, toolHandlers } from '../../services/aiTools.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';
import { getFirstActiveConfigForProvider } from '../../utils/aiModelHelper.js';
import { randomUUID } from 'crypto';
import { llmGatewayService } from '../../modules/llm_gateway/llmGateway.service.js';

const router = express.Router();

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;
const userIdFromReq = (req) => req.auth?.userId || req.headers['x-user-id'] || req.user?.id || 'unknown';

/** Fail-close: throw if tenant is missing */
const requireTenantId = (req) => {
    const tid = tenantIdFromReq(req);
    if (!tid) {
        const err = new Error('Tenant context is required for DeepSeek chat');
        err.code = 'TENANT_REQUIRED';
        err.statusCode = 403;
        throw err;
    }
    return tid;
};

// Middleware to get DeepSeek config
const getDeepSeekConfig = async (req, res, next) => {
    try {
        const tid = requireTenantId(req);
        const config = await getFirstActiveConfigForProvider(tid, 'deepseek');
        if (!config) {
            return res.status(404).json({ error: 'DeepSeek is not configured or not active.' });
        }

        req.aiConfig = {
            model: config.model_name || 'deepseek-chat',
        };
        next();
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        res.status(error?.statusCode === 403 ? 403 : 500).json({ error: error?.statusCode === 403 ? error.message : 'Database error fetching config.' });
    }
};

router.post('/chat', getDeepSeekConfig, async (req, res) => {
    const { messages, pageContext } = req.body; // Expects standard OpenAI format: [{ role: 'user', content: '...' }]
    const requestId = randomUUID();

    if (!messages || !Array.isArray(messages)) {
        return res.status(400).json({ error: 'Messages array is required.' });
    }

    try {
        const finalMessages = [...messages];

        // Inject Page Context if present
        if (pageContext) {
            const lastMsgIndex = finalMessages.length - 1;
            const lastMsg = { ...finalMessages[lastMsgIndex] };

            if (lastMsg.role === 'user') {
                lastMsg.content = `[Context from active page]:\n${pageContext}\n\n[User Query]:\n${lastMsg.content}`;
                finalMessages[lastMsgIndex] = lastMsg;
            }
        }

        const updatedMessages = [...finalMessages];

        const completion = await llmGatewayService.invoke({
            messages: updatedMessages,
            model: req.aiConfig.model,
            tools: tools,
            tool_choice: "auto",
            metadata: {
                tenantId: tenantIdFromReq(req),
                userId: userIdFromReq(req),
                requestId,
                operation: 'deepseek_chat',
            },
        });

        const responseMessage = {
            role: completion?.role || 'assistant',
            content: completion?.content || '',
            tool_calls: completion?.toolCalls || undefined,
        };

        if (responseMessage.tool_calls) {
            updatedMessages.push(responseMessage);

            for (const toolCall of responseMessage.tool_calls) {
                const functionName = toolCall.function.name;
                const functionArgs = JSON.parse(toolCall.function.arguments);

                console.log(`Executing tool (DeepSeek): ${functionName}`);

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

                updatedMessages.push({
                    tool_call_id: toolCall.id,
                    role: "tool",
                    name: functionName,
                    content: functionResponse,
                });
            }

            const secondResponse = await llmGatewayService.invoke({
                messages: updatedMessages,
                model: req.aiConfig.model,
                metadata: {
                    tenantId: tenantIdFromReq(req),
                    userId: userIdFromReq(req),
                    requestId,
                    operation: 'deepseek_chat',
                },
            });
            const finalMessage = {
                role: secondResponse?.role || 'assistant',
                content: secondResponse?.content || '',
                tool_calls: secondResponse?.toolCalls || undefined,
            };

            return res.json(finalMessage);
        }

        res.json(responseMessage);
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('DeepSeek API Error:', error);

        // Handle provider-specific errors
        if (error.status === 401) {
            return res.status(401).json({ error: 'Invalid DeepSeek API Key. Please update the configuration.' });
        }
        if (error.status === 429) {
            return res.status(429).json({ error: 'DeepSeek API Rate Limit Exceeded.' });
        }
        if (error.status === 503) {
            return res.status(503).json({ error: 'DeepSeek Service Unavailable.' });
        }

        res.status(500).json({ error: 'Failed to communicate with DeepSeek API', details: error.message });
    }
});

export default router;
