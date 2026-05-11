/**
 * 飞书 AI 机器人 - 长连接已统一
 *
 * AI 不再单独启动长连接。由唯一长连接（feishu.ws-client）根据会话类型分发：
 * - 单聊（p2p）-> handleAiMessageEvent
 * - 群聊 -> handleMessageEvent（群组/工单逻辑；群内 @ 机器人且未匹配命令时由 controller 再调 AI）
 *
 * 本模块保留 start/stop/restart/getClient 接口以兼容调用方，但不再创建独立连接。
 */

import { createAiLogger } from '../../utils/ai.logger.js';

const logger = createAiLogger('feishu-ai-ws-client');

export async function stopFeishuAiLongConnection() {
  logger.info('[FEISHU_AI_WS] AI 已由统一长连接处理，无独立连接需停止');
}

export async function restartFeishuAiLongConnection() {
  logger.info('[FEISHU_AI_WS] AI 已由统一长连接处理，无需单独重启');
  return startFeishuAiLongConnection();
}

export async function startFeishuAiLongConnection() {
  logger.info('[FEISHU_AI_WS] AI 能力由统一长连接按单聊/群聊场景调用，不启动独立长连接');
  return null;
}

export function getFeishuAiWSClient() {
  return null;
}
