/**
 * AI Chat Suggestions Service
 * Handles CRUD operations and LLM-based suggestion generation
 */
import pool from '../../db.js';
import { callAiModel, getAiModelForModule, getActiveAiModel } from '../../utils/aiModelHelper.js';

const MODULE_DISTRIBUTION = [
  { module: 'tickets', count: 2 },
  { module: 'customers', count: 2 },
  { module: 'knowledge', count: 2 },
  { module: 'qa', count: 1 },
  { module: 'rd_projects', count: 1 },
  { module: 'members', count: 1 },
  { module: 'tasks', count: 1 },
];

const MODULE_KEYWORDS = {
  tickets: '工单(tickets)、问题追踪、bug列表',
  customers: '客户(customer)、联系人、销售跟进',
  knowledge: '知识库(knowledge)、问答、文档',
  qa: '测试用例(test case)、QA、质量',
  rd_projects: 'R&D项目、研发任务(task)',
  members: '成员(member)、员工、权限',
  tasks: '待办任务(todo)、清单',
};

const SUGGESTION_REFRESH_INTERVAL_MS = 2 * 60 * 60 * 1000; // 2 hours

const DEFAULT_SUGGESTIONS = {
  zh: [
    { module: 'tickets', text: '查看我的待处理工单' },
    { module: 'tickets', text: '查看高优先级工单' },
    { module: 'customers', text: '列出最近添加的客户' },
    { module: 'customers', text: '查看客户跟进情况' },
    { module: 'knowledge', text: '搜索知识库文档' },
    { module: 'knowledge', text: '查看热门问答' },
    { module: 'qa', text: '查看测试用例' },
    { module: 'rd_projects', text: '查看R&D项目进度' },
    { module: 'members', text: '查看团队成员' },
    { module: 'tasks', text: '查看我的待办任务' },
  ],
  en: [
    { module: 'tickets', text: 'Show my open tickets' },
    { module: 'tickets', text: 'Show high priority tickets' },
    { module: 'customers', text: 'List recent customers' },
    { module: 'customers', text: 'Check customer follow-ups' },
    { module: 'knowledge', text: 'Search knowledge base' },
    { module: 'knowledge', text: 'View popular Q&A' },
    { module: 'qa', text: 'View test cases' },
    { module: 'rd_projects', text: 'Check R&D project progress' },
    { module: 'members', text: 'View team members' },
    { module: 'tasks', text: 'View my todo list' },
  ],
};

/**
 * Get active suggestions for a tenant
 * @param {string|null} tenantId
 * @param {string} language - 'zh' or 'en'
 * @param {number} limit - max suggestions to return
 * @returns {Promise<Array>}
 */
export async function getActiveSuggestions(tenantId, language = 'zh', limit = 10) {
  const [rows] = await pool.query(
    `SELECT id, text, module, language, weight, click_count
     FROM ai_chat_suggestions
     WHERE tenant_id <=> ? AND is_active = 1 AND language = ?
     ORDER BY weight DESC, click_count DESC, RAND()
     LIMIT ?`,
    [tenantId, language, limit]
  );
  return rows || [];
}

/**
 * Record a suggestion click and update weight
 * @param {string|null} tenantId
 * @param {number} userId
 * @param {number} suggestionId
 */
