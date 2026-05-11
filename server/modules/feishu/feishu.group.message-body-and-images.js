import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import pool from '../../db.js';
import feishuClient from './feishu.client.js';
import { createFeishuLogger } from './feishu.logger.js';
import { getOSSClientForTenant } from '../../utils/ossClient.js';
import {
  inferImageExt,
  sanitizePathSegment,
  LOCAL_UPLOADS_DIR
} from './feishu.group.utils.js';

const logger = createFeishuLogger('feishu-group-service');
/**
 * FeishuGroupService — 消息正文与图片
 */
export function registerFeishuGroupMethods(FeishuGroupService) {
  const proto = FeishuGroupService.prototype;
  proto.extractTextFromMessage = function (content) {
    try {
      return this.extractMessageBody(content, { includeTitle: true }).text;
    } catch {
      return content || '';
    }
  }
  proto._escapeHtml = function (value = '') {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  proto._extractTextFromCard = function (content) {
    try {
      let cardObj = content;
      if (typeof content === 'string') {
        cardObj = JSON.parse(content);
      }
      if (!cardObj || typeof cardObj !== 'object') return null;

      const textParts = [];
      const htmlParts = [];

      // 提取标题
      const title = cardObj.header?.title?.content || cardObj.title;
      if (title) {
        textParts.push(`【${title}】`);
        htmlParts.push(`<p><strong>${this._escapeHtml(title)}</strong></p>`);
      }

      // 递归提取 elements 中的文本
      const extractFromElements = (elements) => {
        if (!Array.isArray(elements)) return;
        for (const el of elements) {
          if (!el) continue;
          // div 元素，可能包含 fields 或 text
          if (el.tag === 'div') {
            if (el.text?.content) {
              const c = el.text.content.replace(/\*\*/g, '');
              textParts.push(c);
              htmlParts.push(`<p>${this._escapeHtml(c).replace(/\n/g, '<br/>')}</p>`);
            }
            if (Array.isArray(el.fields)) {
              for (const field of el.fields) {
                const fc = field.text?.content?.replace(/\*\*/g, '') || '';
                if (fc) {
                  textParts.push(fc);
                  htmlParts.push(`<p>${this._escapeHtml(fc).replace(/\n/g, '<br/>')}</p>`);
                }
              }
            }
          }
          // markdown 元素
          if (el.tag === 'markdown' && el.content) {
            const mc = el.content.replace(/\*\*/g, '');
            textParts.push(mc);
            htmlParts.push(`<p>${this._escapeHtml(mc).replace(/\n/g, '<br/>')}</p>`);
          }
          // 纯文本元素
          if (el.tag === 'plain_text' && el.content) {
            textParts.push(el.content);
            htmlParts.push(`<p>${this._escapeHtml(el.content)}</p>`);
          }
          // 按钮（跳过，不提取按钮文字）
          // action 容器
          if (el.tag === 'action' && Array.isArray(el.actions)) {
            // 跳过按钮，不需要提取
          }
          // 嵌套 elements
          if (Array.isArray(el.elements)) {
            extractFromElements(el.elements);
          }
        }
      };

      extractFromElements(cardObj.elements);

      if (textParts.length === 0) return null;

      return {
        text: textParts.join('\n'),
        html: htmlParts.join('')
      };
    } catch {
      return null;
    }
  }
  proto._getPostMessagePayload = function (contentObj) {
    if (Array.isArray(contentObj?.post?.zh_cn?.content)) {
      return {
        title: contentObj.post?.zh_cn?.title || '',
        lines: contentObj.post.zh_cn.content
      };
    }
    if (Array.isArray(contentObj?.post?.content)) {
      return {
        title: contentObj.post?.title || '',
        lines: contentObj.post.content
      };
    }
    if (Array.isArray(contentObj?.content)) {
      return {
        title: contentObj.title || '',
        lines: contentObj.content
      };
    }
    return null;
  }
  proto._buildMessageImageProxyUrl = function (messageId, imageKey) {
    const normalizedMessageId = String(messageId || '').trim();
    const normalizedImageKey = String(imageKey || '').trim();
    if (!normalizedMessageId || !normalizedImageKey) return '';
    const params = new URLSearchParams({
      message_id: normalizedMessageId,
      image_key: normalizedImageKey
    });
    return `/api/feishu/message-image?${params.toString()}`;
  }
  proto._renderInlineNode = function (node = {}, options = {}) {
    const tag = node.tag;

    if (tag === 'text') {
      let html = this._escapeHtml(node.text || '');
      const styles = Array.isArray(node.style) ? node.style : [];
      if (styles.includes('bold')) html = `<strong>${html}</strong>`;
      if (styles.includes('italic')) html = `<em>${html}</em>`;
      if (styles.includes('underline')) html = `<u>${html}</u>`;
      if (styles.includes('lineThrough')) html = `<s>${html}</s>`;
      return {
        text: node.text || '',
        html
      };
    }

    if (tag === 'a') {
      const href = this._escapeHtml(node.href || '');
      const text = node.text || node.href || '';
      return {
        text,
        html: `<a href="${href}" target="_blank" rel="noopener noreferrer">${this._escapeHtml(text)}</a>`
      };
    }

    if (tag === 'at') {
      const text = `@${node.user_name || node.text || '用户'}`;
      return {
        text,
        html: `<span class="feishu-mention">${this._escapeHtml(text)}</span>`
      };
    }

    if (tag === 'img') {
      const imageKey = String(
        node.image_key || node.imageKey || node.file_key || node.fileKey || node.token || node.image_token || ''
      ).trim();
      const imageSrc = options.messageId ? this._buildMessageImageProxyUrl(options.messageId, imageKey) : '';
      const width = Number(node.width);
      const height = Number(node.height);
      const dimensionAttrs = [
        Number.isFinite(width) && width > 0 ? ` width="${Math.min(width, 960)}"` : '',
        Number.isFinite(height) && height > 0 ? ` height="${Math.min(height, 960)}"` : ''
      ].join('');
      const figureHtml = imageSrc
        ? `<figure style="margin:12px 0;"><img src="${this._escapeHtml(imageSrc)}" alt="Feishu image" loading="lazy" referrerpolicy="no-referrer" style="display:block;max-width:min(100%,640px);height:auto;border-radius:12px;border:1px solid #e5e7eb;background:#f8fafc;"${dimensionAttrs} /><figcaption style="margin-top:6px;font-size:12px;color:#6b7280;"><a href="${this._escapeHtml(imageSrc)}" target="_blank" rel="noopener noreferrer">查看原图</a></figcaption></figure>`
        : `<p>[image]</p>`;
      return {
        text: '[image]',
        html: figureHtml,
        block: true
      };
    }

    if (tag === 'code_block') {
      const codeText = node.text || '';
      const language = node.language ? ` class="language-${this._escapeHtml(node.language)}"` : '';
      return {
        text: codeText,
        html: `<pre><code${language}>${this._escapeHtml(codeText)}</code></pre>`,
        block: true
      };
    }

    return { text: '', html: '' };
  }
  proto._sanitizePostLines = function (lines = [], { stripLeadingMention = false, stripLeadingTriggerWords = [] } = {}) {
    const clonedLines = lines.map((line = []) => line.map((node = {}) => ({ ...node })));
    let removedMention = !stripLeadingMention;
    let removedTrigger = stripLeadingTriggerWords.length === 0;
    const triggerPattern = stripLeadingTriggerWords.length
      ? new RegExp(`^(?:${stripLeadingTriggerWords
          .sort((a, b) => b.length - a.length)
          .map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
          .join('|')})(?:\\s|[:：-])*`, 'i')
      : null;

    for (const line of clonedLines) {
      for (const node of line) {
        if (!removedMention) {
          if (node.tag === 'at') {
            node.__skip = true;
            removedMention = true;
            continue;
          }
          if (node.tag === 'text' && !(node.text || '').trim()) {
            node.text = '';
            continue;
          }
          removedMention = true;
        }

        if (!removedTrigger && node.tag === 'text') {
          const rawText = node.text || '';
          const leadingWhitespace = rawText.match(/^\s*/)?.[0] || '';
          const trimmedText = rawText.slice(leadingWhitespace.length);
          const matched = triggerPattern?.exec(trimmedText);
          if (matched) {
            node.text = leadingWhitespace + trimmedText.slice(matched[0].length);
            removedTrigger = true;
            continue;
          }
          if (trimmedText.length > 0) {
            removedTrigger = true;
          }
        }
      }
    }

    return clonedLines;
  }
  proto.extractMessageBody = function (content, options = {}) {
    try {
      const {
        includeTitle = false,
        stripLeadingMention = true,
        stripLeadingTriggerWords = [],
        messageId = ''
      } = options;
      const contentObj = typeof content === 'string' ? JSON.parse(content) : content;

      if (typeof contentObj?.text === 'string') {
        let text = contentObj.text.replace(/@_user_\d+\s*/g, '');
        if (stripLeadingTriggerWords.length > 0) {
          text = this._stripLeadingTriggerWordsFromText(text, stripLeadingTriggerWords);
        }
        text = text.trim();
        return {
          text,
          html: text ? `<p>${this._escapeHtml(text).replace(/\n/g, '<br/>')}</p>` : '',
          isRichText: false
        };
      }

      if (typeof contentObj?.content?.text === 'string') {
        let text = contentObj.content.text.replace(/@_user_\d+\s*/g, '');
        if (stripLeadingTriggerWords.length > 0) {
          text = this._stripLeadingTriggerWordsFromText(text, stripLeadingTriggerWords);
        }
        text = text.trim();
        return {
          text,
          html: text ? `<p>${this._escapeHtml(text).replace(/\n/g, '<br/>')}</p>` : '',
          isRichText: false
        };
      }

      const postPayload = this._getPostMessagePayload(contentObj);
      if (!postPayload) {
        const fallbackText = typeof content === 'string' ? content : '';
        return {
          text: fallbackText,
          html: fallbackText ? `<p>${this._escapeHtml(fallbackText).replace(/\n/g, '<br/>')}</p>` : '',
          isRichText: false
        };
      }

      const lines = this._sanitizePostLines(postPayload.lines, { stripLeadingMention, stripLeadingTriggerWords });
      const textParts = [];
      const htmlParts = [];

      if (includeTitle && postPayload.title) {
        textParts.push(postPayload.title);
        htmlParts.push(`<p><strong>${this._escapeHtml(postPayload.title)}</strong></p>`);
      }

      for (const line of lines) {
        const renderedNodes = line
          .filter(node => !node.__skip)
          .map(node => this._renderInlineNode(node, { messageId }))
          .filter(node => node.text || node.html);

        if (renderedNodes.length === 0) continue;

        const hasBlockNode = renderedNodes.some(node => node.block);
        if (hasBlockNode) {
          for (const node of renderedNodes) {
            if (node.text) textParts.push(node.text.replace(/\n$/, ''));
            if (node.html) htmlParts.push(node.html);
          }
          continue;
        }

        const lineText = renderedNodes.map(node => node.text).join('');
        const lineHtml = renderedNodes.map(node => node.html).join('');
        if (!lineText.trim()) continue;
        textParts.push(lineText.trimEnd());
        if (lineHtml) htmlParts.push(`<p>${lineHtml}</p>`);
      }

      return {
        text: textParts.join('\n').trim(),
        html: htmlParts.join(''),
        isRichText: true
      };
    } catch {
      const fallbackText = typeof content === 'string' ? content : '';
      return {
        text: fallbackText,
        html: fallbackText ? `<p>${this._escapeHtml(fallbackText).replace(/\n/g, '<br/>')}</p>` : '',
        isRichText: false
      };
    }
  }
  proto._extractImageKeysFromContent = function (contentObj) {
    const keys = new Set();
    if (!contentObj || typeof contentObj !== 'object') return [];

    const normalizeKey = (value) => {
      const trimmed = String(value || '').trim();
      return trimmed ? trimmed : null;
    };
    const addKey = (value) => {
      const normalized = normalizeKey(value);
      if (normalized) keys.add(normalized);
    };
    const collectFromLines = (lines) => {
      if (!Array.isArray(lines)) return;
      for (const row of lines) {
        if (!Array.isArray(row)) continue;
        for (const item of row) {
          if (!item || typeof item !== 'object') continue;
          if (item.tag !== 'img') continue;
          addKey(item.image_key || item.imageKey || item.file_key || item.fileKey || item.token || item.image_token);
        }
      }
    };

    addKey(contentObj.image_key);
    addKey(contentObj.imageKey);
    addKey(contentObj.file_key);
    addKey(contentObj.fileKey);

    if (contentObj.content) {
      collectFromLines(contentObj.content);
    }
    if (contentObj.post?.zh_cn?.content) {
      collectFromLines(contentObj.post.zh_cn.content);
    }
    if (contentObj.post?.content) {
      collectFromLines(contentObj.post.content);
    }

    return Array.from(keys).filter(Boolean);
  }
  proto.extractImageKeysFromMessage = function (message) {
    if (!message) return [];
    const content = message?.content;
    let contentObj = null;
    if (content && typeof content === 'object') {
      contentObj = content;
    } else if (typeof content === 'string') {
      try {
        contentObj = JSON.parse(content);
      } catch {
        contentObj = null;
      }
    }
    return this._extractImageKeysFromContent(contentObj);
  }
  proto.extractResourceKeysFromMessageDetail = function (messageDetail) {
    const keys = new Set();
    if (!messageDetail) return [];

    const addKey = (value) => {
      const trimmed = String(value || '').trim();
      if (trimmed) keys.add(trimmed);
    };
    const collectFromMessage = (msg) => {
      if (!msg || typeof msg !== 'object') return;
      const resources = msg.resources || msg.body?.resources || msg.body?.content?.resources;
      if (Array.isArray(resources)) {
        for (const res of resources) {
          addKey(res?.file_key || res?.fileKey || res?.key);
        }
      }
      const content = msg.body?.content ?? msg.content;
      let contentObj = null;
      if (content && typeof content === 'object') {
        contentObj = content;
      } else if (typeof content === 'string') {
        try {
          contentObj = JSON.parse(content);
        } catch {
          contentObj = null;
        }
      }
      if (contentObj) {
        const contentKeys = this._extractImageKeysFromContent(contentObj);
        for (const k of contentKeys) addKey(k);
      }
    };

    const data = messageDetail?.data ?? messageDetail;
    if (Array.isArray(data?.items)) {
      data.items.forEach(collectFromMessage);
    } else if (data?.message) {
      collectFromMessage(data.message);
    } else {
      collectFromMessage(data);
    }

    return Array.from(keys).filter(Boolean);
  }
  proto.fetchMessageImageForRichText = async function (messageId, imageKey) {
    const normalizedMessageId = String(messageId || '').trim();
    const normalizedImageKey = String(imageKey || '').trim();
    if (!normalizedImageKey) {
      throw new Error('imageKey is required');
    }

    let resourceError = null;
    if (normalizedMessageId) {
      try {
        return await feishuClient.downloadMessageResource(normalizedMessageId, normalizedImageKey, 'image');
      } catch (error) {
        resourceError = error;
        logger.info('[FEISHU_EXT] downloadMessageResource failed, fallback to message detail', {
          messageId: normalizedMessageId,
          fileKey: normalizedImageKey,
          error: error?.message || error
        });
      }

      try {
        const detail = await feishuClient.getMessageById(normalizedMessageId);
        const candidateKeys = [normalizedImageKey, ...this.extractResourceKeysFromMessageDetail(detail)]
          .map(value => String(value || '').trim())
          .filter(Boolean)
          .filter((value, index, list) => list.indexOf(value) === index);
        logger.info('[FEISHU_EXT] Resolved message resource keys for rich text image', {
          messageId: normalizedMessageId,
          count: candidateKeys.length
        });

        for (const key of candidateKeys) {
          try {
            return await feishuClient.downloadMessageResource(normalizedMessageId, key, 'image');
          } catch (error) {
            resourceError = error;
          }
        }
      } catch (error) {
        resourceError = error;
        logger.warn('[FEISHU_EXT] Failed to fetch message detail for rich text image', {
          messageId: normalizedMessageId,
          error: error?.message || error
        });
      }
    }

    try {
      return await feishuClient.downloadMessageImage(normalizedImageKey);
    } catch (error) {
      throw error || resourceError || new Error('Failed to fetch feishu image');
    }
  }
  proto.saveFollowupImagesAsAttachments = async function (ticketId, actorId, imageKeys, messageId) {
    const result = { attachments: [], failed: [], imageKeyToUrl: {} };
    if (!ticketId || !actorId || !Array.isArray(imageKeys) || imageKeys.length === 0) {
      return result;
    }

    const ticketService = await import('../tickets/ticket.service.js');
    let tenantId = null;
    try {
      const [trows] = await pool.query('SELECT tenant_id FROM tickets WHERE id = ? LIMIT 1', [ticketId]);
      const rawTid = trows?.[0]?.tenant_id;
      tenantId = rawTid != null && String(rawTid).trim() !== '' ? String(rawTid).trim() : null;
    } catch {
      tenantId = null;
    }
    const ossClient = await getOSSClientForTenant(tenantId);
    let cachedResourceKeys = null;
    let cachedResourceKeysLoaded = false;
    for (let i = 0; i < imageKeys.length; i += 1) {
      const imageKey = imageKeys[i];
      if (!imageKey) continue;
      try {
        let download = null;
        try {
          download = await feishuClient.downloadMessageImage(imageKey);
        } catch (imageErr) {
          if (!messageId) throw imageErr;
          logger.error('[FEISHU_EXT] downloadMessageImage failed, fallback to message resource', {
            messageId,
            fileKey: imageKey,
            error: imageErr?.message || imageErr
          });

          // 1) Try downloading resource directly using image_key as file_key
          try {
            download = await feishuClient.downloadMessageResource(messageId, imageKey, 'image');
          } catch (directErr) {
            // 2) Fallback: fetch message detail to resolve real file_key list
            const candidateKeys = [];
            const pushUnique = (value) => {
              const trimmed = String(value || '').trim();
              if (!trimmed) return;
              if (!candidateKeys.includes(trimmed)) candidateKeys.push(trimmed);
            };
            pushUnique(imageKey);
            if (!cachedResourceKeysLoaded) {
              cachedResourceKeysLoaded = true;
              try {
                const detail = await feishuClient.getMessageById(messageId);
                cachedResourceKeys = this.extractResourceKeysFromMessageDetail(detail);
                logger.info('[FEISHU_EXT] Resolved message resource keys', {
                  messageId,
                  count: cachedResourceKeys?.length || 0
                });
              } catch (detailErr) {
                logger.warn('[FEISHU_EXT] Failed to fetch message detail for resources', {
                  messageId,
                  error: detailErr?.message || detailErr
                });
                cachedResourceKeys = [];
              }
            }
            if (Array.isArray(cachedResourceKeys)) {
              for (const key of cachedResourceKeys) {
                pushUnique(key);
              }
            }
            let resourceError = null;
            for (const key of candidateKeys) {
              try {
                download = await feishuClient.downloadMessageResource(messageId, key, 'image');
                if (download) break;
              } catch (resErr) {
                resourceError = resErr;
              }
            }
            if (!download) {
              throw resourceError || directErr || imageErr;
            }
          }
        }
        const buffer = download?.buffer;
        if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
          result.failed.push(imageKey);
          continue;
        }

        const contentType = download?.contentType || 'application/octet-stream';
        const ext = inferImageExt(contentType) || 'png';
        const hash = crypto.createHash('sha1').update(imageKey).digest('hex').slice(0, 8);
        const fileName = `feishu-image-${Date.now()}-${hash}.${ext}`;
        const safeName = sanitizePathSegment(fileName);
        const filePath = path.posix.join('tickets', safeName);

        if (ossClient) {
          await ossClient.put(filePath, buffer, {
            headers: {
              'Content-Type': contentType || 'application/octet-stream',
              'x-oss-object-acl': 'private'
            }
          });
        } else {
          const localDir = path.join(LOCAL_UPLOADS_DIR, path.dirname(filePath));
          if (!fs.existsSync(localDir)) {
            fs.mkdirSync(localDir, { recursive: true });
          }
          const localPath = path.join(LOCAL_UPLOADS_DIR, filePath);
          fs.writeFileSync(localPath, buffer);
        }

        const attachment = await ticketService.createAttachment(
          String(ticketId),
          String(actorId),
          {
            fileName: safeName,
            filePath,
            fileSize: buffer.length,
            fileType: contentType || 'application/octet-stream'
          }
        );
        result.attachments.push(attachment);
        result.imageKeyToUrl[imageKey] = `/api/oss/proxy?key=${encodeURIComponent(filePath)}`;
      } catch (error) {
        logger.warn('[FEISHU_EXT] 保存飞书图片附件失败', { imageKey, error: error?.message || error });
        result.failed.push(imageKey);
      }
    }
    return result;
  }
  proto.saveFollowupImagesForInline = async function (imageKeys, messageId, tenantId = null) {
    const result = { items: [], failed: [] };
    if (!Array.isArray(imageKeys) || imageKeys.length === 0) return result;

    const tid = tenantId != null && String(tenantId).trim() !== '' ? String(tenantId).trim() : null;
    const ossClient = await getOSSClientForTenant(tid);
    for (const imageKey of imageKeys) {
      if (!imageKey) continue;
      try {
        const download = await this.fetchMessageImageForRichText(messageId, imageKey);
        const buffer = download?.buffer;
        if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
          result.failed.push(imageKey);
          continue;
        }

        const contentType = download?.contentType || 'application/octet-stream';
        const ext = inferImageExt(contentType) || 'png';
        const hash = crypto.createHash('sha1').update(imageKey).digest('hex').slice(0, 8);
        const fileName = `feishu-inline-${Date.now()}-${hash}.${ext}`;
        const safeName = sanitizePathSegment(fileName);
        const filePath = path.posix.join('tickets', safeName);

        if (ossClient) {
          await ossClient.put(filePath, buffer, {
            headers: {
              'Content-Type': contentType || 'application/octet-stream',
              'x-oss-object-acl': 'private'
            }
          });
        } else {
          const localDir = path.join(LOCAL_UPLOADS_DIR, path.dirname(filePath));
          if (!fs.existsSync(localDir)) {
            fs.mkdirSync(localDir, { recursive: true });
          }
          const localPath = path.join(LOCAL_UPLOADS_DIR, filePath);
          fs.writeFileSync(localPath, buffer);
        }

        const url = `/api/oss/proxy?key=${encodeURIComponent(filePath)}`;
        result.items.push({ imageKey, filePath, url });
      } catch (error) {
        logger.warn('[FEISHU_EXT] Failed to save inline image', { imageKey, error: error?.message || error });
        result.failed.push(imageKey);
      }
    }
    return result;
  }
}
