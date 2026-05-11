/**
 * 飞书 AI 机器人客户端（复用主飞书客户端实例，统一配置）
 */

import feishuClient from './feishu.client.js';
import { createAiLogger } from '../../utils/ai.logger.js';
import { getRawConfig } from './feishu.config.service.js';

const logger = createAiLogger('feishu-ai-client');
let lastSignature = '';

function buildSignature(config) {
  return [
    config?.feishu_app_id || '',
    config?.feishu_app_secret || '',
    config?.feishu_ai_encrypt_key || config?.feishu_encrypt_key || '',
    config?.feishu_ai_verification_token || config?.feishu_verification_token || ''
  ].join('|');
}

export async function reinitializeAiClient(rawConfig) {
  const config = rawConfig || await getRawConfig();
  const appId = config.feishu_app_id || '';
  const appSecret = config.feishu_app_secret || '';
  if (!appId || !appSecret) {
    logger.warn('[FEISHU_AI_CLIENT] Missing feishu_app_id/feishu_app_secret; AI client not initialized');
    return null;
  }

  const signature = buildSignature(config);
  if (signature === lastSignature) {
    return feishuClient;
  }
  lastSignature = signature;

  await feishuClient.reinitialize({
    feishu_app_id: appId,
    feishu_app_secret: appSecret,
    feishu_encrypt_key: config.feishu_ai_encrypt_key || config.feishu_encrypt_key,
    feishu_verification_token: config.feishu_ai_verification_token || config.feishu_verification_token
  });

  return feishuClient;
}

export function getAiClient() {
  return feishuClient;
}
