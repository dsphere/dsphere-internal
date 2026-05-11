/**
 * 飞书API客户端封装
 * 提供飞书开放平台API的统一访问接口
 */

import crypto from 'crypto';
import fetch from 'node-fetch';
import TurndownService from 'turndown';
import { createFeishuLogger } from './feishu.logger.js';

// 初始化Turndown服务（HTML转Markdown）
const turndownService = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-'
});

/**
 * HTML转Markdown
 * @param {string} html HTML内容
 * @returns {string} Markdown内容
 */
function htmlToMarkdown(html) {
  if (!html) return '';
  try {
    // 检查是否是HTML格式（包含HTML标签）
    if (/<[^>]+>/.test(html)) {
      return turndownService.turndown(html);
    }
    // 如果不是HTML，直接返回
    return html;
  } catch {
    // 转换失败时返回原始内容
    return html;
  }
}

const logger = createFeishuLogger('feishu-client');

/** 脱敏 app_secret：仅前 4 位 + ****，便于确认所用凭证而不泄露完整值 */
function maskAppSecret(s) {
  if (!s) return 'NOT_SET';
  return s.length >= 4 ? `${s.substring(0, 4)}****` : '****';
}

// Grep标记常量
const LOG_TAG = {
  INIT: '[FEISHU_INIT]',
  TOKEN_START: '[FEISHU_TOKEN_START]',
  TOKEN_END: '[FEISHU_TOKEN_END]',
  TOKEN_ERROR: '[FEISHU_TOKEN_ERROR]',
  API_START: '[FEISHU_API_START]',
  API_END: '[FEISHU_API_END]',
  API_ERROR: '[FEISHU_API_ERROR]',
  GROUP_START: '[FEISHU_GROUP_START]',
  GROUP_END: '[FEISHU_GROUP_END]',
  GROUP_ERROR: '[FEISHU_GROUP_ERROR]',
  USER_QUERY_START: '[FEISHU_USER_QUERY_START]',
  USER_QUERY_END: '[FEISHU_USER_QUERY_END]',
  USER_QUERY_ERROR: '[FEISHU_USER_QUERY_ERROR]',
  INVITE_START: '[FEISHU_INVITE_START]',
  INVITE_END: '[FEISHU_INVITE_END]',
  INVITE_ERROR: '[FEISHU_INVITE_ERROR]',
  ANNOUNCEMENT_START: '[FEISHU_ANNOUNCEMENT_START]',
  ANNOUNCEMENT_END: '[FEISHU_ANNOUNCEMENT_END]',
  MESSAGE_START: '[FEISHU_MESSAGE_START]',
  MESSAGE_END: '[FEISHU_MESSAGE_END]',
  MESSAGE_ERROR: '[FEISHU_MESSAGE_ERROR]'
};

class FeishuClient {
  constructor() {
    // 飞书配置统一从数据库读取，不在构造函数中从环境变量加载
    this.appId = '';
    this.appSecret = '';
    this.encryptKey = '';
    this.verificationToken = '';
    this.baseUrl = 'https://open.feishu.cn/open-apis';
    this.accessToken = null;
    this.tokenExpireTime = null;
    /** app_access_token（部分登录相关接口需用 app token 而非 tenant token） */
    this.appAccessToken = null;
    this.appTokenExpireTime = null;

    logger.info(`${LOG_TAG.INIT} 飞书客户端初始化（配置将从数据库加载）`);
  }

  /**
   * 重新初始化客户端（配置更新后调用）
   * @param {Object} config 新的配置
   */
  async reinitialize(config) {
    logger.info(`${LOG_TAG.INIT} 重新初始化飞书客户端，使用的凭证（用于确认 token 来源）`, {
      appId: config.feishu_app_id || 'NOT_SET',
      appSecret: maskAppSecret(config.feishu_app_secret),
      hasEncryptKey: !!config.feishu_encrypt_key
    });

    this.appId = config.feishu_app_id || this.appId;
    this.appSecret = config.feishu_app_secret || this.appSecret;
    this.encryptKey = config.feishu_encrypt_key || this.encryptKey;
    this.verificationToken = config.feishu_verification_token || this.verificationToken;
    
    // 重置 token，下次请求时重新获取
    this.accessToken = null;
    this.tokenExpireTime = null;
    this.appAccessToken = null;
    this.appTokenExpireTime = null;

    // 尝试获取 token 以验证配置；失败不抛错，避免「保存设置」因 secret 错误而整次失败（用户可稍后在飞书控制台修正后再次保存，或通过「测试连接」查看错误）
    try {
      await this.getTenantAccessToken();
      logger.info(`${LOG_TAG.INIT} 飞书客户端重新初始化成功`);
    } catch (error) {
      logger.warn(`${LOG_TAG.INIT} 飞书客户端配置已更新，但获取 token 失败（保存仍成功）:`, error?.message || error);
      // 不 throw，保证 updateConfig -> reloadClient 不因 10014 等导致保存失败
    }
  }

