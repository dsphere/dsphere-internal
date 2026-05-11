/**
 * 飞书自动回复服务
 * 管理自动回复规则的 CRUD、匹配和执行
 */

import prisma from '../../utils/prisma.js';
import { createFeishuLogger } from './feishu.logger.js';

const logger = createFeishuLogger('feishu-auto-reply-service');

const _processedEventIds = new Map();
const _isSenderBot = false;
const _mentions = [];
const _parsedCommand = { type: null };

/**
 * 获取所有规则
 * @param {boolean} enabledOnly 是否只获取启用的规则
 * @param {string|number|null} tenantId 可选的租户ID
 * @returns {Promise<Array>} 规则列表
 */
export async function getRules(enabledOnly = false, tenantId = null) {
  try {
    const where = { ...(enabledOnly ? { enabled: true } : {}), ...(tenantId ? { tenant_id: tenantId } : {}) };
    const rules = await prisma.feishu_auto_reply_rules.findMany({
      where,
      orderBy: [
        { priority: 'desc' },
        { created_at: 'asc' }
      ]
    });

    return rules.map(rule => ({
      ...rule,
      keywords: parseJsonField(rule.keywords, []),
      template_vars: parseJsonField(rule.template_vars, {})
    }));
  } catch (error) {
    logger.error('[FEISHU_AUTOREPLY] 获取规则失败:', error);
    throw error;
  }
}

/**
 * 获取单条规则
 * @param {number} id 规则ID
 * @param {string|number|null} tenantId 可选的租户ID
 * @returns {Promise<Object|null>} 规则对象
 */
export async function getRuleById(id, tenantId = null) {
  try {
    const where = { id: parseInt(id) };
    if (tenantId) {
      where.tenant_id = tenantId;
    }
    const rule = await prisma.feishu_auto_reply_rules.findUnique({
      where
    });

    if (!rule) return null;

    return {
      ...rule,
      keywords: parseJsonField(rule.keywords, []),
      template_vars: parseJsonField(rule.template_vars, {})
    };
  } catch (error) {
    logger.error('[FEISHU_AUTOREPLY] 获取规则失败:', error);
    throw error;
  }
}

/**
 * 创建规则
 * @param {Object} data 规则数据
 * @returns {Promise<Object>} 创建的规则
 */
export async function createRule(data) {
  try {
    const rule = await prisma.feishu_auto_reply_rules.create({
      data: {
        name: data.name,
        description: data.description || null,
        keywords: JSON.stringify(data.keywords || []),
        match_type: data.match_type || 'contains',
        reply_type: data.reply_type,
        reply_content: data.reply_content || null,
        template_id: data.template_id || null,
        template_vars: JSON.stringify(data.template_vars || {}),
        enabled: data.enabled !== false,
        priority: data.priority || 100,
        created_by: data.created_by || null
      }
    });

    logger.info(`[FEISHU_AUTOREPLY] 创建规则成功: ${rule.id} - ${rule.name}`);

    return {
      ...rule,
      keywords: parseJsonField(rule.keywords, []),
      template_vars: parseJsonField(rule.template_vars, {})
    };
  } catch (error) {
    logger.error('[FEISHU_AUTOREPLY] 创建规则失败:', error);
    throw error;
  }
}

/**
 * 更新规则
 * @param {number} id 规则ID
 * @param {Object} data 更新数据
 * @returns {Promise<Object>} 更新后的规则
 */