export async function recordSuggestionClick(tenantId, userId, suggestionId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Insert click record
    await conn.query(
      `INSERT INTO ai_chat_suggestion_clicks (tenant_id, user_id, suggestion_id, created_at)
       VALUES (?, ?, ?, NOW())`,
      [tenantId, userId, suggestionId]
    );

    // Update suggestion weight and click_count
    await conn.query(
      `UPDATE ai_chat_suggestions
       SET click_count = click_count + 1,
           weight = weight + 1,
           updated_at = NOW()
       WHERE id = ?`,
      [suggestionId]
    );

    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

/**
 * Generate new suggestions using LLM
 * @param {string|null} tenantId
 * @param {string} language - 'zh' or 'en'
 */
export async function refreshSuggestions(tenantId, language = 'zh') {
  console.log(`[aiChatSuggestions] refreshSuggestions called - tenantId=${tenantId}, language=${language}`);

  const moduleList = MODULE_DISTRIBUTION.map(m => `- ${m.module}: ${MODULE_KEYWORDS[m.module]}`).join('\n');

  const prompt = language === 'en'
    ? `You are an AI assistant. Generate short questions (within 15 words each) users might ask for each module.

Modules:
${moduleList}

Requirements:
- Generate ${MODULE_DISTRIBUTION.map(m => `${m.count} for ${m.module}`).join(', ')}
- Questions should be specific and related to actual functionality
- Do NOT suggest weather, calendar, or unrelated topics
- Return ONLY questions, one per line
- Format: "module: question"

Example:
tickets: Show my open tickets with high priority
customers: List all customers added this week`
    : `你是一个 AI 助手。根据以下模块生成用户可能想问的简短问题（15 字以内）。

可用模块：
${moduleList}

要求：
- 每个模块生成 1-2 个问题，共 10 个问题
- 问题要具体、与实际功能相关
- 不要生成天气、日历等无关问题
- 只返回问题列表，每行一个
- 格式："模块名: 问题"

示例：
tickets: 查看我的待处理工单
customers: 列出最近添加的客户`;

  // Get AI model
  let aiModel;
  try {
    const { model } = await getAiModelForModule(
      'web_ai_chat',
      () => getActiveAiModel('web_ai_chat', tenantId),
      'web_ai_chat',
      tenantId
    );
    aiModel = model;
  } catch (error) {
    console.error('[aiChatSuggestions] Failed to get AI model:', error?.message);
    throw new Error('No AI model available');
  }

  console.log(`[aiChatSuggestions] Calling LLM with model=${aiModel}`);
  const suggestions = [];

  const response = await callAiModel(
    aiModel,
    [{ role: 'user', content: prompt }],
    { temperature: 0.3, max_tokens: 1000 }
  );

  const content = response?.content?.trim() || '';
  console.log(`[aiChatSuggestions] LLM response content length=${content.length}, content=${content.substring(0, 200)}`);

  if (!content) {
    console.log(`[aiChatSuggestions] LLM returned empty, using default suggestions`);
    // Fall back to default suggestions if LLM failed
    const defaults = DEFAULT_SUGGESTIONS[language] || DEFAULT_SUGGESTIONS.zh;
    suggestions.push(...defaults.map(s => ({ ...s, language })));
  } else {
    // Parse suggestions from LLM response
    const lines = content.split('\n').filter(l => l.trim());
    console.log(`[aiChatSuggestions] Parsed ${lines.length} lines from LLM response`);

    for (const line of lines) {
      // Try to extract module and question
      const match = line.match(/^(tickets|customers|knowledge|qa|rd_projects|members|tasks)[\s:：]+(.+)/i);
      if (match) {
        const module = match[1].toLowerCase();
        const text = match[2].trim();
        if (text && text.length <= 200) {
          suggestions.push({ module, text, language });
        }
      }
    }

    // If parsing failed, try line-by-line with any module pattern
    if (suggestions.length === 0) {
      console.log(`[aiChatSuggestions] First parse failed, trying fallback parsing`);
      for (const line of lines) {
        const text = line.replace(/^(tickets|customers|knowledge|qa|rd_projects|members|tasks)[\s:：]*/i, '').trim();
        if (text && text.length <= 200 && text.length >= 5) {
          // Assign to a random module from distribution
          const moduleConfig = MODULE_DISTRIBUTION[suggestions.length % MODULE_DISTRIBUTION.length];
          suggestions.push({ module: moduleConfig.module, text, language });
        }
      }
    }
    console.log(`[aiChatSuggestions] Total parsed suggestions: ${suggestions.length}`);
  }

  // Insert suggestions into database
  if (suggestions.length === 0) {
    throw new Error('Failed to parse any suggestions from LLM response');
  }

  console.log(`[aiChatSuggestions] Inserting ${suggestions.length} suggestions into database`);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Deactivate old suggestions for this tenant/language
    await conn.query(
      `UPDATE ai_chat_suggestions SET is_active = 0 WHERE tenant_id <=> ? AND language = ?`,
      [tenantId, language]
    );

    // Insert new suggestions
    for (const s of suggestions) {
      await conn.query(
        `INSERT INTO ai_chat_suggestions (tenant_id, text, module, language, weight, click_count, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, 0, 0, 1, NOW(), NOW())`,
        [tenantId, s.text, s.module, s.language]
      );
    }

    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }

  return suggestions;
}

/**
 * Check if suggestions need refresh
 * @param {string|null} tenantId
 * @param {string} language
 * @returns {Promise<boolean>}
 */
export async function needsSuggestionRefresh(tenantId, language = 'zh') {
  const [rows] = await pool.query(
    `SELECT MAX(created_at) as latest_created
     FROM ai_chat_suggestions
     WHERE tenant_id <=> ? AND language = ? AND is_active = 1`,
    [tenantId, language]
  );

  if (!rows || !rows[0]?.latest_created) {
    return true;
  }

  const latestCreated = new Date(rows[0].latest_created).getTime();
  const now = Date.now();
  return (now - latestCreated) > SUGGESTION_REFRESH_INTERVAL_MS;
}

/**
 * Get suggestion statistics for a tenant
 * @param {string|null} tenantId
 */
export async function getSuggestionStats(tenantId) {
  const [byModule] = await pool.query(
    `SELECT module, COUNT(*) as total, SUM(click_count) as clicks
     FROM ai_chat_suggestions
     WHERE tenant_id <=> ? AND is_active = 1
     GROUP BY module`,
    [tenantId]
  );

  const [topClicked] = await pool.query(
    `SELECT id, text, module, click_count
     FROM ai_chat_suggestions
     WHERE tenant_id <=> ?
     ORDER BY click_count DESC
     LIMIT 10`,
    [tenantId]
  );

  return { byModule: byModule || [], topClicked: topClicked || [] };
}