  /**
   * 获取租户访问令牌（tenant_access_token）
   * 这是创建群组等操作所需的正确token类型
   */
  async getTenantAccessToken() {
    // 如果token还未过期，直接返回
    if (this.accessToken && this.tokenExpireTime && Date.now() < this.tokenExpireTime) {
      logger.debug(`${LOG_TAG.TOKEN_END} 使用缓存的token`, {
        tokenPrefix: this.accessToken.substring(0, 20) + '...',
        expiresAt: new Date(this.tokenExpireTime).toISOString()
      });
      return this.accessToken;
    }

    const url = `${this.baseUrl}/auth/v3/tenant_access_token/internal`;
    const requestBody = {
      app_id: this.appId,
      app_secret: this.appSecret
    };

    logger.info(`${LOG_TAG.TOKEN_START} ========== 开始获取飞书Token ==========`);
    logger.info(`${LOG_TAG.TOKEN_START} 请求URL: ${url}`);
    logger.info(`${LOG_TAG.TOKEN_START} 使用的凭证（用于确认 token 来源）: app_id=${this.appId}, app_secret=${maskAppSecret(this.appSecret)}`);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestBody)
      });

      logger.info(`${LOG_TAG.TOKEN_START} 响应状态: ${response.status} ${response.statusText}`);

      const data = await response.json();
      
      logger.info(`${LOG_TAG.TOKEN_START} 响应体: ${JSON.stringify(data)}`);
      
      if (data.code === 0) {
        this.accessToken = data.tenant_access_token;
        this.tokenExpireTime = Date.now() + (data.expire - 300) * 1000;
        logger.info(`${LOG_TAG.TOKEN_END} ========== 获取Token成功 ==========`);
        logger.info(`${LOG_TAG.TOKEN_END} token: ${this.accessToken}`);
        logger.info(`${LOG_TAG.TOKEN_END} expire: ${data.expire}秒`);
        return this.accessToken;
      } else {
        logger.error(`${LOG_TAG.TOKEN_ERROR} ========== 获取Token失败 ==========`);
        logger.error(`${LOG_TAG.TOKEN_ERROR} 错误码: ${data.code}`);
        logger.error(`${LOG_TAG.TOKEN_ERROR} 错误信息: ${data.msg}`);
        logger.error(`${LOG_TAG.TOKEN_ERROR} 完整响应: ${JSON.stringify(data)}`);
        throw new Error(`获取token失败: ${data.msg} (code: ${data.code})`);
      }
    } catch (error) {
      logger.error(`${LOG_TAG.TOKEN_ERROR} ========== 获取Token异常 ==========`);
      logger.error(`${LOG_TAG.TOKEN_ERROR} 异常信息: ${error.message}`);
      logger.error(`${LOG_TAG.TOKEN_ERROR} 堆栈: ${error.stack}`);
      throw error;
    }
  }

  /**
   * 获取 app_access_token（扫码登录等 authen 接口在部分租户上要求 app 维度 token）
   * @see https://open.feishu.cn/document/server-docs/authentication-management/access-token/app_access_token_internal
   */
  async getAppAccessToken() {
    if (this.appAccessToken && this.appTokenExpireTime && Date.now() < this.appTokenExpireTime) {
      return this.appAccessToken;
    }

    const url = `${this.baseUrl}/auth/v3/app_access_token/internal`;
    const requestBody = { app_id: this.appId, app_secret: this.appSecret };

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody)
    });

    const data = await response.json();

    if (!response.ok || data.code !== 0) {
      throw new Error(`获取 app_access_token 失败: ${data.msg || response.statusText} (code: ${data.code})`);
    }

    this.appAccessToken = data.app_access_token;
    this.appTokenExpireTime = Date.now() + (data.expire - 300) * 1000;
    return this.appAccessToken;
  }

  /**
   * 获取指定消息内容（用于解析消息中的 resource key 等）
   * @see https://open.feishu.cn/document/server-docs/im-v1/message/get
   */
  async getMessageById(messageId) {
    if (!messageId || String(messageId).trim() === '') {
      throw new Error('getMessageById: messageId is required');
    }
    const response = await this.authenticatedRequest(
      `/im/v1/messages/${encodeURIComponent(String(messageId).trim())}?receive_id_type=open_message_id&user_id_type=open_id`
    );
    // 飞书返回 { code: 0, data: { items: [ message ] } }，保留 data 供 extractResourceKeysFromMessageDetail 使用
    return response?.data ?? response;
  }

  /**
   * 获取并解析消息内容（用于回复即跟进等场景）
   * @param {string} messageId 消息 ID
   * @returns {Promise<Object>} 解析后的消息内容
   *   - type: 消息类型 (text|post|image|file|interactive|...)
   *   - text: 纯文本内容
   *   - richText: 富文本内容（post 类型）
   *   - imageKeys: 图片 key 列表
   *   - raw: 原始消息对象
   */
  async getMessageContent(messageId) {
    if (!messageId || String(messageId).trim() === '') {
      throw new Error('getMessageContent: messageId is required');
    }
    
    const response = await this.getMessageById(messageId);
    const items = response?.items || [];
    if (items.length === 0) {
      return { type: 'unknown', text: '', richText: '', imageKeys: [], raw: response };
    }
    
    const message = items[0];
    const msgType = message.msg_type || 'unknown';
    let content;
    
    try {
      content = typeof message.body?.content === 'string' 
        ? JSON.parse(message.body.content) 
        : (message.body?.content || {});
    } catch {
      content = {};
    }
    
    const result = {
      type: msgType,
      text: '',
      richText: '',
      imageKeys: [],
      raw: message
    };
    
    switch (msgType) {
      case 'text':
        result.text = content.text || '';
        break;
        
      case 'post':
        result.richText = this._extractPostText(content);
        result.text = this._extractPlainTextFromPost(content);
        result.imageKeys = this._extractImageKeysFromPost(content);
        break;
        
      case 'image':
        if (content.image_key) {
          result.imageKeys.push(content.image_key);
        }
        break;
        
      case 'file':
        result.text = `[文件: ${content.file_name || '未知文件'}]`;
        break;
        
      case 'interactive':
        result.text = '[交互卡片]';
        break;
        
      default:
        result.text = `[${msgType}]`;
    }
    
    return result;
  }

  /**
   * 从 post 消息中提取富文本内容（Markdown 格式）
   * @private
   */
  _extractPostText(content) {
    if (!content) return '';
    
    const zhCN = content.zh_cn || content.en_us || content;
    if (!zhCN || !zhCN.content) return '';
    
    const lines = [];
    for (const paragraph of zhCN.content) {
      if (!Array.isArray(paragraph)) continue;
      const lineText = paragraph.map(elem => {
        if (elem.tag === 'text') return elem.text || '';
        if (elem.tag === 'a') return `[${elem.text || '链接'}](${elem.href || ''})`;
        if (elem.tag === 'at') return `@${elem.user_name || elem.user_id || '用户'}`;
        if (elem.tag === 'img') return '（图片）';
        return '';
      }).join('');
      lines.push(lineText);
    }
    return lines.join('\n');
  }

  /**
   * 从 post 消息中提取纯文本
   * @private
   */
  _extractPlainTextFromPost(content) {
    if (!content) return '';
    
    const zhCN = content.zh_cn || content.en_us || content;
    if (!zhCN || !zhCN.content) return '';
    
    const lines = [];
    for (const paragraph of zhCN.content) {
      if (!Array.isArray(paragraph)) continue;
      const lineText = paragraph.map(elem => {
        if (elem.tag === 'text') return elem.text || '';
        if (elem.tag === 'a') return elem.text || '';
        if (elem.tag === 'at') return `@${elem.user_name || '用户'}`;
        if (elem.tag === 'img') return '';
        return '';
      }).filter(Boolean).join('');
      if (lineText) lines.push(lineText);
    }
    return lines.join('\n');
  }

  /**
   * 从 post 消息中提取图片 key
   * @private
   */
  _extractImageKeysFromPost(content) {
    if (!content) return [];
    
    const zhCN = content.zh_cn || content.en_us || content;
    if (!zhCN || !zhCN.content) return [];
    
    const imageKeys = [];
    for (const paragraph of zhCN.content) {
      if (!Array.isArray(paragraph)) continue;
      for (const elem of paragraph) {
        if (elem.tag === 'img' && elem.image_key) {
          imageKeys.push(elem.image_key);
        }
      }
    }
    return imageKeys;
  }

  /**
   * 获取消息中的资源文件（用户发送的图片等），返回二进制
   * @see https://open.feishu.cn/document/server-docs/im-v1/message/get-2
   * @param {string} messageId 消息 ID
   * @param {string} fileKey 资源 key（如 image_key）
   * @param {'image'|'file'} type 资源类型
   * @returns {Promise<{ buffer: Buffer, contentType: string }>}
   */
  async getMessageResource(messageId, fileKey, type = 'image') {
    if (!messageId || !fileKey) {
      throw new Error('getMessageResource: messageId and fileKey are required');
    }
    const token = await this.getTenantAccessToken();
    const pathType = type === 'file' ? 'file' : 'image';
    const url = `${this.baseUrl}/im/v1/messages/${encodeURIComponent(messageId)}/resources/${encodeURIComponent(fileKey)}?type=${pathType}`;
    const response = await fetch(url, {
      method: 'GET',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!response.ok) {
      const text = await response.text();
      let errMsg = `Feishu getMessageResource failed: ${response.status} ${response.statusText}`;
      try {
        const data = JSON.parse(text);
        if (data.msg) errMsg += ` - ${data.msg}`;
      } catch {
        if (text) errMsg += ` - ${text.slice(0, 200)}`;
      }
      throw new Error(errMsg);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    return { buffer, contentType };
  }

  /**
   * 下载消息中的资源文件（别名，供 group.service 等调用）
   */
  async downloadMessageResource(messageId, fileKey, type = 'image') {
    return this.getMessageResource(messageId, fileKey, type);
  }

  /**
   * 下载图片（应用上传的图片接口；用户发送的图片请用 getMessageResource + message_id）
   * @see https://open.feishu.cn/document/server-docs/im-v1/image/get
   */
  async downloadMessageImage(imageKey) {
    if (!imageKey || String(imageKey).trim() === '') {
      throw new Error('downloadMessageImage: imageKey is required');
    }
    const token = await this.getTenantAccessToken();
    const url = `${this.baseUrl}/im/v1/images/${encodeURIComponent(String(imageKey).trim())}`;
    const response = await fetch(url, {
      method: 'GET',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!response.ok) {
      const text = await response.text();
      let errMsg = `Feishu downloadMessageImage failed: ${response.status} ${response.statusText}`;
      try {
        const data = JSON.parse(text);
        if (data.msg) errMsg += ` - ${data.msg}`;
      } catch {
        if (text) errMsg += ` - ${text.slice(0, 200)}`;
      }
      throw new Error(errMsg);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    return { buffer, contentType };
  }

  /**
   * 带认证的API请求
   */
  async authenticatedRequest(endpoint, options = {}) {
    const token = await this.getTenantAccessToken();
    
    const url = `${this.baseUrl}${endpoint}`;
    const method = options.method || 'GET';
    const headers = {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...options.headers
    };

    logger.info(`${LOG_TAG.API_START} ========== 飞书API请求开始 ==========`);
    logger.info(`${LOG_TAG.API_START} 请求URL: ${url}`);
    logger.info(`${LOG_TAG.API_START} 请求方法: ${method}`);
    logger.info(`${LOG_TAG.API_START} 请求头: ${JSON.stringify({
      ...headers,
      Authorization: `Bearer ${token.substring(0, 20)}...`
    })}`);
    
    if (options.body) {
      logger.info(`${LOG_TAG.API_START} 请求体: ${options.body}`);
    }

    const maxRetries = 3;
    let lastError;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const response = await fetch(url, {
          method,
          headers,
          body: options.body
        });

        logger.info(`${LOG_TAG.API_START} 响应状态: ${response.status} ${response.statusText}`);

        const responseText = await response.text();

        logger.info(`${LOG_TAG.API_START} 响应体(原始): ${responseText.substring(0, 2000)}${responseText.length > 2000 ? '...(truncated)' : ''}`);

        let data;
        try {
          data = JSON.parse(responseText);
        } catch (jsonError) {
          logger.error(`${LOG_TAG.API_ERROR} 响应JSON解析失败: ${jsonError.message}`);
          logger.error(`${LOG_TAG.API_ERROR} 原始响应: ${responseText.substring(0, 500)}`);
          throw new Error(`响应JSON解析失败: ${jsonError.message}`);
        }

        logger.info(`${LOG_TAG.API_START} 响应体(解析): code=${data.code}, msg=${data.msg}`);

        const isRetryable = response.status >= 500 || response.status === 429;
        if (data.code !== 0) {
          if (isRetryable && attempt < maxRetries) {
            const delay = Math.pow(2, attempt) * 1000;
            logger.warn(`${LOG_TAG.API_ERROR} API请求失败(可重试), 等待 ${delay}ms 后重试 (${attempt + 1}/${maxRetries})`);
            await new Promise(resolve => setTimeout(resolve, delay));
            continue;
          }
          logger.error(`${LOG_TAG.API_ERROR} ========== API请求失败 ==========`);
          logger.error(`${LOG_TAG.API_ERROR} 端点: ${endpoint}`);
          logger.error(`${LOG_TAG.API_ERROR} 错误码: ${data.code}`);
          logger.error(`${LOG_TAG.API_ERROR} 错误信息: ${data.msg}`);
          logger.error(`${LOG_TAG.API_ERROR} 完整响应: ${JSON.stringify(data)}`);
          throw new Error(`API错误 (${data.code}): ${data.msg}`);
        }

        logger.info(`${LOG_TAG.API_END} ========== 飞书API请求成功 ==========`);
        return data;
      } catch (error) {
        lastError = error;
        const isRetryable = error.message.includes('ECONNREFUSED') || error.message.includes('ETIMEDOUT') || error.message.includes('network');
        if (isRetryable && attempt < maxRetries) {
          const delay = Math.pow(2, attempt) * 1000;
          logger.warn(`${LOG_TAG.API_ERROR} API请求异常(可重试), 等待 ${delay}ms 后重试 (${attempt + 1}/${maxRetries}): ${error.message}`);
          await new Promise(resolve => setTimeout(resolve, delay));
          continue;
        }
        logger.error(`${LOG_TAG.API_ERROR} ========== API请求异常 ==========`);
        logger.error(`${LOG_TAG.API_ERROR} 端点: ${endpoint}`);
        logger.error(`${LOG_TAG.API_ERROR} URL: ${url}`);
        logger.error(`${LOG_TAG.API_ERROR} 异常信息: ${error.message}`);
        logger.error(`${LOG_TAG.API_ERROR} 堆栈: ${error.stack}`);
        throw error;
      }
    }
    throw lastError;
  }

  /**
   * 创建群聊
   * @param {string} name 群名称
   * @param {string[]} userIds 飞书用户open_id列表
   * @returns {Promise<Object>} 群聊信息
   */
  async createGroup(name, userIds) {
    logger.info(`${LOG_TAG.GROUP_START} ========== 创建飞书群组开始 ==========`);
    logger.info(`${LOG_TAG.GROUP_START} 群组名称: ${name}`);
    logger.info(`${LOG_TAG.GROUP_START} 用户ID列表: ${JSON.stringify(userIds)}`);
    logger.info(`${LOG_TAG.GROUP_START} 用户数量: ${userIds?.length || 0}`);

    try {
      const requestBody = {
        name: name,
        description: '工单协作群组 - 由系统自动创建',
        user_id_list: userIds || [],
        chat_mode: 'group',
        chat_type: 'private'
      };
      
      logger.info(`${LOG_TAG.GROUP_START} 构建请求体: ${JSON.stringify(requestBody)}`);
      
      const response = await this.authenticatedRequest('/im/v1/chats?user_id_type=open_id', {
        method: 'POST',
        body: JSON.stringify(requestBody)
      });

      logger.info(`${LOG_TAG.GROUP_END} ========== 创建群组成功 ==========`);
      logger.info(`${LOG_TAG.GROUP_END} chat_id: ${response.data?.chat_id}`);
      logger.info(`${LOG_TAG.GROUP_END} 群名: ${response.data?.name}`);
      logger.info(`${LOG_TAG.GROUP_END} 完整响应: ${JSON.stringify(response.data)}`);
      
      return response.data;
    } catch (error) {
      logger.error(`${LOG_TAG.GROUP_ERROR} ========== 创建群组失败 ==========`);
      logger.error(`${LOG_TAG.GROUP_ERROR} 群名: ${name}`);
      logger.error(`${LOG_TAG.GROUP_ERROR} 用户ID: ${JSON.stringify(userIds)}`);
      logger.error(`${LOG_TAG.GROUP_ERROR} 异常: ${error.message}`);
      logger.error(`${LOG_TAG.GROUP_ERROR} 堆栈: ${error.stack}`);
      throw error;
    }
  }

  /**
   * 解散群聊（飞书 API: DELETE /im/v1/chats/:chat_id）
   * @param {string} chatId 群 chat_id
   * @returns {Promise<Object>} 飞书返回结果
   */
  async disbandChat(chatId) {
    if (!chatId || String(chatId).trim() === '') {
      throw new Error('chatId is required');
    }
    const response = await this.authenticatedRequest(`/im/v1/chats/${chatId}`, {
      method: 'DELETE'
    });
    logger.info(`[FEISHU] 群已解散 chat_id=${chatId?.substring?.(0, 12)}...`);
    return response?.data ?? response;
  }

  /**
   * 更新群名称（工单负责人变更时同步群名中的负责人部分）
   * @param {string} chatId 群 chat_id
   * @param {string} name 新群名称
   * @returns {Promise<Object>} 飞书返回的群信息
   */
  async updateGroupName(chatId, name) {
    if (!chatId || !name) return null;
    try {
      const response = await this.authenticatedRequest(`/im/v1/chats/${chatId}`, {
        method: 'PUT',
        body: JSON.stringify({ name: String(name) })
      });
      logger.info(`[FEISHU] 群名称已更新 chat_id=${chatId?.substring?.(0, 12)}... name=${name?.substring?.(0, 30)}...`);
      return response.data;
    } catch (error) {
      logger.warn(`[FEISHU] 更新群名称失败(非阻塞): chat_id=${chatId?.substring?.(0, 12)}... error=${error?.message}`);
      return null;
    }
  }

  /**
   * 通过手机号或邮箱批量获取用户ID
   * @param {Object} params 查询参数
   * @param {string[]} params.mobiles 手机号列表
   * @param {string[]} params.emails 邮箱列表
   * @returns {Promise<Object>} 用户ID映射
   */
  async getUserIdByPhoneOrEmail(params) {
    logger.info(`${LOG_TAG.USER_QUERY_START} ========== 查询飞书用户ID开始 ==========`);
    logger.info(`${LOG_TAG.USER_QUERY_START} 查询邮箱: ${JSON.stringify(params.emails)}`);
    logger.info(`${LOG_TAG.USER_QUERY_START} 查询手机: ${JSON.stringify(params.mobiles)}`);

    try {
      const requestBody = {
        emails: params.emails || [],
        mobiles: params.mobiles || []
      };

      logger.info(`${LOG_TAG.USER_QUERY_START} 请求体: ${JSON.stringify(requestBody)}`);

      const response = await this.authenticatedRequest(
        '/contact/v3/users/batch_get_id?user_id_type=open_id',
        {
          method: 'POST',
          body: JSON.stringify(requestBody)
        }
      );

      logger.info(`${LOG_TAG.USER_QUERY_END} ========== 查询用户ID成功 ==========`);
      logger.info(`${LOG_TAG.USER_QUERY_END} 用户数量: ${response.data?.user_list?.length || 0}`);
      
      const userListInfo = response.data?.user_list?.map(u => ({
        emails: u.emails,
        open_id: u.user?.open_id
      }));
      logger.info(`${LOG_TAG.USER_QUERY_END} 用户列表: ${JSON.stringify(userListInfo)}`);
      logger.info(`${LOG_TAG.USER_QUERY_END} 完整响应: ${JSON.stringify(response.data)}`);

      return response.data;
    } catch (error) {
      logger.error(`${LOG_TAG.USER_QUERY_ERROR} ========== 查询用户ID失败 ==========`);
      logger.error(`${LOG_TAG.USER_QUERY_ERROR} 参数: ${JSON.stringify(params)}`);
      logger.error(`${LOG_TAG.USER_QUERY_ERROR} 异常: ${error.message}`);
      logger.error(`${LOG_TAG.USER_QUERY_ERROR} 堆栈: ${error.stack}`);
      throw error;
    }
  }

  /**
   * 根据 open_id 获取飞书用户信息
   * @param {string} openId 飞书用户 open_id
   * @returns {Promise<Object>} 用户信息
   */
  async getUserByOpenId(openId) {
    return this._getUserById(openId, 'open_id');
  }

  /**
   * 根据 user_id 获取飞书用户信息（部分事件仅带 user_id 不带 open_id 时使用）
   * @param {string} userId 飞书用户 user_id
   * @returns {Promise<Object>} 用户信息
   */
  async getUserByUserId(userId) {
    return this._getUserById(userId, 'user_id');
  }

  /**
   * 内部：按 open_id 或 user_id 拉取用户信息
   * @param {string} id 用户标识
   * @param {'open_id'|'user_id'} idType
   * @returns {Promise<Object>}
   */
  async _getUserById(id, idType) {
    logger.info('[FEISHU_QUERY] 飞书通讯录API 查询用户', { 查询参数: { id, idType } });
    try {
      const response = await this.authenticatedRequest(
        `/contact/v3/users/${id}?user_id_type=${idType}&department_id_type=open_department_id`,
        { method: 'GET' }
      );
      const user = response.data?.user;
      logger.info(`[FEISHU_USER_INFO] 用户名: ${user?.name} 邮箱: ${user?.enterprise_email || user?.email}`);
      return {
        open_id: user?.open_id,
        name: user?.name,
        en_name: user?.en_name,
        email: user?.enterprise_email || user?.email,
        mobile: user?.mobile,
        avatar: user?.avatar?.avatar_origin,
        department_ids: user?.department_ids
      };
    } catch (error) {
      logger.error(`[FEISHU_USER_INFO] 查询用户失败 id=${id} idType=${idType}: ${error?.message}`);
      throw error;
    }
  }

  /**
   * 邀请用户加入群聊
   * @param {string} chatId 群聊ID
   * @param {string[]} userIds 用户ID列表
   */
  async inviteUsersToGroup(chatId, userIds) {
    logger.info(`${LOG_TAG.INVITE_START} ========== 邀请用户加入群聊开始 ==========`);
    logger.info(`${LOG_TAG.INVITE_START} 群聊ID: ${chatId}`);
    logger.info(`${LOG_TAG.INVITE_START} 用户ID列表: ${JSON.stringify(userIds)}`);
    logger.info(`${LOG_TAG.INVITE_START} 用户数量: ${userIds?.length || 0}`);

    try {
      const requestBody = {
        id_list: userIds
      };

      logger.info(`${LOG_TAG.INVITE_START} 请求体: ${JSON.stringify(requestBody)}`);

      const response = await this.authenticatedRequest(`/im/v1/chats/${chatId}/members?user_id_type=open_id`, {
        method: 'POST',
        body: JSON.stringify(requestBody)
      });

      logger.info(`${LOG_TAG.INVITE_END} ========== 邀请用户成功 ==========`);
      logger.info(`${LOG_TAG.INVITE_END} 群聊ID: ${chatId}`);
      logger.info(`${LOG_TAG.INVITE_END} 完整响应: ${JSON.stringify(response.data)}`);
      
      return response.data;
    } catch (error) {
      logger.error(`${LOG_TAG.INVITE_ERROR} ========== 邀请用户失败 ==========`);
      logger.error(`${LOG_TAG.INVITE_ERROR} 群聊ID: ${chatId}`);
      logger.error(`${LOG_TAG.INVITE_ERROR} 用户ID: ${JSON.stringify(userIds)}`);
      logger.error(`${LOG_TAG.INVITE_ERROR} 异常: ${error.message}`);
      logger.error(`${LOG_TAG.INVITE_ERROR} 堆栈: ${error.stack}`);
      throw error;
    }
  }

  /**
   * 设置群公告
   * @param {string} chatId 群聊ID
   * @param {string} content 公告内容
   */
  async setGroupAnnouncement(chatId, content) {
    logger.info(`${LOG_TAG.ANNOUNCEMENT_START} ========== 设置群公告开始 ==========`);
    logger.info(`${LOG_TAG.ANNOUNCEMENT_START} 群聊ID: ${chatId}`);
    logger.info(`${LOG_TAG.ANNOUNCEMENT_START} 公告内容长度: ${content?.length}`);

    try {
      const token = await this.getTenantAccessToken();
      const url = `${this.baseUrl}/im/v1/chats/${chatId}/announcement`;
      
      const requestBody = {
        content: content
      };

      logger.info(`${LOG_TAG.ANNOUNCEMENT_START} 请求URL: ${url}`);
      logger.info(`${LOG_TAG.ANNOUNCEMENT_START} 请求体: ${JSON.stringify({ content: content.substring(0, 100) + '...' })}`);
      
      const response = await fetch(url, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestBody)
      });

      logger.info(`${LOG_TAG.ANNOUNCEMENT_START} 响应状态: ${response.status} ${response.statusText}`);

      const responseText = await response.text();
      logger.info(`${LOG_TAG.ANNOUNCEMENT_START} 响应体: ${responseText.substring(0, 500)}`);

      if (!response.ok) {
        logger.warn(`${LOG_TAG.ANNOUNCEMENT_START} 设置群公告失败(非阻塞): status=${response.status}`);
        return null;
      }

      try {
        const data = JSON.parse(responseText);
        if (data.code !== 0) {
          logger.warn(`${LOG_TAG.ANNOUNCEMENT_START} 群公告API返回非0(非阻塞): code=${data.code}, msg=${data.msg}`);
          return null;
        }
        logger.info(`${LOG_TAG.ANNOUNCEMENT_END} ========== 设置群公告成功 ==========`);
        return data.data;
      } catch {
        logger.info(`${LOG_TAG.ANNOUNCEMENT_START} 群公告响应非JSON(非阻塞)`);
        return null;
      }
    } catch (error) {
      logger.warn(`${LOG_TAG.ANNOUNCEMENT_START} 设置群公告异常(非阻塞): ${error.message}`);
      return null;
    }
  }

  /**
   * 发送带 @ 提及的消息到群聊（用于工单提醒等）
   * @param {string} chatId 群聊ID
   * @param {string} openId 被@用户的 open_id
   * @param {string} userName 被@用户显示名
   * @param {string} text 消息正文（如「怎么样啦？」）
   */
  async sendMessageWithMention(chatId, openId, userName, text) {
    const content = `<at user_id="${openId}">${userName || '用户'}</at> ${text}`;
    return this.sendMessageToChat(chatId, content);
  }

  /**
   * 发送消息到群聊
   * @param {string} chatId 群聊ID
   * @param {string} content 消息内容
   */
  async sendMessageToChat(chatId, content) {
    logger.info(`${LOG_TAG.MESSAGE_START} ========== 发送消息到群聊开始 ==========`);
    logger.info(`${LOG_TAG.MESSAGE_START} 群聊ID: ${chatId}`);
    logger.info(`${LOG_TAG.MESSAGE_START} 消息内容: ${content}`);

    try {
      const requestBody = {
        receive_id: chatId,
        content: JSON.stringify({ text: content }),
        msg_type: 'text',
        receive_id_type: 'chat_id'
      };

      logger.info(`${LOG_TAG.MESSAGE_START} 请求体: ${JSON.stringify(requestBody)}`);

      const response = await this.authenticatedRequest('/im/v1/messages?receive_id_type=chat_id', {
        method: 'POST',
        body: JSON.stringify(requestBody)
      });

      logger.info(`${LOG_TAG.MESSAGE_END} ========== 发送消息成功 ==========`);
      logger.info(`${LOG_TAG.MESSAGE_END} 群聊ID: ${chatId}`);
      logger.info(`${LOG_TAG.MESSAGE_END} 响应: ${JSON.stringify(response.data)}`);
      
      return response.data;
    } catch (error) {
      logger.error(`${LOG_TAG.MESSAGE_ERROR} ========== 发送消息失败 ==========`);
      logger.error(`${LOG_TAG.MESSAGE_ERROR} 群聊ID: ${chatId}`);
      logger.error(`${LOG_TAG.MESSAGE_ERROR} 内容: ${content}`);
      logger.error(`${LOG_TAG.MESSAGE_ERROR} 异常: ${error.message}`);
      logger.error(`${LOG_TAG.MESSAGE_ERROR} 堆栈: ${error.stack}`);
      throw error;
    }
  }

  /**
   * 发送高级消息到群聊（支持文本、卡片、模板）
   * @param {string} chatId 群聊ID
   * @param {Object} reply 回复对象 { type, content }
   * @returns {Promise<Object>} 发送结果
   */
  async sendAdvancedMessage(chatId, reply) {
    logger.info(`[FEISHU_ADVANCED_MSG] ========== 发送高级消息开始 ==========`);
    logger.info(`[FEISHU_ADVANCED_MSG] 群聊ID: ${chatId}`);
    logger.info(`[FEISHU_ADVANCED_MSG] 消息类型: ${reply.type}`);

    try {
      let requestBody;

      switch (reply.type) {
        case 'text':
          requestBody = {
            receive_id: chatId,
            msg_type: 'text',
            content: JSON.stringify({ text: reply.content }),
            receive_id_type: 'chat_id'
          };
          break;

        case 'interactive':
          requestBody = {
            receive_id: chatId,
            msg_type: 'interactive',
            content: JSON.stringify(reply.content),
            receive_id_type: 'chat_id'
          };
          break;

        case 'template':
          requestBody = {
            receive_id: chatId,
            msg_type: 'interactive',
            content: JSON.stringify(reply.content),
            receive_id_type: 'chat_id'
          };
          break;

        default:
          // 默认文本消息
          requestBody = {
            receive_id: chatId,
            msg_type: 'text',
            content: JSON.stringify({ text: JSON.stringify(reply.content) }),
            receive_id_type: 'chat_id'
          };
      }

      const idType = chatId.startsWith('ou_') ? 'open_id' : 'chat_id';
      requestBody.receive_id_type = idType;

      logger.info(`[FEISHU_ADVANCED_MSG] 请求体: ${JSON.stringify(requestBody)}`);

      const response = await this.authenticatedRequest(`/im/v1/messages?receive_id_type=${idType}`, {
        method: 'POST',
        body: JSON.stringify(requestBody)
      });

      logger.info(`[FEISHU_ADVANCED_MSG] ========== 发送高级消息成功 ==========`);
      logger.info(`[FEISHU_ADVANCED_MSG] 响应: ${JSON.stringify(response.data)}`);

      return response.data;
    } catch (error) {
      logger.error(`[FEISHU_ADVANCED_MSG] ========== 发送高级消息失败 ==========`);
      logger.error(`[FEISHU_ADVANCED_MSG] 异常: ${error.message}`);
      logger.error(`[FEISHU_ADVANCED_MSG] 堆栈: ${error.stack}`);
      throw error;
    }
  }

  /**
   * 将 HTML 内容转换为飞书 post 消息格式
   * 使用 turndown 将 HTML 转为 Markdown，再解析为 post 格式
   * @param {string} html HTML 文本
   * @returns {Object} 飞书 post 消息内容
   */
  convertHtmlToPost(html) {
    const content = [];
    
    // 使用 turndown 将 HTML 转换为 Markdown
    let markdown = htmlToMarkdown(html);
    
    // 按行分割处理
    const lines = markdown.split('\n');
    
    for (const line of lines) {
      const trimmedLine = line.trim();
      if (!trimmedLine) continue;
      
      // 检查是否是分割线
      if (trimmedLine === '---' || trimmedLine === '***' || trimmedLine === '___') {
        content.push([{ tag: 'hr' }]);
        continue;
      }
      
      // 解析行内元素
      const elements = this._parseMarkdownLine(trimmedLine);
      if (elements.length > 0) {
        content.push(elements);
      }
    }
    
    return {
      zh_cn: {
        content: content
      }
    };
  }

  /**
   * 解析 Markdown 行内容为飞书 post 元素
   * @param {string} line Markdown 行文本
   * @returns {Array} 元素数组
   */
  _parseMarkdownLine(line) {
    const elements = [];
    let remaining = line;
    let lastIndex = 0;
    
    // 匹配链接 [text](url)、粗体 **text**、斜体 *text*、删除线 ~~text~~、行内代码 `code`
    const pattern = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|(?<!\*)\*([^*]+)\*(?!\*)|~~([^~]+)~~|`([^`]+)`/g;
    
    let match;
    while ((match = pattern.exec(remaining)) !== null) {
      // 添加匹配前的普通文本
      if (match.index > lastIndex) {
        const plainText = remaining.substring(lastIndex, match.index);
        if (plainText) {
          elements.push({ tag: 'text', text: plainText });
        }
      }
      
      const [fullMatch, linkText, linkUrl, boldText, italicText, strikeText, codeText] = match;
      
      if (linkText && linkUrl) {
        // 链接
        elements.push({ tag: 'a', text: linkText, href: linkUrl });
      } else if (boldText) {
        // 粗体
        elements.push({ tag: 'text', text: boldText, style: ['bold'] });
      } else if (italicText) {
        // 斜体
        elements.push({ tag: 'text', text: italicText, style: ['italic'] });
      } else if (strikeText) {
        // 删除线
        elements.push({ tag: 'text', text: strikeText, style: ['lineThrough'] });
      } else if (codeText) {
        // 行内代码
        elements.push({ tag: 'text', text: codeText, style: ['monospace'] });
      }
      
      lastIndex = match.index + fullMatch.length;
    }
    
    // 添加剩余文本
    if (lastIndex < remaining.length) {
      const plainText = remaining.substring(lastIndex);
      if (plainText) {
        elements.push({ tag: 'text', text: plainText });
      }
    }
    
    // 如果没有匹配到任何元素，直接返回整行作为普通文本
    if (elements.length === 0 && line) {
      elements.push({ tag: 'text', text: line });
    }
    
    return elements;
  }

  /**
   * 将 Markdown 文本转换为飞书 post 消息格式
   * @param {string} markdown Markdown 文本
   * @returns {Object} 飞书 post 消息内容
   */
  convertMarkdownToPost(markdown) {
    const content = [];
    
    // 按行分割处理
    const lines = markdown.split('\n');
    
    for (const line of lines) {
      const trimmedLine = line.trim();
      if (!trimmedLine) continue;
      
      // 检查是否是分割线
      if (trimmedLine === '---' || trimmedLine === '***' || trimmedLine === '___') {
        content.push([{ tag: 'hr' }]);
        continue;
      }
      
      // 解析行内元素
      const elements = this._parseMarkdownLine(trimmedLine);
      if (elements.length > 0) {
        content.push(elements);
      }
    }
    
    return {
      zh_cn: {
        content: content
      }
    };
  }

  /**
   * 以机器人身份发送消息
   * @param {string} chatId 群聊ID
   * @param {string} content 消息内容（HTML或Markdown格式）
   * @param {string} msgType 消息类型，默认 'post'
   */
  async sendBotMessage(chatId, content, msgType = 'post') {
    logger.info(`${LOG_TAG.MESSAGE_START} ========== 机器人发送消息开始 ==========`);
    logger.info(`${LOG_TAG.MESSAGE_START} 群聊ID: ${chatId}`);
    logger.info(`${LOG_TAG.MESSAGE_START} 消息类型: ${msgType}`);
    logger.info(`${LOG_TAG.MESSAGE_START} 消息内容: ${content}`);

    try {
      let messageContent;
      
      if (msgType === 'interactive') {
        messageContent = content;
      } else if (msgType === 'post') {
        const isHtml = content.includes('<') && content.includes('>');
        if (isHtml) {
          messageContent = this.convertHtmlToPost(content);
        } else {
          messageContent = this.convertMarkdownToPost(content);
        }
      } else {
        messageContent = { text: content };
      }

      const requestBody = {
        receive_id: chatId,
        content: msgType === 'interactive' ? messageContent : JSON.stringify(messageContent),
        msg_type: msgType
      };

      logger.info(`${LOG_TAG.MESSAGE_START} 请求体: ${JSON.stringify(requestBody)}`);

      const idType = chatId.startsWith('ou_') ? 'open_id' : 'chat_id';
      const response = await this.authenticatedRequest(`/im/v1/messages?receive_id_type=${idType}`, {
        method: 'POST',
        body: JSON.stringify(requestBody)
      });

      logger.info(`${LOG_TAG.MESSAGE_END} ========== 机器人发送消息成功 ==========`);
      logger.info(`${LOG_TAG.MESSAGE_END} 群聊ID: ${chatId}`);
      logger.info(`${LOG_TAG.MESSAGE_END} 响应: ${JSON.stringify(response.data)}`);
      
      return response.data;
    } catch (error) {
      logger.error(`${LOG_TAG.MESSAGE_ERROR} ========== 机器人发送消息失败 ==========`);
      logger.error(`${LOG_TAG.MESSAGE_ERROR} 群聊ID: ${chatId}`);
      logger.error(`${LOG_TAG.MESSAGE_ERROR} 内容: ${content}`);
      logger.error(`${LOG_TAG.MESSAGE_ERROR} 异常: ${error.message}`);
      logger.error(`${LOG_TAG.MESSAGE_ERROR} 堆栈: ${error.stack}`);
      throw error;
    }
  }

  /**
   * 发送卡片消息
   * @param {string} chatId 群聊ID
   * @param {Object} cardContent 卡片内容
   */
  async sendCardMessage(chatId, cardContent) {
    logger.info(`[FEISHU_CARD_MSG] ========== 发送卡片消息开始 ==========`);
    logger.info(`[FEISHU_CARD_MSG] 群聊ID: ${chatId}`);

    try {
      const requestBody = {
        receive_id: chatId,
        content: JSON.stringify(cardContent),
        msg_type: 'interactive'
      };

      logger.info(`[FEISHU_CARD_MSG] 请求体: ${JSON.stringify(requestBody).substring(0, 500)}`);

      const response = await this.authenticatedRequest('/im/v1/messages?receive_id_type=chat_id', {
        method: 'POST',
        body: JSON.stringify(requestBody)
      });

      logger.info(`[FEISHU_CARD_MSG] ========== 发送卡片消息成功 ==========`);
      return response.data;
    } catch (error) {
      logger.error(`[FEISHU_CARD_MSG] ========== 发送卡片消息失败 ==========`);
      logger.error(`[FEISHU_CARD_MSG] 异常: ${error.message}`);
      throw error;
    }
  }

  /**
   * 验证飞书回调签名
   * @param {string} timestamp 时间戳
   * @param {string} nonce 随机字符串
   * @param {string} signature 签名
   * @param {string} body 请求体
   * @returns {boolean} 验证结果
   */
  verifySignature(timestamp, nonce, signature, body) {
    logger.info(`[FEISHU_SIGNATURE] ========== 验证飞书回调签名 ==========`);
    logger.info(`[FEISHU_SIGNATURE] timestamp: ${timestamp}`);
    logger.info(`[FEISHU_SIGNATURE] nonce: ${nonce}`);
    logger.info(`[FEISHU_SIGNATURE] signature: ${signature?.substring(0, 20)}...`);

    if (!this.encryptKey) {
      logger.warn(`[FEISHU_SIGNATURE] 未配置加密密钥，跳过签名验证`);
      return true;
    }

    try {
      const content = timestamp + nonce + this.encryptKey + body;
      const computedSignature = crypto
        .createHash('sha256')
        .update(content)
        .digest('hex');

      const isValid = computedSignature === signature;
      logger.info(`[FEISHU_SIGNATURE] 验证结果: ${isValid}`);
      logger.info(`[FEISHU_SIGNATURE] 计算签名: ${computedSignature.substring(0, 20)}...`);
      logger.info(`[FEISHU_SIGNATURE] 接收签名: ${signature?.substring(0, 20)}...`);

      return isValid;
    } catch (error) {
      logger.error(`[FEISHU_SIGNATURE] 验证异常: ${error.message}`);
      return false;
    }
  }

  /**
   * 解密飞书回调数据
   * @param {string} encryptData 加密数据
   * @returns {Object} 解密后的数据
   */
  decryptCallbackData(encryptData) {
    logger.info(`[FEISHU_DECRYPT] ========== 解密飞书回调数据 ==========`);
    logger.info(`[FEISHU_DECRYPT] 加密数据长度: ${encryptData?.length}`);

    if (!this.encryptKey) {
      logger.warn(`[FEISHU_DECRYPT] 未配置加密密钥，返回原始数据`);
      return JSON.parse(encryptData);
    }

    try {
      // 飞书加密密钥需要先进行SHA256哈希，取前32字节
      const hash = crypto.createHash('sha256');
      hash.update(this.encryptKey);
      const key = hash.digest();
      
      logger.info(`[FEISHU_DECRYPT] 密钥(SHA256): ${key.toString('hex').substring(0, 32)}...`);
      
      // 加密数据是Base64编码的
      const encryptedBuffer = Buffer.from(encryptData, 'base64');
      
      // 飞书加密格式：前16字节是IV，后面是密文
      const iv = encryptedBuffer.slice(0, 16);
      const encrypted = encryptedBuffer.slice(16);
      
      logger.info(`[FEISHU_DECRYPT] IV: ${iv.toString('hex')}`);
      logger.info(`[FEISHU_DECRYPT] 密文长度: ${encrypted.length}`);
      
      // 使用AES-256-CBC解密
      const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
      
      let decrypted = decipher.update(encrypted);
      decrypted = Buffer.concat([decrypted, decipher.final()]);
      
      // 解密后的数据
      let decryptedStr = decrypted.toString('utf-8');
      
      logger.info(`[FEISHU_DECRYPT] 解密成功，数据长度: ${decryptedStr.length}`);
      logger.info(`[FEISHU_DECRYPT] 解密后内容: ${decryptedStr.substring(0, 500)}...`);
      
      return JSON.parse(decryptedStr);
    } catch (error) {
      logger.error(`[FEISHU_DECRYPT] 解密失败: ${error.message}`);
      logger.error(`[FEISHU_DECRYPT] 堆栈: ${error.stack}`);
      throw error;
    }
  }

  /**
   * 发送卡片消息到群聊
   * @param {string} chatId 群聊ID
   * @param {Object} ticket 工单信息
   * @param {{ cardTemplateId?: string }} [options] 可选，cardTemplateId 从数据库配置传入
   * @returns {Promise<Object>} 发送结果
   */
  async sendTicketCardMessage(chatId, ticket, options = {}) {
    logger.info(`[FEISHU_CARD] ========== 发送卡片消息开始 ==========`);
    logger.info(`[FEISHU_CARD] 群聊ID: ${chatId}`);
    logger.info(`[FEISHU_CARD] 工单信息: ${JSON.stringify(ticket)}`);

    try {
      const appUrl = process.env.APP_URL || 'https://your-domain.example.com';
      const ticketUrl = `${appUrl}/tickets/${ticket.id}`;

      const customCard = {
        "config": {
          "wide_screen_mode": true
        },
        "header": {
          "template": this._getPriorityColor(ticket.priority),
          "title": {
            "tag": "plain_text",
            "content": `📋 工单通知 [${ticket.id}]`
          }
        },
        "elements": [
          {
            "tag": "div",
            "text": {
              "tag": "lark_md",
              "content": `**📌 标题**\n${ticket.title}`
            }
          },
          {
            "tag": "div",
            "fields": [
              {
                "is_short": true,
                "text": {
                  "tag": "lark_md",
                  "content": `**📊 状态**\n${ticket.status || '待处理'}`
                }
              },
              {
                "is_short": true,
                "text": {
                  "tag": "lark_md",
                  "content": `**🚨 优先级**\n${ticket.priority || '普通'}`
                }
              }
            ]
          },
          {
            "tag": "div",
            "fields": [
              {
                "is_short": true,
                "text": {
                  "tag": "lark_md",
                  "content": `**👤 创建人**\n${ticket.createdByName || '未知'}`
                }
              },
              {
                "is_short": true,
                "text": {
                  "tag": "lark_md",
                  "content": `**👥 负责人**\n${ticket.assignedToName || '未分配'}`
                }
              }
            ]
          },
          {
            "tag": "div",
            "fields": [
              {
                "is_short": true,
                "text": {
                  "tag": "lark_md",
                  "content": `**🧩 任务**\n${ticket.taskSummary || '暂无任务'}`
                }
              },
              {
                "is_short": true,
                "text": {
                  "tag": "lark_md",
                  "content": `**📦 交付物**\n${ticket.deliverableSummary || '暂无交付物'}`
                }
              }
            ]
          },
          {
            "tag": "action",
            "actions": [
              {
                "tag": "button",
                "text": {
                  "tag": "plain_text",
                  "content": "查看工单详情"
                },
                "type": "primary",
                "url": ticketUrl
              }
            ]
          },
          {
            "tag": "note",
            "elements": [
              {
                "tag": "plain_text",
                "content": "🤖 此群组由系统自动创建，用于工单协作讨论"
              }
            ]
          }
        ]
      };

      const requestBody = {
        receive_id: chatId,
        msg_type: 'interactive',
        content: JSON.stringify(customCard)
      };

      // 模板ID 由调用方传入（从数据库配置读取），未传则不使用模板
      const templateId = options.cardTemplateId;
      if (templateId) {
        requestBody.content = JSON.stringify({
          "type": "template",
          "data": {
            "template_id": templateId,
            "template_variable": {
              "ticket_id": `${ticket.id}`,
              "ticket_title": ticket.title,
              "scope_of_impact": ticket.scopeOfImpact || ticket.priority || '待确认',
              "customer_name": ticket.customerName || ticket.createdByName || '未知',
              "create_at": ticket.createdAt ? new Date(ticket.createdAt).toLocaleString('zh-CN') : new Date().toLocaleString('zh-CN'),
              "ticket_desc": htmlToMarkdown(ticket.description) || ticket.title,
              "linked_tasks_summary": ticket.taskSummary || '暂无任务',
              "deliverables_summary": ticket.deliverableSummary || '暂无交付物'
            }
          }
        });
        logger.info(`[FEISHU_CARD] 使用模板ID: ${templateId}`);
        logger.info(`[FEISHU_CARD] 模板变量: ${JSON.stringify({
          ticket_id: ticket.id,
          ticket_title: ticket.title,
          scope_of_impact: ticket.scopeOfImpact || ticket.priority || '待确认',
          customer_name: ticket.customerName || ticket.createdByName || '未知',
          create_at: ticket.createdAt ? new Date(ticket.createdAt).toLocaleString('zh-CN') : new Date().toLocaleString('zh-CN'),
          ticket_desc: htmlToMarkdown(ticket.description) || ticket.title,
          linked_tasks_summary: ticket.taskSummary || '暂无任务',
          deliverables_summary: ticket.deliverableSummary || '暂无交付物'
        })}`);
      }

      logger.info(`[FEISHU_CARD] 请求体: ${JSON.stringify(requestBody)}`);

      const response = await this.authenticatedRequest('/im/v1/messages?receive_id_type=chat_id', {
        method: 'POST',
        body: JSON.stringify(requestBody)
      });

      logger.info(`[FEISHU_CARD] ========== 发送卡片消息成功 ==========`);
      logger.info(`[FEISHU_CARD] 群聊ID: ${chatId}`);
      logger.info(`[FEISHU_CARD] 响应: ${JSON.stringify(response.data)}`);
      
      return response.data;
    } catch (error) {
      logger.error(`[FEISHU_CARD] ========== 发送卡片消息失败 ==========`);
      logger.error(`[FEISHU_CARD] 群聊ID: ${chatId}`);
      logger.error(`[FEISHU_CARD] 异常: ${error.message}`);
      logger.error(`[FEISHU_CARD] 堆栈: ${error.stack}`);
      throw error;
    }
  }

  /**
   * 更新已发送的消息卡片（延时更新）
   * @param {string} messageId 消息ID (open_message_id)
   * @param {Object} cardContent 卡片内容
   * @param {string} token 回调token（有效期30分钟）
   * @returns {Promise<Object>} 更新结果
   */
  async updateCardMessage(messageId, cardContent, token) {
    logger.info(`[FEISHU_UPDATE_CARD] ========== 更新卡片消息开始 ==========`);
    logger.info(`[FEISHU_UPDATE_CARD] 消息ID: ${messageId}`);
    logger.info(`[FEISHU_UPDATE_CARD] token: ${token ? '已提供' : '未提供'}`);

    try {
      // 构建请求体
      const requestBody = {
        content: JSON.stringify(cardContent)
      };

      logger.info(`[FEISHU_UPDATE_CARD] 请求体: ${JSON.stringify(requestBody)}`);

      // 使用 PATCH 方法更新消息
      const response = await this.authenticatedRequest(
        `/im/v1/messages/${messageId}?receive_id_type=open_message_id`,
        {
          method: 'PATCH',
          body: JSON.stringify(requestBody)
        }
      );

      logger.info(`[FEISHU_UPDATE_CARD] ========== 更新卡片消息成功 ==========`);
      logger.info(`[FEISHU_UPDATE_CARD] 响应: ${JSON.stringify(response.data)}`);
      
      return response.data;
    } catch (error) {
      logger.error(`[FEISHU_UPDATE_CARD] ========== 更新卡片消息失败 ==========`);
      logger.error(`[FEISHU_UPDATE_CARD] 消息ID: ${messageId}`);
      logger.error(`[FEISHU_UPDATE_CARD] 异常: ${error.message}`);
      logger.error(`[FEISHU_UPDATE_CARD] 堆栈: ${error.stack}`);
      throw error;
    }
  }

  /**
   * GET with user_access_token (OAuth / 扫码登录后换取用户信息).
   * @see https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/authen-v1/user_info/get
   */
  async _userBearerGetJson(endpoint, userAccessToken) {
    const url = `${this.baseUrl}${endpoint}`;
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${userAccessToken}`,
        'Content-Type': 'application/json'
      }
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`Feishu user_info HTTP ${response.status}: ${String(text).slice(0, 300)}`);
    }
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(`Feishu user_info invalid JSON: ${String(text).slice(0, 200)}`);
    }
    if (data.code !== 0) {
      throw new Error(data.msg || `Feishu user_info error (${data.code})`);
    }
    return data.data || {};
  }

  /**
   * 网页应用扫码登录：用 OAuth2 授权码换取 user_access_token，并拉取 user_info。
   * （飞书 open.feishu.cn 上不存在 /authen/v1/qrcode/* 路由，需用前端 QR SDK + 本接口换票。）
   * @see https://open.feishu.cn/document/authentication-management/access-token/get-user-access-token
   * @param {string} code 授权码
   * @param {string} redirectUri 与授权页、飞书应用后台「重定向 URL」完全一致
   * @returns {Promise<{ openId?: string, unionId?: string, email: string, name?: string, avatarUrl?: string }>}
   */
  async exchangeOAuthCodeForUserProfile(code, redirectUri) {
    const url = `${this.baseUrl}/authen/v2/oauth/token`;
    const body = {
      grant_type: 'authorization_code',
      client_id: this.appId,
      client_secret: this.appSecret,
      code: String(code || '').trim(),
      redirect_uri: String(redirectUri || '').trim()
    };
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const text = await response.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(`Feishu oauth/token invalid JSON: ${String(text).slice(0, 240)}`);
    }
    if (data.error) {
      throw new Error(data.error_description || data.error || 'OAuth token exchange failed');
    }
    const userAccessToken = data.access_token || data.user_access_token;
    if (!userAccessToken) {
      throw new Error('OAuth token response missing access_token');
    }
    const info = await this._userBearerGetJson('/authen/v1/user_info', userAccessToken);
    const openId = info.open_id || info.user_id;
    const emailRaw = info.email || info.enterprise_email || (info.user && info.user.email);
    const email = emailRaw ? String(emailRaw).trim().toLowerCase() : '';
    return {
      openId: openId ? String(openId) : undefined,
      unionId: info.union_id ? String(info.union_id) : undefined,
      email,
      name: info.name || info.en_name,
      avatarUrl: info.avatar_url || info.avatar_big
    };
  }

  /**
   * 根据优先级获取卡片颜色
   * @param {string} priority 优先级
   * @returns {string} 颜色模板
   */
  _getPriorityColor(priority) {
    const colorMap = {
      '紧急': 'red',
      '高': 'orange', 
      '中': 'blue',
      '低': 'green',
      '普通': 'blue'
    };
    return colorMap[priority] || 'blue';
  }
}

// 导出单例实例和htmlToMarkdown函数
const feishuClient = new FeishuClient();
export default feishuClient;
export { htmlToMarkdown };