export async function updateRule(id, data) {
  try {
    const updateData = {
      updated_at: new Date()
    };

    if (data.name !== undefined) updateData.name = data.name;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.keywords !== undefined) updateData.keywords = JSON.stringify(data.keywords);
    if (data.match_type !== undefined) updateData.match_type = data.match_type;
    if (data.reply_type !== undefined) updateData.reply_type = data.reply_type;
    if (data.reply_content !== undefined) updateData.reply_content = data.reply_content;
    if (data.template_id !== undefined) updateData.template_id = data.template_id;
    if (data.template_vars !== undefined) updateData.template_vars = JSON.stringify(data.template_vars);
    if (data.enabled !== undefined) updateData.enabled = data.enabled;
    if (data.priority !== undefined) updateData.priority = data.priority;
    if (data.updated_by !== undefined) updateData.updated_by = data.updated_by;

    const rule = await prisma.feishu_auto_reply_rules.update({
      where: { id: parseInt(id) },
      data: updateData
    });

    logger.info(`[FEISHU_AUTOREPLY] 更新规则成功: ${rule.id} - ${rule.name}`);

    return {
      ...rule,
      keywords: parseJsonField(rule.keywords, []),
      template_vars: parseJsonField(rule.template_vars, {})
    };
  } catch (error) {
    logger.error('[FEISHU_AUTOREPLY] 更新规则失败:', error);
    throw error;
  }
}

/**
 * 删除规则
 * @param {number} id 规则ID
 * @returns {Promise<boolean>} 是否删除成功
 */
export async function deleteRule(id) {
  try {
    await prisma.feishu_auto_reply_rules.delete({
      where: { id: parseInt(id) }
    });

    logger.info(`[FEISHU_AUTOREPLY] 删除规则成功: ${id}`);
    return true;
  } catch (error) {
    logger.error('[FEISHU_AUTOREPLY] 删除规则失败:', error);
    throw error;
  }
}

/**
 * 切换规则启用状态
 * @param {number} id 规则ID
 * @param {boolean} enabled 是否启用
 * @returns {Promise<Object>} 更新后的规则
 */
export async function toggleRule(id, enabled) {
  return updateRule(id, { enabled, updated_by: null });
}

/**
 * 匹配规则
 * @param {string} text 消息文本
 * @param {string|number|null} tenantId 可选的租户ID
 * @returns {Promise<Object|null>} 匹配的规则或 null
 */
export async function matchRule(text, tenantId = null) {
  try {
    // 获取所有启用的规则，按优先级排序
    const rules = await getRules(true, tenantId);

    for (const rule of rules) {
      if (matchKeyword(text, rule)) {
        logger.info(`[FEISHU_AUTOREPLY] 匹配规则成功: ${rule.id} - ${rule.name}`);
        return rule;
      }
    }

    return null;
  } catch (error) {
    logger.error('[FEISHU_AUTOREPLY] 匹配规则失败:', error);
    return null;
  }
}

/**
 * 关键字匹配
 * @param {string} text 消息文本
 * @param {Object} rule 规则对象
 * @returns {boolean} 是否匹配
 */
function matchKeyword(text, rule) {
  const keywords = rule.keywords || [];
  const lowerText = text.toLowerCase().trim();

  for (const keyword of keywords) {
    const lowerKeyword = keyword.toLowerCase();

    switch (rule.match_type) {
      case 'exact':
        // 精确匹配
        if (lowerText === lowerKeyword) {
          return true;
        }
        break;

      case 'contains':
        // 包含匹配
        if (lowerText.includes(lowerKeyword)) {
          return true;
        }
        break;

      case 'regex':
        // 正则匹配
        try {
          const regex = new RegExp(keyword, 'i');
          if (regex.test(text)) {
            return true;
          }
        } catch {
          logger.warn(`[FEISHU_AUTOREPLY] 无效的正则表达式: ${keyword}`);
        }
        break;

      default:
        // 默认包含匹配
        if (lowerText.includes(lowerKeyword)) {
          return true;
        }
    }
  }

  return false;
}

/**
 * 执行回复
 * @param {Object} rule 规则对象
 * @param {Object} context 上下文信息
 * @returns {Promise<Object>} 回复内容
 */
