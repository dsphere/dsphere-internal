/**
 * AI module unified logging.
 * Writes to logs/AI.log and logs/AI-error.log in the project root.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import winston from 'winston';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const logsDir = path.join(__dirname, '../../../logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

const aiLogPath = path.join(logsDir, 'AI.log');
const aiErrorPath = path.join(logsDir, 'AI-error.log');

const rootAiLogger = winston.createLogger({
  level: process.env.AI_LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'ai' },
  transports: [
    new winston.transports.File({ filename: aiErrorPath, level: 'error' }),
    new winston.transports.File({ filename: aiLogPath })
  ]
});

if (process.env.NODE_ENV !== 'production') {
  rootAiLogger.add(
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ level, message, timestamp, service, ...meta }) => {
          const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
          return `${timestamp} [${level}] [${service || 'ai'}] ${message}${metaStr}`;
        })
      )
    })
  );
}

/**
 * Get an AI sub-logger that writes to logs/AI.log and logs/AI-error.log.
 * @param {string} serviceName - Sub-module name, e.g., 'ai-chat-service', 'ai-model'
 * @returns {winston.Logger}
 */
export function createAiLogger(serviceName) {
  return rootAiLogger.child({ service: serviceName });
}

export default createAiLogger('ai');
