/**
 * feishu.client.js getMessageContent 方法单元测试
 */

import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import feishuClient from './feishu.client.js';

describe('feishu.client.getMessageContent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('getMessageContent', () => {
    it('should throw error when messageId is empty', async () => {
      await expect(feishuClient.getMessageContent('')).rejects.toThrow('messageId is required');
      await expect(feishuClient.getMessageContent(null)).rejects.toThrow('messageId is required');
    });

    it('should handle text message', async () => {
      const mockResponse = {
        items: [{
          msg_type: 'text',
          body: {
            content: JSON.stringify({ text: '测试消息内容' })
          }
        }]
      };
      jest.spyOn(feishuClient, 'getMessageById').mockResolvedValue(mockResponse);
      
      const result = await feishuClient.getMessageContent('om_test_123');
      
      expect(result.type).toBe('text');
      expect(result.text).toBe('测试消息内容');
      expect(result.imageKeys).toEqual([]);
    });

    it('should handle post message with text', async () => {
      const mockResponse = {
        items: [{
          msg_type: 'post',
          body: {
            content: JSON.stringify({
              zh_cn: {
                content: [
                  [{ tag: 'text', text: '第一行内容' }],
                  [{ tag: 'text', text: '第二行内容' }]
                ]
              }
            })
          }
        }]
      };
      jest.spyOn(feishuClient, 'getMessageById').mockResolvedValue(mockResponse);
      
      const result = await feishuClient.getMessageContent('om_test_123');
      
      expect(result.type).toBe('post');
      expect(result.text).toContain('第一行内容');
      expect(result.text).toContain('第二行内容');
    });

    it('should handle post message with images', async () => {
      const mockResponse = {
        items: [{
          msg_type: 'post',
          body: {
            content: JSON.stringify({
              zh_cn: {
                content: [
                  [
                    { tag: 'text', text: '文字' },
                    { tag: 'img', image_key: 'img_key_123' }
                  ],
                  [{ tag: 'img', image_key: 'img_key_456' }]
                ]
              }
            })
          }
        }]
      };
      jest.spyOn(feishuClient, 'getMessageById').mockResolvedValue(mockResponse);
      
      const result = await feishuClient.getMessageContent('om_test_123');
      
      expect(result.type).toBe('post');
      expect(result.imageKeys).toContain('img_key_123');
      expect(result.imageKeys).toContain('img_key_456');
      expect(result.imageKeys.length).toBe(2);
    });

    it('should handle post message with at mentions', async () => {
      const mockResponse = {
        items: [{
          msg_type: 'post',
          body: {
            content: JSON.stringify({
              zh_cn: {
                content: [
                  [
                    { tag: 'text', text: '你好 ' },
                    { tag: 'at', user_name: '张三', user_id: 'ou_xxx' },
                    { tag: 'text', text: ' 请查看' }
                  ]
                ]
              }
            })
          }
        }]
      };
      jest.spyOn(feishuClient, 'getMessageById').mockResolvedValue(mockResponse);
      
      const result = await feishuClient.getMessageContent('om_test_123');
      
      expect(result.text).toContain('@张三');
    });

    it('should handle post message with links', async () => {
      const mockResponse = {
        items: [{
          msg_type: 'post',
          body: {
            content: JSON.stringify({
              zh_cn: {
                content: [
                  [
                    { tag: 'text', text: '点击 ' },
                    { tag: 'a', text: '这里', href: 'https://example.com' }
                  ]
                ]
              }
            })
          }
        }]
      };
      jest.spyOn(feishuClient, 'getMessageById').mockResolvedValue(mockResponse);
      
      const result = await feishuClient.getMessageContent('om_test_123');
      
      expect(result.richText).toContain('[这里](https://example.com)');
    });

    it('should handle image message', async () => {
      const mockResponse = {
        items: [{
          msg_type: 'image',
          body: {
            content: JSON.stringify({ image_key: 'img_key_789' })
          }
        }]
      };
      jest.spyOn(feishuClient, 'getMessageById').mockResolvedValue(mockResponse);
      
      const result = await feishuClient.getMessageContent('om_test_123');
      
      expect(result.type).toBe('image');
      expect(result.imageKeys).toContain('img_key_789');
    });

    it('should handle file message', async () => {
      const mockResponse = {
        items: [{
          msg_type: 'file',
          body: {
            content: JSON.stringify({ file_name: 'document.pdf' })
          }
        }]
      };
      jest.spyOn(feishuClient, 'getMessageById').mockResolvedValue(mockResponse);
      
      const result = await feishuClient.getMessageContent('om_test_123');
      
      expect(result.type).toBe('file');
      expect(result.text).toContain('document.pdf');
    });

    it('should handle empty response', async () => {
      const mockResponse = { items: [] };
      jest.spyOn(feishuClient, 'getMessageById').mockResolvedValue(mockResponse);
      
      const result = await feishuClient.getMessageContent('om_test_123');
      
      expect(result.type).toBe('unknown');
      expect(result.text).toBe('');
    });

    it('should handle interactive message', async () => {
      const mockResponse = {
        items: [{
          msg_type: 'interactive',
          body: {
            content: JSON.stringify({ config: {}, elements: [] })
          }
        }]
      };
      jest.spyOn(feishuClient, 'getMessageById').mockResolvedValue(mockResponse);
      
      const result = await feishuClient.getMessageContent('om_test_123');
      
      expect(result.type).toBe('interactive');
      expect(result.text).toBe('[交互卡片]');
    });

    it('should handle malformed content gracefully', async () => {
      const mockResponse = {
        items: [{
          msg_type: 'text',
          body: {
            content: 'not valid json'
          }
        }]
      };
      jest.spyOn(feishuClient, 'getMessageById').mockResolvedValue(mockResponse);
      
      const result = await feishuClient.getMessageContent('om_test_123');
      
      expect(result.type).toBe('text');
      expect(result.text).toBe('');
    });
  });

  describe('_extractPostText', () => {
    it('should extract text from post content', () => {
      const content = {
        zh_cn: {
          content: [
            [{ tag: 'text', text: 'Hello' }],
            [{ tag: 'text', text: 'World' }]
          ]
        }
      };
      
      const result = feishuClient._extractPostText(content);
      
      expect(result).toBe('Hello\nWorld');
    });

    it('should handle empty content', () => {
      expect(feishuClient._extractPostText(null)).toBe('');
      expect(feishuClient._extractPostText({})).toBe('');
    });

    it('should format links as markdown', () => {
      const content = {
        zh_cn: {
          content: [
            [{ tag: 'a', text: 'Link', href: 'https://example.com' }]
          ]
        }
      };
      
      const result = feishuClient._extractPostText(content);
      
      expect(result).toBe('[Link](https://example.com)');
    });
  });

  describe('_extractPlainTextFromPost', () => {
    it('should extract plain text without formatting', () => {
      const content = {
        zh_cn: {
          content: [
            [
              { tag: 'text', text: 'Hello ' },
              { tag: 'at', user_name: 'User' },
              { tag: 'img', image_key: 'xxx' }
            ]
          ]
        }
      };
      
      const result = feishuClient._extractPlainTextFromPost(content);
      
      expect(result).toContain('Hello');
      expect(result).toContain('@User');
      expect(result).not.toContain('xxx');
    });
  });

  describe('_extractImageKeysFromPost', () => {
    it('should extract all image keys', () => {
      const content = {
        zh_cn: {
          content: [
            [{ tag: 'img', image_key: 'key1' }],
            [{ tag: 'text', text: 'text' }, { tag: 'img', image_key: 'key2' }]
          ]
        }
      };
      
      const result = feishuClient._extractImageKeysFromPost(content);
      
      expect(result).toEqual(['key1', 'key2']);
    });

    it('should return empty array for content without images', () => {
      const content = {
        zh_cn: {
          content: [
            [{ tag: 'text', text: 'no images' }]
          ]
        }
      };
      
      const result = feishuClient._extractImageKeysFromPost(content);
      
      expect(result).toEqual([]);
    });
  });
});