export async function executeReply(rule, context) {
  try {
    switch (rule.reply_type) {
      case 'text':
        return {
          type: 'text',
          content: await buildTextReply(rule, context)
        };

      case 'card':
        return {
          type: 'interactive',
          content: await buildCardReply(rule, context)
        };

      case 'template':
        return {
          type: 'template',
          content: await buildTemplateReply(rule, context)
        };

      default:
        return {
          type: 'text',
          content: '功能开发中...'
        };
    }
  } catch (error) {
    logger.error('[FEISHU_AUTOREPLY] 执行回复失败:', error);
    return {
      type: 'text',
      content: '回复处理失败，请稍后重试。'
    };
  }
}

/**
 * 构建文本回复
 * @param {Object} rule 规则对象
 * @param {Object} context 上下文
 * @returns {Promise<string>} 回复文本
 */
async function buildTextReply(rule, context) {
  let content = rule.reply_content || '';

  // 替换变量
  content = replaceVariables(content, context);

  return content;
}

/**
 * 构建卡片回复
 * @param {Object} rule 规则对象
 * @param {Object} context 上下文
 * @returns {Promise<Object>} 卡片内容
 */
async function buildCardReply(rule, context) {
  try {
    let cardContent = rule.reply_content;

    // 如果是字符串，解析为 JSON
    if (typeof cardContent === 'string') {
      cardContent = JSON.parse(cardContent);
    }

    // 替换变量
    const cardJson = JSON.stringify(cardContent);
    const replacedJson = replaceVariables(cardJson, context);

    return JSON.parse(replacedJson);
  } catch (error) {
    logger.error('[FEISHU_AUTOREPLY] 构建卡片回复失败:', error);
    return {
      config: { wide_screen_mode: true },
      elements: [
        {
          tag: 'div',
          text: { tag: 'plain_text', content: '卡片格式错误' }
        }
      ]
    };
  }
}

/**
 * 构建模板回复
 * @param {Object} rule 规则对象
 * @param {Object} context 上下文
 * @returns {Promise<Object>} 模板内容
 */
async function buildTemplateReply(rule, context) {
  const templateId = rule.template_id;
  const templateVars = rule.template_vars || {};

  // 构建模板变量
  const variables = {};
  for (const [key, value] of Object.entries(templateVars)) {
    // 如果值是变量引用（如 {{ticket_id}}），从上下文获取
    if (typeof value === 'string' && value.startsWith('{{') && value.endsWith('}}')) {
      const varName = value.slice(2, -2).trim();
      variables[key] = context[varName] || '';
    } else {
      variables[key] = replaceVariables(String(value), context);
    }
  }

  return {
    type: 'template',
    data: {
      template_id: templateId,
      template_variable: variables
    }
  };
}

/**
 * 替换变量
 * @param {string} content 内容
 * @param {Object} context 上下文
 * @returns {string} 替换后的内容
 */
function replaceVariables(content, context) {
  if (!content || typeof content !== 'string') return content;

  // 获取当前时间
  const now = new Date();
  const defaultVars = {
    current_time: now.toLocaleString('zh-CN'),
    current_date: now.toLocaleDateString('zh-CN'),
    ticket_id: context.ticket?.id || '',
    ticket_title: context.ticket?.title || '',
    ticket_status: context.ticket?.status || '',
    ticket_url: context.ticketUrl || '',
    user_name: context.userName || '用户'
  };

  const allVars = { ...defaultVars, ...context };

  // 替换 {{variable}} 格式的变量
  return content.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    return allVars[key] !== undefined ? allVars[key] : match;
  });
}

/**
 * 解析 JSON 字段
 * @param {string} value JSON 字符串
 * @param {*} defaultValue 默认值
 * @returns {*} 解析结果
 */
function parseJsonField(value, defaultValue) {
  if (!value) return defaultValue;
  if (typeof value !== 'string') return value;

  try {
    return JSON.parse(value);
  } catch {
    return defaultValue;
  }
}

export default {
  getRules,
  getRuleById,
  createRule,
  updateRule,
  deleteRule,
  toggleRule,
  matchRule,
  executeReply
};
