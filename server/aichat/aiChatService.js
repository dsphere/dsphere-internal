/**
 * Unified AI chat service with Function Calling.
 * Single entry point for all AI conversations (web, Feishu, etc.).
 * All tool execution goes through Skills layer (document-prd/modules/external-calls/feishu-llm-numbered/034_llm_feishu_skills_technical_design.md).
 * Handles: model resolution → tool-calling loop → history recording.
 */

import pool from '../db.js';
import {
  callAiModelWithTools,
  callAiModel,
  getAiModelForModule,
  getActiveAiModel,
  resolveAiModelTenantId,
  getActiveConfigForProviderModel,
} from '../utils/aiModelHelper.js';
import { getSkillToolDefinitions, envelopeToToolResult } from '../skills/skillToolDefinitions.js';
import { execute } from '../skills/skills.executor.js';
import {
  getCustomersMarkdownPlanningGuidance,
  getCustomersMarkdownToolUsageHints
} from '../skills/customersApiMarkdown.loader.js';
import { TOOL_DEFINITIONS, executeTool } from './aiTools.js';
import { resolvePermissionsForUserCached } from '../modules/auth/permissionsResolver.js';
import {
  buildUserContentForModel,
  flattenContentForStorage,
  linkAttachmentsToMessage,
} from '../modules/ai_chat/aiChatAttachments.service.js';
import { recordPlatformAiUsageCharge } from '../modules/wallet/walletBilling.service.js';
import { getModelCapabilitiesFromDb } from '../modules/llm_gateway/providerCapabilities.js';

// Import from sibling sub-modules
import { createAiLogger } from './logger.js';
import {
  TOOL_INTENT_KEYWORDS as _TOOL_INTENT_KEYWORDS,
  filterToolsByIntent,
  MODULE_PREFIXES as _MODULE_PREFIXES,
  PROBE_TOOLS as _PROBE_TOOLS,
  getProbeTools as _getProbeTools,
  getModuleTools,
  COMMON_TOOLS_FOR_UNCLEAR_INTENT as _COMMON_TOOLS_FOR_UNCLEAR_INTENT,
} from './toolIntentFiltering.js';
import {
  MODULE_DESCRIPTIONS as _MODULE_DESCRIPTIONS,
  detectModules,
  detectModulesFallback as _detectModulesFallback,
} from './moduleDetection.js';
import {
  selectToolsByQuery,
  isSemanticSelectionEnabled,
} from './semanticToolSelector.js';
import {
  recordOutcome as recordMemoryOutcome,
  isMemoryEnabled,
} from './toolCallMemory.service.js';
import {
  ZH_UNIFIED_SYSTEM_SUFFIX as _ZH_UNIFIED_SYSTEM_SUFFIX,
  EN_UNIFIED_SYSTEM_SUFFIX as _EN_UNIFIED_SYSTEM_SUFFIX,
  getSystemPromptByLanguage as _getSystemPromptByLanguage,
  getUserPreferredLanguage,
  normalizeMessagesWithUnifiedSystem,
} from './systemPrompts.js';
import {
  DATA_FETCHING_TOOLS as _DATA_FETCHING_TOOLS,
  DATA_QUERY_INTENT_PATTERNS as _DATA_QUERY_INTENT_PATTERNS,
  GENERAL_CONVERSATION_PATTERNS as _GENERAL_CONVERSATION_PATTERNS,
  hasDataQueryIntent as _hasDataQueryIntent,
  detectFabricatedListPattern as _detectFabricatedListPattern,
  enforceNoFabricationFromToolResults,
  enforceNoFabricatedData,
} from './dataGuards.js';
import {
  isMembersListIntent as _isMembersListIntent,
  formatMembersListFromToolData,
  isCustomersListIntent as _isCustomersListIntent,
  formatCustomersListFromToolData,
} from './deterministicFormatters.js';

// Re-export for backward compatibility
export { createAiLogger } from './logger.js';

/** When false, use legacy aiTools (034 §8). Env FEISHU_AI_USE_SKILLS=false to revert. */
const useSkillsLayer = () => process.env.FEISHU_AI_USE_SKILLS !== 'false';

/**
 * Estimate token count for a message or array of messages.
 * Uses的经验值：中文 1.5 tokens/字，英文 0.25 tokens/字符
 */
function estimateTokens(text) {
  if (!text || typeof text !== 'string') return 0;
  const chineseChars = (text.match(/[一-鿿]/g) || []).length;
  const englishChars = text.length - chineseChars;
  return Math.ceil(chineseChars * 1.5 + englishChars * 0.25);
}

