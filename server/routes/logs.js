import express from 'express';
import { createLogger, setGlobalLogLevel, getGlobalLogLevel } from '../utils/logger.js';
import { reportErrorToSystemLog } from '../utils/reportErrorToSystemLog.js';

const router = express.Router();
const logger = createLogger('FRONTEND_LOGS');

/**
 * POST /api/logs
 * Receive logs from frontend and write to server log files
 */
router.post('/', (req, res) => {
    try {
        const { logs } = req.body;

        if (!Array.isArray(logs)) {
            return res.status(400).json({ error: 'Logs must be an array' });
        }

        // Process each log entry
        logs.forEach(log => {
            const { level, module, message, meta, timestamp } = log;

            // Create a logger for the frontend module
            const frontendLogger = createLogger(`FRONTEND:${module}`);

            // Log based on level
            switch (level) {
                case 'ERROR':
                    frontendLogger.error(message, null, { ...meta, clientTimestamp: timestamp });
                    break;
                case 'WARN':
                    frontendLogger.warn(message, { ...meta, clientTimestamp: timestamp });
                    break;
                case 'INFO':
                    frontendLogger.info(message, { ...meta, clientTimestamp: timestamp });
                    break;
                case 'DEBUG':
                    frontendLogger.debug(message, { ...meta, clientTimestamp: timestamp });
                    break;
                default:
                    frontendLogger.info(message, { ...meta, clientTimestamp: timestamp });
            }
        });

        res.json({ success: true, received: logs.length });
    } catch (error) {
        logger.error('Failed to process frontend logs', error);
        reportErrorToSystemLog(error, req);
        res.status(500).json({ error: 'Failed to process logs' });
    }
});

/**
 * PATCH /api/log-level
 * Dynamically change the global log level (admin only)
 */
router.patch('/', (req, res) => {
    try {
        const { level } = req.body;

        if (!level) {
            return res.status(400).json({ error: 'level is required' });
        }

        const newLevel = setGlobalLogLevel(level);
        logger.info(`Log level changed to ${newLevel} by ${req.auth?.userId || 'unknown'}`);
        res.json({ success: true, level: newLevel });
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

/**
 * GET /api/log-level
 * Get the current global log level
 */
router.get('/', (req, res) => {
    res.json({ level: getGlobalLogLevel() });
});

export default router;
