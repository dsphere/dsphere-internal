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
        const err = new Error('Tenant context is required for Tongyi chat');
        err.code = 'TENANT_REQUIRED';
        err.statusCode = 403;
        throw err;
    }
    return tid;
};

const getTongyiConfig = async (req, res, next) => {
    try {
        const tid = requireTenantId(req);
        const config = await getFirstActiveConfigForProvider(tid, 'tongyi');
        if (!config) {
            return res.status(404).json({ error: 'Tongyi Qianwen is not configured or not active.' });
        }

        req.aiConfig = {
            model: config.model_name || 'qwen-turbo',
        };
        next();
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        res.status(error?.statusCode === 403 ? 403 : 500).json({ error: error?.statusCode === 403 ? error.message : 'Database error fetching config.' });
    }
};

router.post('/chat', getTongyiConfig, async (req, res) => {
    const { messages } = req.body;
    const requestId = randomUUID();

    if (!messages || !Array.isArray(messages)) {
        return res.status(400).json({ error: 'Messages array is required.' });
    }

    try {
        const updatedMessages = [...messages];

        // Tongyi (Qwen) may not support tools parameter in all cases
        // Try with tools first, fallback to without tools if it fails
        let completion;
        try {
            completion = await llmGatewayService.invoke({
                messages: updatedMessages,
                model: req.aiConfig.model,
                tools: tools,
                tool_choice: "auto",
                metadata: {
                    tenantId: tenantIdFromReq(req),
                    userId: userIdFromReq(req),
                    requestId,
                    operation: 'tongyi_chat',
                },
            });
        } catch (toolError) {
            // If tools parameter causes error, retry without it
            if (toolError.message && toolError.message.includes('MultiModalParameters')) {
                console.log('[Tongyi] Tools not supported, retrying without tools...');
                completion = await llmGatewayService.invoke({
                    messages: updatedMessages,
                    model: req.aiConfig.model,
                    metadata: {
                        tenantId: tenantIdFromReq(req),
                        userId: userIdFromReq(req),
                        requestId,
                        operation: 'tongyi_chat',
                    },
                });
            } else {
                throw toolError;
            }
        }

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

                console.log(`Executing tool (Tongyi): ${functionName}`);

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

            // Tongyi requires at least one user message in the conversation
            // Add a follow-up user message to prompt the AI to use the tool results
            updatedMessages.push({
                role: "user",
                content: "Please provide a response based on the tool results above."
            });

            const secondResponse = await llmGatewayService.invoke({
                messages: updatedMessages,
                model: req.aiConfig.model,
                metadata: {
                    tenantId: tenantIdFromReq(req),
                    userId: userIdFromReq(req),
                    requestId,
                    operation: 'tongyi_chat',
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
        console.error('Tongyi API Error:', error);
        res.status(500).json({ error: 'Failed to communicate with Tongyi API', details: error.message });
    }
});

export default router;