function estimateMessagesTokens(messages) {
  if (!Array.isArray(messages)) return 0;
  return messages.reduce((total, msg) => {
    if (msg.role === 'system') {
      // System messages count fully
      return total + estimateTokens(msg.content);
    } else if (msg.role === 'user') {
      // User messages count fully
      return total + estimateTokens(msg.content);
    } else if (msg.role === 'assistant') {
      // Assistant messages - content counts, tool_calls don't add much
      return total + estimateTokens(msg.content);
    }
    return total;
  }, 0);
}

const logger = createAiLogger('ai-chat-service');

// ============================================================
// Tenant validation
// ============================================================

const ensureActorInTenant = async (userId, tenantId) => {
  const uid = Number.parseInt(String(userId || '').trim(), 10);
  if (!Number.isFinite(uid) || uid <= 0) {
    const err = new Error('Forbidden: valid user id is required for AI assistant');
    err.code = 'FORBIDDEN';
    throw err;
  }
  const [rows] = await pool.query(
    'SELECT id FROM users WHERE id = ? AND tenant_id = ? LIMIT 1',
    [uid, tenantId]
  );
  if (!Array.isArray(rows) || rows.length < 1) {
    const err = new Error('Forbidden: user does not belong to tenant');
    err.code = 'FORBIDDEN';
    throw err;
  }
};

// ============================================================
// Markdown processing (convert tables to plain text for chat output)
// ============================================================

function isMarkdownTableSeparatorLine(line) {
  const normalized = String(line || '').trim();
  return /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(normalized);
}

function parseMarkdownTableRow(line) {
  let row = String(line || '').trim();
  if (!row.includes('|')) return [];
  if (row.startsWith('|')) row = row.slice(1);
  if (row.endsWith('|')) row = row.slice(0, -1);
  return row.split('|').map((cell) => cell.trim());
}

