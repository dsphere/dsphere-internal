/**
 * 飞书模块统一日志
 * 与主应用一致，写入项目根目录下的 logs/：feishu.log、feishu-error.log
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import winston from 'winston';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// 与 server/utils/logger.js 一致：日志目录为项目根下的 logs/（server 同级）
const logsDir = path.resolve(__dirname, '../../../logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

const feishuLogPath = path.join(logsDir, 'feishu.log');
const feishuErrorPath = path.join(logsDir, 'feishu-error.log');

function shanghaiTimestamp() {
  return winston.format((info) => {
    info.timestamp = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai', hour12: false }).replace(' ', 'T') + '+08:00';
    return info;
  })();
}

const rootFeishuLogger = winston.createLogger({
  level: process.env.FEISHU_LOG_LEVEL || 'info',
  format: winston.format.combine(
    shanghaiTimestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'feishu' },
  transports: [
    new winston.transports.File({ filename: feishuErrorPath, level: 'error' }),
    new winston.transports.File({ filename: feishuLogPath })
  ]
});

if (process.env.NODE_ENV !== 'production') {
  rootFeishuLogger.add(
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ level, message, timestamp, service, ...meta }) => {
          const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
          return `${timestamp} [${level}] [${service || 'feishu'}] ${message}${metaStr}`;
        })
      )
    })
  );
}

/**
 * 获取飞书子 logger，日志写入与主应用相同的 logs/ 目录：feishu.log、feishu-error.log
 * @param {string} serviceName 子模块名，如 'feishu-client'、'feishu-controller'
 * @returns {winston.Logger}
 */
export function createFeishuLogger(serviceName) {
  return rootFeishuLogger.child({ service: serviceName });
}

export default createFeishuLogger('feishu');