function normalizeInlineMarkdown(text) {
  return String(text || '')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/_([^_\n]+)_/g, '$1')
    .replace(/\\([\\`*_{}[\]()#+\-.!|])/g, '$1')
    .trim();
}

function formatTableRowsToPlainList(headerCells, bodyRows) {
  const headers = headerCells.map((header, idx) => normalizeInlineMarkdown(header) || `列${idx + 1}`);
  return bodyRows
    .map((cells) => {
      const normalizedCells = cells.map((cell) => normalizeInlineMarkdown(cell));
      const pairs = headers.map((header, idx) => `${header}: ${normalizedCells[idx] || '-'}`);
      return `- ${pairs.join('；')}`;
    });
}

function postProcessAssistantContent(content) {
  const stripped = String(content || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '');
  const normalized = stripped.replace(/\r\n/g, '\n');
  if (!normalized.trim()) return '';
  const rawLines = normalized.split('\n');
  const outputLines = [];
  let idx = 0;
  while (idx < rawLines.length) {
    const currentLine = rawLines[idx];
    const nextLine = rawLines[idx + 1];
    const currentCells = parseMarkdownTableRow(currentLine);
    if (currentCells.length > 1 && isMarkdownTableSeparatorLine(nextLine)) {
      const bodyRows = [];
      idx += 2;
      while (idx < rawLines.length) {
        const rowLine = rawLines[idx];
        const rowCells = parseMarkdownTableRow(rowLine);
        if (rowCells.length < 2 || isMarkdownTableSeparatorLine(rowLine)) {
          break;
        }
        bodyRows.push(rowCells);
        idx += 1;
      }
      outputLines.push(...formatTableRowsToPlainList(currentCells, bodyRows));
      continue;
    }
    const plainLine = normalizeInlineMarkdown(currentLine);
    if (/^[-*_]{3,}$/.test(plainLine)) {
      idx += 1;
      continue;
    }
    outputLines.push(plainLine);
    idx += 1;
  }
  return outputLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ============================================================
// Write intent detection and guards
// ============================================================

function _inferCustomersFollowUpCreateIntent(text) {
  const normalized = String(text || '').trim().toLowerCase();
  if (!normalized) return false;
  const hasFollowUpKeyword = /跟进|follow[\s-]?up/.test(normalized);
  const hasCreateKeyword = /新增|增加|创建|添加|记录|记一条|记下/.test(normalized);
  return hasFollowUpKeyword && hasCreateKeyword;
}

function inferCustomersWriteToolByIntent(text) {
  const normalized = String(text || '').trim().toLowerCase();
  if (!normalized) return '';
  const hasCustomer = /客户|customer/.test(normalized);
  if (!hasCustomer) return '';
  const hasListIntent = /^(列出|查看|显示|获取|搜索|查找|看看|找一下|看一下|有哪些|有什么)/.test(normalized) ||
    /列表|清单|目录/.test(normalized);
  if (hasListIntent) return '';
  const hasCreateVerb = /新增|增加|创建|添加|录入|记一条|记下|新建/.test(normalized);
  const hasUpdateVerb = /更新|修改|编辑|变更|调整|改成|改为/.test(normalized);
  if (/跟进|follow[\s-]?up/.test(normalized)) {
    if (hasUpdateVerb) return 'customers.update_follow_up';
    if (hasCreateVerb) return 'customers.create_follow_up';
  }
  if (/联系人|contact/.test(normalized) && hasCreateVerb) {
    return 'customers.add_customer_contact';
  }
  if (/部署|deploy/.test(normalized) && /日志|log/.test(normalized)) {
    if (hasUpdateVerb) return 'customers.update_customer_deploy_log';
    if (hasCreateVerb) return 'customers.create_customer_deploy_log';
  }
  if (/营销|marketing/.test(normalized) && /文档|doc/.test(normalized)) {
    if (hasUpdateVerb) return 'customers.update_marketing_doc';
    if (hasCreateVerb) return 'customers.create_marketing_doc_url';
  }
  if (/批量|batch/.test(normalized) && hasCreateVerb) {
    return 'customers.batch_create_customers';
  }
  if (hasUpdateVerb) {
    return 'customers.update_customer';
  }
  if (hasCreateVerb) {
    return 'customers.create_customer';
  }
  return '';
}

function hasSuccessfulToolCall(toolCalls, name) {
  if (!Array.isArray(toolCalls) || !name) return false;
  return toolCalls.some((item) => item?.name === name && item?.ok === true);
}

function resolveUsageTotalTokens(usage) {
  const u = usage && typeof usage === 'object' ? usage : {};
  const directTotal = Number(u.total_tokens ?? u.totalTokens);
  if (Number.isFinite(directTotal) && directTotal > 0) return Math.floor(directTotal);
  const promptTokens = Number(u.prompt_tokens ?? u.input_tokens ?? u.promptTokens ?? u.inputTokens ?? 0);
  const completionTokens = Number(
    u.completion_tokens ?? u.output_tokens ?? u.completionTokens ?? u.outputTokens ?? 0
  );
  const inferredTotal =
    (Number.isFinite(promptTokens) ? promptTokens : 0) +
    (Number.isFinite(completionTokens) ? completionTokens : 0);
  return inferredTotal > 0 ? Math.floor(inferredTotal) : 0;
}

function enforceNoFakeWriteSuccess(userText, content, toolCalls) {
  const inferredWriteTool = inferCustomersWriteToolByIntent(userText);
  console.log(`[enforceNoFakeWriteSuccess] userText="${userText}", inferredWriteTool="${inferredWriteTool}", toolCalls=${JSON.stringify(toolCalls)}`);
  if (!inferredWriteTool) {
    return String(content || '');
  }
  if (hasSuccessfulToolCall(toolCalls, inferredWriteTool)) {
    return String(content || '');
  }
  return [
    '这次我没有成功执行客户写入操作，所以不会返回"已成功"。',
    `请允许我先调用 customers.list_customers 定位客户，再调用 ${inferredWriteTool} 执行写入。`,
  ].join('\n');
}

// ============================================================
// Main chatWithTools entry point (see JSDoc below)
// ============================================================

/**
 * Run an AI chat with Function Calling support.
 *
 * @param {Object} options
 * @param {Array}  options.messages     - OpenAI-format message array (must include system + user)
 * @param {string} [options.sessionId]  - session key for history recording
 * @param {string} [options.provider]   - preferred AI provider (optional)
 * @param {string} [options.modelName]  - preferred model name (optional)
 * @param {Object} [options.caller]     - { userId, userName, source?, pageAccess? } for tool execution context (source: 'feishu'|'api')
 * @param {string} [options.operation]  - log label, e.g. 'web_chat', 'feishu_ai_chat'
 * @param {string} [options.useModule]  - module key for per-module assignment, e.g. 'product_requirement_doc', 'rd_task_translate'
 * @param {number[]} [options.attachmentIds] - Pending upload ids for the latest user turn (same session)
 * @param {string} [options.requestId]  - optional trace id reused for wallet audit settlement
 * @returns {Promise<{ content: string, provider: string, modelName: string, usage?: object, modelSource?: string }>}
 */
export async function chatWithTools({
  messages,
  sessionId,
  provider,
  modelName,
  tenantId = null,
  caller = {},
  operation = 'chat_with_tools',
  useModule,
  attachmentIds = [],
  requestId,
  onToolProgress,
}) {
  const normalizedProvider = String(provider || '').trim().toLowerCase();
  const normalizedModelName = String(modelName || '').trim();
  const tid = await resolveAiModelTenantId(tenantId);
  await ensureActorInTenant(caller?.userId, tid);

  let aiModelConfig;
  if (normalizedProvider) {
    const resolved = await getActiveConfigForProviderModel(
      tid,
      normalizedProvider,
      normalizedModelName || null
    );
    if (!resolved) {
      throw new Error(`AI model "${normalizedProvider}" is not configured.`);
    }
    aiModelConfig = {
      provider: normalizedProvider,
      apiKey: resolved.apiKey,
      modelName: resolved.model_name,
      baseURL: resolved.base_url,
      _source: resolved._source || 'custom',
      platformModelConfigId: resolved.platform_model_config_id || null,
      billingInputCreditsPer1mTokens: Number(resolved.billing_input_credits_per_1m || 0),
      billingOutputCreditsPer1mTokens: Number(resolved.billing_output_credits_per_1m || 0),
    };
  } else {
    const moduleKey = useModule || (operation === 'web_chat' ? 'web_ai_chat' : operation === 'feishu_ai_chat' ? 'feishu_ai' : null);
    const { model, fromAssignment } = await getAiModelForModule(
      moduleKey,
      () => getActiveAiModel(operation, tenantId),
      operation,
      tenantId
    );
    logger.info('[chatWithTools] Model resolution', {
      moduleKey,
      operation,
      tenantId: tid,
      fromAssignment,
      resolvedProvider: model.provider,
      resolvedModel: model.modelName,
    });
    aiModelConfig = {
      provider: model.provider,
      apiKey: model.apiKey,
      modelName: model.modelName,
      baseURL: model.baseURL,
    };
  }

  let pageAccess = Array.isArray(caller.pageAccess) ? caller.pageAccess : null;
  if (!pageAccess || pageAccess.length === 0) {
    const uid = parseInt(String(caller.userId || '').trim(), 10);
    if (Number.isFinite(uid) && uid > 0 && tid != null) {
      try {
        const cacheKey = `${tid}:${uid}`;
        const resolved = await resolvePermissionsForUserCached(cacheKey, uid);
        pageAccess = resolved?.pageAccess || [];
      } catch (e) {
        logger.error('Failed to resolve pageAccess for tools', e);
        pageAccess = [];
      }
    } else {
      pageAccess = [];
    }
  }

  const toolCtx = {
    userId: String(caller.userId || '1'),
    userName: String(caller.userName || 'AI Assistant'),
    source: caller.source || 'api',
    tenantId: tid,
    pageAccess,
    userRole: caller.userRole || '',
    userRoles: Array.isArray(caller.userRoles) ? caller.userRoles : [],
  };
  let workingMessages = Array.isArray(messages) ? [...messages] : [];
  const uidPersist = parseInt(String(caller.userId || '').trim(), 10);
  const sidPersist = sessionId ? String(sessionId).trim() : '';
  const lastUserIdx = [...workingMessages].map((m, i) => ({ m, i })).filter((x) => x.m?.role === 'user').pop()?.i;
  let lastUserAttachmentIds = [];
  let lastUserPlainText =
    lastUserIdx != null && typeof workingMessages[lastUserIdx]?.content === 'string'
      ? workingMessages[lastUserIdx].content
      : '';

  // Get user's preferred language for i18n system prompt
  const userLang = await getUserPreferredLanguage(caller?.userId, tid);

  if (lastUserIdx != null && sidPersist && Number.isFinite(uidPersist) && uidPersist > 0) {
    const last = { ...workingMessages[lastUserIdx] };
    const fromMsg = Array.isArray(last.attachmentIds) ? last.attachmentIds : [];
    const fromTop = Array.isArray(attachmentIds) ? attachmentIds : [];
    lastUserAttachmentIds = [...new Set([...fromMsg, ...fromTop].map((n) => parseInt(String(n), 10)).filter((n) => Number.isFinite(n) && n > 0))];
    delete last.attachmentIds;
    const userText = typeof last.content === 'string' ? last.content : '';
    lastUserPlainText = userText || lastUserPlainText;
    if (lastUserAttachmentIds.length > 0) {
      last.content = await buildUserContentForModel(userText, lastUserAttachmentIds, uidPersist, sidPersist);
    }
    workingMessages[lastUserIdx] = last;
  }

  const normalizedMessages = normalizeMessagesWithUnifiedSystem(workingMessages, userLang);

  const useSkills = useSkillsLayer();
  const tools = useSkills ? getSkillToolDefinitions() : TOOL_DEFINITIONS;
  let messagesForModel = normalizedMessages;
  if (useSkills) {
    const customersToolNames = tools
      .map((item) => String(item?.function?.name || ''))
      .filter((name) => name.startsWith('customers.'));
    if (customersToolNames.length > 0) {
      const customersGuidance = String(getCustomersMarkdownPlanningGuidance() || '').trim();
      const usageHintsByTool = getCustomersMarkdownToolUsageHints() || {};
      const hintLines = customersToolNames
        .slice(0, 12)
        .map((toolName) => {
          const hint = String(usageHintsByTool[toolName] || '').trim();
          return hint ? `- ${toolName}: ${hint}` : '';
        })
        .filter(Boolean);
      const guidanceChunks = [];
      if (customersGuidance) {
        guidanceChunks.push(`High-level planning guidance:\n${customersGuidance}`);
      }
      if (hintLines.length > 0) {
        guidanceChunks.push(`Tool-specific usage hints:\n${hintLines.join('\n')}`);
      }
      if (guidanceChunks.length > 0) {
        // Merge guidance into the existing system message to avoid 2 system messages issue with MiniMax
        const guidanceContent = `Customers API planning guidance:\n${guidanceChunks.join('\n\n')}`;
        if (messagesForModel.length > 0 && messagesForModel[0]?.role === 'system') {
          messagesForModel[0] = {
            ...messagesForModel[0],
            content: `${messagesForModel[0].content}\n\n${guidanceContent}`,
          };
        } else {
          messagesForModel = [{ role: 'system', content: guidanceContent }, ...messagesForModel];
        }
      }
    }
  }
  const executedToolEnvelopes = [];
  const executeToolFn = useSkills
    ? async (toolName, args) => {
        const envelope = await execute(toolName, args || {}, {
          ...toolCtx,
          latestUserText: lastUserPlainText || '',
        });
        executedToolEnvelopes.push({ toolName, envelope });
        return envelopeToToolResult(envelope);
      }
    : (toolName, args) => executeTool(toolName, args, toolCtx);

  // Decide whether to use tools based on detected intent
  // - If intent is clear (matches module keywords), use tools with that module
  // - If intent is unclear (greeting, small talk), use plain chat without tools
  const recentMsgs = messagesForModel.slice(-2); // last 2 messages for intent detection
  const detectedModules = await detectModules(lastUserPlainText || '', recentMsgs, aiModelConfig);
  const hasClearIntent = detectedModules.length > 0;

  // Phase 3: Provider-aware context window management
  // Use ModelCapabilities registry (from DB) for model-specific limits
  const isMiniMax = aiModelConfig.provider === 'minimax';
  const caps = await getModelCapabilitiesFromDb(aiModelConfig.modelName, aiModelConfig.provider);
  const maxTurns = caps.maxContextTurns || 10;
  const systemMessages = messagesForModel.filter(m => m.role === 'system');
  const nonSystemMessages = messagesForModel.filter(m => m.role !== 'system');

  // Keep system + last N turns (rolling window)
  let messagesToUse = isMiniMax || nonSystemMessages.length > maxTurns
    ? [...systemMessages, ...nonSystemMessages.slice(-maxTurns)]
    : messagesForModel;

  // Phase 3b: Token-based limiting for all models (input + output ≤ 80% of context_window_tokens)
  if (caps.contextWindowTokens) {
    const maxTokens = Math.floor(caps.contextWindowTokens * 0.8);
    let currentTokens = estimateMessagesTokens(messagesToUse);

    if (currentTokens > maxTokens) {
      logger.info('AI: token limit exceeded, trimming messages', {
        provider: aiModelConfig.provider,
        model: aiModelConfig.modelName,
        currentTokens,
        maxTokens,
        originalMessages: messagesToUse.length,
      });

      // Keep system messages, trim non-system from oldest to newest
      const trimmedNonSystem = [];
      for (let i = 0; i < nonSystemMessages.length; i++) {
        const msg = nonSystemMessages[i];
        trimmedNonSystem.unshift(msg); // add to front
        currentTokens = estimateMessagesTokens([...systemMessages, ...trimmedNonSystem]);
        if (currentTokens <= maxTokens) break;
      }

      messagesToUse = [...systemMessages, ...trimmedNonSystem];

      logger.info('AI: messages trimmed', {
        provider: aiModelConfig.provider,
        model: aiModelConfig.modelName,
        trimmedCount: messagesToUse.length,
        finalTokens: estimateMessagesTokens(messagesToUse),
      });
    }
  }

  logger.debug('AI: intent detection', {
    provider: aiModelConfig.provider,
    lastUserMessage: lastUserPlainText,
    detectedModules,
    hasClearIntent,
    messageCountOriginal: messagesForModel.length,
    messageCountToUse: messagesToUse.length,
  });

  // Calculate max_tokens independently from contextWindowTokens
  // maxOutputTokens is the primary cap, contextWindowTokens provides input-aware calculation
  let limitOptions = {};
  if (caps.maxOutputTokens) {
    let effectiveMaxTokens = caps.maxOutputTokens;
    if (caps.contextWindowTokens) {
      // If we have contextWindowTokens, respect the 80% rule but don't go below maxOutputTokens
      const inputTokens = estimateMessagesTokens(messagesToUse);
      const maxTotalTokens = Math.floor(caps.contextWindowTokens * 0.8);
      const tokenBasedLimit = Math.max(1024, maxTotalTokens - inputTokens);
      effectiveMaxTokens = Math.min(effectiveMaxTokens, tokenBasedLimit);
      logger.debug('AI: model max_tokens calculation', {
        provider: aiModelConfig.provider,
        model: aiModelConfig.modelName,
        inputTokens,
        maxTotalTokens,
        tokenBasedLimit,
        finalMaxTokens: effectiveMaxTokens,
      });
    }
    limitOptions = { max_tokens: effectiveMaxTokens };
  }

  let result;
  let selectedTools = [];
  let usedSemanticSelection = false;
  let semanticSelectionFromMemory = false;

  // Try semantic tool selection first (when enabled and not MiniMax)
  const useSemanticSelection = isSemanticSelectionEnabled() && !isMiniMax && lastUserPlainText;

  if (useSemanticSelection) {
    const semanticResult = await selectToolsByQuery(lastUserPlainText, tools, {
      tenantId: tid,
      modelName: aiModelConfig.modelName,
      provider: aiModelConfig.provider,
    });

    if (!semanticResult.fallbackUsed && semanticResult.tools.length > 0) {
      selectedTools = semanticResult.tools;
      usedSemanticSelection = true;
      semanticSelectionFromMemory = semanticResult.fromMemory || false;
      
      logger.info('AI: Using semantic tool selection', {
        toolCount: selectedTools.length,
        maxScore: semanticResult.scores[0] || 0,
        fromMemory: semanticResult.fromMemory,
      });

      result = await callAiModelWithTools(
        aiModelConfig,
        messagesToUse,
        selectedTools,
        executeToolFn,
        { temperature: 0, returnMetadata: true, _meta: { operation, requestId }, onToolProgress, ...limitOptions }
      );
    } else {
      logger.debug('AI: Semantic selection fallback', {
        reason: semanticResult.reason || 'unknown',
        fallbackUsed: semanticResult.fallbackUsed,
      });
    }
  }

  // Fall back to legacy module detection if semantic selection not used or failed
  if (!result) {
    if (isMiniMax) {
      if (hasClearIntent) {
        // Smart intent filtering: match specific tools based on user message keywords
        const intentFilteredTools = filterToolsByIntent(lastUserPlainText || '', tools);
        if (intentFilteredTools.length > 0) {
          // Specific intent matched - use only matched tools (much smaller context)
          logger.info('AI: MiniMax using intent-matched tools', {
            modules: detectedModules,
            toolCount: intentFilteredTools.length,
            matchedTools: intentFilteredTools.map(t => t.function.name),
          });
          result = await callAiModelWithTools(
            aiModelConfig,
            messagesToUse,
            intentFilteredTools,
            executeToolFn,
            { temperature: 0, returnMetadata: true, _meta: { operation, requestId }, onToolProgress, ...limitOptions }
          );
        } else {
          // No specific intent matched - fall back to module-level tools
          const filteredTools = getModuleTools(tools, detectedModules);
          logger.info('AI: MiniMax using module tools (fallback)', { modules: detectedModules, toolCount: filteredTools.length });
          result = await callAiModelWithTools(
            aiModelConfig,
            messagesToUse,
            filteredTools,
            executeToolFn,
            { temperature: 0, returnMetadata: true, _meta: { operation, requestId }, onToolProgress, ...limitOptions }
          );
        }
      } else {
        // Unclear intent: plain chat without tools
        logger.info('AI: MiniMax plain chat (intent unclear)');
        result = await callAiModel(
          aiModelConfig,
          messagesToUse,
          { temperature: 0, returnMetadata: true, _meta: { operation, requestId }, ...limitOptions }
        );
      }
    } else {
      // Phase 3: Harmonized unclear-intent handling across providers
      // When intent is unclear, use a consistent set of common tools instead of just tickets
      // Excludes admin-only modules: cloud_billing, tenant_settings
      const COMMON_TOOLS_FOR_UNCLEAR_INTENT = [
        'tickets', 'tasks', 'customers', 'members', 'rd_projects', 'runner', 'qa',
        'knowledge', 'recruitment', 'product_roadmap', 'sales_projects',
        'technical_center_runner', 'email', 'expense_reports', 'expenses',
        'invoices', 'loans_writeoffs', 'counterparties',
      ];
      const modules = hasClearIntent ? detectedModules : COMMON_TOOLS_FOR_UNCLEAR_INTENT;
      const filteredTools = getModuleTools(tools, modules);
      
      logger.debug('AI: Non-MiniMax tool selection (legacy)', {
        hasClearIntent,
        modules,
        toolCount: filteredTools.length,
      });
      
      result = await callAiModelWithTools(
        aiModelConfig,
        messagesToUse, // Use provider-aware context window
        filteredTools,
        executeToolFn,
        { temperature: 0, returnMetadata: true, _meta: { operation, requestId }, onToolProgress, ...limitOptions }
      );
    }
  }

  console.log(`[chatWithTools] before enforceNoFakeWriteSuccess:
    lastUserPlainText="${lastUserPlainText}"
    result.content="${(result?.content || '').substring(0, 200)}"
    result.toolCalls=${JSON.stringify(result?.toolCalls || [])}
  `);
  const guardedContent = enforceNoFakeWriteSuccess(
    lastUserPlainText,
    result?.content || '',
    result?.toolCalls || []
  );
  console.log(`[chatWithTools] after enforceNoFakeWriteSuccess: guardedContent="${guardedContent.substring(0, 200)}"`);
  
  // Hard guard: if user asked for internal data but no tools were called, block fabricated response
  const finalGuardedContent = enforceNoFabricatedData(
    lastUserPlainText,
    guardedContent,
    result?.toolCalls || [],
    userLang
  );
  console.log(`[chatWithTools] after enforceNoFabricatedData: finalGuardedContent="${finalGuardedContent.substring(0, 200)}"`);
  
  // Specific deterministic formatters for common data types
  const deterministicMembersContent = formatMembersListFromToolData(
    lastUserPlainText,
    executedToolEnvelopes,
    userLang
  );
  if (deterministicMembersContent) {
    console.log(`[chatWithTools] overriding model content with deterministic members list (tool-derived)`);
  }
  const deterministicCustomersContent = formatCustomersListFromToolData(
    lastUserPlainText,
    executedToolEnvelopes,
    userLang
  );
  if (deterministicCustomersContent) {
    console.log(`[chatWithTools] overriding model content with deterministic customers list (tool-derived)`);
  }

  // Generic guard for ALL data-fetching tools:
  // If any data tool was called and returned empty/error, show "no data" instead of LLM response
  const genericDataGuard = enforceNoFabricationFromToolResults(
    executedToolEnvelopes,
    finalGuardedContent,
    userLang
  );
  if (genericDataGuard) {
    console.log(`[chatWithTools] generic data guard triggered: ${genericDataGuard.substring(0, 100)}`);
  }

  // Priority: specific formatters > generic guard > LLM response
  const content = postProcessAssistantContent(
    deterministicCustomersContent || deterministicMembersContent || genericDataGuard || finalGuardedContent
  );

  if (resolveUsageTotalTokens(result?.usage || {}) > 0) {
    try {
      await recordPlatformAiUsageCharge({
        tenantId: tid,
        requestId,
        userId: caller.userId,
        operation,
        aiModel: {
          provider: result?.provider || aiModelConfig.provider,
          modelName: result?.modelName || aiModelConfig.modelName,
          _source: result?.modelSource || aiModelConfig._source,
          platformModelConfigId: result?.platformModelConfigId || aiModelConfig.platformModelConfigId,
          billingInputCreditsPer1mTokens:
            result?.billingInputCreditsPer1mTokens ?? aiModelConfig.billingInputCreditsPer1mTokens,
          billingOutputCreditsPer1mTokens:
            result?.billingOutputCreditsPer1mTokens ?? aiModelConfig.billingOutputCreditsPer1mTokens,
        },
        usage: result?.usage || {},
      });
    } catch (e) {
      logger.error('Failed to record wallet AI usage charge', e);
    }
  }

  if (sessionId) {
    const userMessage = normalizedMessages.slice().reverse().find((m) => m?.role === 'user');
    const userContent = userMessage?.content;
    const hasUserPayload =
      (typeof userContent === 'string' && userContent.trim() !== '') ||
      (Array.isArray(userContent) && userContent.length > 0);
    if (hasUserPayload) {
      const flatText = flattenContentForStorage(userContent);
      const userName = String(caller.userName || '').trim() || null;
      let contentJson = null;
      if (lastUserAttachmentIds.length > 0) {
        const ph = lastUserAttachmentIds.map(() => '?').join(',');
        const [attMeta] = await pool.query(
          `SELECT id, oss_object_key, original_file_name, mime_type
           FROM ai_chat_attachments
           WHERE id IN (${ph}) AND user_id = ? AND session_id = ?
             AND tenant_id <=> ?`,
          [...lastUserAttachmentIds, uidPersist, sidPersist, tid]
        );
        contentJson = JSON.stringify({
          userText: lastUserPlainText,
          attachmentIds: lastUserAttachmentIds,
          attachments: (attMeta || []).map((r) => ({
            id: r.id,
            ossObjectKey: r.oss_object_key,
            originalFileName: r.original_file_name,
            mimeType: r.mime_type,
          })),
        });
      }
      try {
        const [ins] = await pool.query(
          `INSERT INTO chat_history (tenant_id, session_id, user_id, user_name, role, content, content_json, provider)
           VALUES (?, ?, ?, ?, 'user', ?, ?, ?)`,
          [
            tid,
            sessionId,
            Number.isFinite(uidPersist) && uidPersist > 0 ? uidPersist : null,
            userName,
            flatText,
            contentJson,
            aiModelConfig.provider,
          ]
        );
        const hid = ins?.insertId;
        if (hid && lastUserAttachmentIds.length > 0) {
          await linkAttachmentsToMessage(lastUserAttachmentIds, hid, uidPersist, sidPersist);
        }
      } catch (e) {
        logger.error('Failed to save user history', e);
      }
    }
    await pool.query(
      `INSERT INTO chat_history (tenant_id, session_id, user_id, user_name, role, content, content_json, provider)
       VALUES (?, ?, ?, ?, 'assistant', ?, NULL, ?)`,
      [
        tid,
        sessionId,
        Number.isFinite(uidPersist) && uidPersist > 0 ? uidPersist : null,
        String(caller.userName || '').trim() || null,
        String(content || ''),
        aiModelConfig.provider,
      ]
    ).catch((e) => logger.error('Failed to save assistant history', e));
  }

  // Learning loop: Record outcome for semantic tool selection memory
  if (usedSemanticSelection && tid && isMemoryEnabled() && !semanticSelectionFromMemory) {
    const toolsActuallyCalled = (result?.toolCalls || []).map(tc => tc?.function?.name).filter(Boolean);
    const selectedToolNames = selectedTools.map(t => t?.function?.name).filter(Boolean);
    const selectionSuccess = selectedToolNames.some(name => toolsActuallyCalled.includes(name));
    
    recordMemoryOutcome(tid, lastUserPlainText, selectionSuccess).catch(err => {
      logger.warn('AI: Failed to record memory outcome', { error: err?.message });
    });
    
    logger.debug('AI: Memory learning outcome', {
      selectionSuccess,
      toolsActuallyCalled: toolsActuallyCalled.length,
      selectedTools: selectedToolNames.length,
    });
  }

  return {
    content: content || '',
    provider: result?.provider || aiModelConfig.provider,
    modelName: result?.modelName || aiModelConfig.modelName,
    usage: result?.usage || undefined,
    modelSource: result?.modelSource || aiModelConfig._source || 'custom',
    toolCalls: Array.isArray(result?.toolCalls) ? result.toolCalls : [],
    toolCallCount: Number(result?.toolCallCount || 0),
  };
}
