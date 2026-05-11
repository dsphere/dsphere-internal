import fs from 'fs';
import path from 'path';
import util from 'util';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Capture original console methods to avoid recursion and allow restoration
const originalConsole = {
    log: console.log,
    error: console.error,
    warn: console.warn,
    debug: console.debug,
    info: console.info
};

// Create logs directory if it doesn't exist
const logsDir = path.join(__dirname, '../../logs');
if (!fs.existsSync(logsDir)) {
    fs.mkdirSync(logsDir, { recursive: true });
}

// Log levels
const LOG_LEVELS = {
    ERROR: 'ERROR',
    WARN: 'WARN',
    INFO: 'INFO',
    DEBUG: 'DEBUG'
};

// Global log level store (allows dynamic updates)
const globalLogLevel = {
    level: process.env.LOG_LEVEL || 'INFO'
};

// Color codes for console output
const COLORS = {
    ERROR: '\x1b[31m', // Red
    WARN: '\x1b[33m',  // Yellow
    INFO: '\x1b[36m',  // Cyan
    DEBUG: '\x1b[90m', // Gray
    RESET: '\x1b[0m'
};

class Logger {
    constructor(module = 'APP') {
        this.module = module;
        // Use global log level reference so all loggers share the same level
        this._globalLevel = globalLogLevel;
    }

    /**
     * Get current log level
     */
    get level() {
        return this._globalLevel.level;
    }

    /**
     * Set log level globally for all loggers
     */
    setLevel(level) {
        const upperLevel = level.toUpperCase();
        if (!LOG_LEVELS[upperLevel]) {
            throw new Error(`Invalid log level: ${level}. Must be one of: ERROR, WARN, INFO, DEBUG`);
        }
        globalLogLevel.level = upperLevel;
    }

    getTimestamp() {
        return new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai', hour12: false }).replace(' ', 'T') + '+08:00';
    }

    /**
     * Get log file path for today
     */
    getLogFilePath(level) {
        const date = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' });
        return path.join(logsDir, `${level.toLowerCase()}-${date}.log`);
    }

    /**
     * Format log message
     */
    formatMessage(level, message, meta = {}) {
        const timestamp = this.getTimestamp();
        const metaStr = Object.keys(meta).length > 0 ? ` | ${JSON.stringify(meta)}` : '';
        return `[${timestamp}] [${level}] [${this.module}] ${message}${metaStr}`;
    }

    /**
     * Write log to file
     */
    writeToFile(level, formattedMessage) {
        try {
            const logFile = this.getLogFilePath(level);
            const logEntry = formattedMessage + '\n';
            fs.appendFileSync(logFile, logEntry, 'utf8');

            // Also write to combined log
            const combinedLogFile = this.getLogFilePath('combined');
            fs.appendFileSync(combinedLogFile, logEntry, 'utf8');
        } catch (error) {
            originalConsole.error('Failed to write to log file:', error);
        }
    }

    /**
     * Write to console with colors
     */
    writeToConsole(level, message, meta = {}) {
        const color = COLORS[level] || COLORS.RESET;
        const timestamp = this.getTimestamp();
        const metaStr = Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : '';
        originalConsole.log(`${color}[${timestamp}] [${level}] [${this.module}]${COLORS.RESET} ${message}${metaStr}`);
    }

    /**
     * Check if log level should be logged
     */
    shouldLog(level) {
        const levels = ['ERROR', 'WARN', 'INFO', 'DEBUG'];
        const currentLevelIndex = levels.indexOf(this._globalLevel.level);
        const messageLevelIndex = levels.indexOf(level);
        return messageLevelIndex <= currentLevelIndex;
    }

    /**
     * Log message
     */
    log(level, message, meta = {}) {
        if (!this.shouldLog(level)) return;

        const formattedMessage = this.formatMessage(level, message, meta);

        // Write to console
        this.writeToConsole(level, message, meta);

        // Write to file only if LOG_TO_CONSOLE is not enabled
        if (process.env.LOG_TO_CONSOLE !== 'true') {
            this.writeToFile(level, formattedMessage);
        }
    }

    /**
     * Log error
     */
    error(message, error = null, meta = {}) {
        const errorMeta = { ...meta };
        if (error) {
            errorMeta.error = {
                message: error.message,
                stack: error.stack,
                code: error.code
            };
        }
        this.log(LOG_LEVELS.ERROR, message, errorMeta);
    }

    /**
     * Log warning
     */
    warn(message, meta = {}) {
        this.log(LOG_LEVELS.WARN, message, meta);
    }

    /**
     * Log info
     */
    info(message, meta = {}) {
        this.log(LOG_LEVELS.INFO, message, meta);
    }

    /**
     * Log debug
     */
    debug(message, meta = {}) {
        this.log(LOG_LEVELS.DEBUG, message, meta);
    }

    /**
     * Log HTTP request
     */
    logRequest(req, res, duration) {
        const meta = {
            requestId: req.requestId,
            method: req.method,
            url: req.url,
            statusCode: res.statusCode,
            duration: `${duration}ms`,
            ip: req.ip || req.connection.remoteAddress,
            userAgent: req.get('user-agent')
        };

        if (req.user) {
            meta.userId = req.user.id;
            meta.username = req.user.username;
        }

        const level = res.statusCode >= 500 ? LOG_LEVELS.ERROR :
            res.statusCode >= 400 ? LOG_LEVELS.WARN :
                LOG_LEVELS.INFO;

        this.log(level, `${req.method} ${req.url} ${res.statusCode}`, meta);
    }

    /**
     * Log database query
     */
    logQuery(query, params = [], duration = 0) {
        this.debug('Database Query', {
            query: query.substring(0, 200), // Truncate long queries
            params: params.length > 0 ? params : undefined,
            duration: `${duration}ms`
        });
    }

    /**
     * Log email operation
     */
    logEmail(operation, details = {}) {
        this.info(`Email: ${operation}`, details);
    }

    /**
     * Log authentication event
     */
    logAuth(event, details = {}) {
        this.info(`Auth: ${event}`, details);
    }

    /**
     * Log AI operation
     */
    logAI(operation, details = {}) {
        this.info(`AI: ${operation}`, details);
    }
}

/**
 * Create logger instance for a module
 */
export function createLogger(module) {
    return new Logger(module);
}

/**
 * Set global log level for all loggers
 * @param {string} level - One of: ERROR, WARN, INFO, DEBUG
 */
export function setGlobalLogLevel(level) {
    const upperLevel = level.toUpperCase();
    if (!LOG_LEVELS[upperLevel]) {
        throw new Error(`Invalid log level: ${level}. Must be one of: ERROR, WARN, INFO, DEBUG`);
    }
    globalLogLevel.level = upperLevel;
    return globalLogLevel.level;
}

/**
 * Get current global log level
 */
export function getGlobalLogLevel() {
    return globalLogLevel.level;
}

/**
 * Default logger instance
 */
export const logger = new Logger('APP');

/**
 * Express middleware for request logging
 */
export function requestLogger(req, res, next) {
    const start = Date.now();
    const logger = createLogger('HTTP');
    const requestId = req.headers['x-request-id'] || crypto.randomUUID();
    req.requestId = String(requestId);
    res.setHeader('x-request-id', String(requestId));
    res.setHeader('x-trace-id', String(requestId));

    // Log request
    logger.info(`→ ${req.method} ${req.url}`, {
        requestId: req.requestId,
        ip: req.ip || req.connection.remoteAddress,
        userAgent: req.get('user-agent')
    });

    // Capture response
    const originalSend = res.send;
    res.send = function (data) {
        const duration = Date.now() - start;
        logger.logRequest(req, res, duration);
        if (duration > 1200) {
            logger.warn('Slow request detected', {
                requestId: req.requestId,
                method: req.method,
                url: req.url,
                durationMs: duration
            });
        }
        originalSend.call(this, data);
    };

    next();
}

/**
 * Clean up old log files (older than 30 days)
 */
export function cleanupOldLogs(daysToKeep = 30) {
    try {
        const files = fs.readdirSync(logsDir);
        const now = Date.now();
        const maxAge = daysToKeep * 24 * 60 * 60 * 1000;

        files.forEach(file => {
            const filePath = path.join(logsDir, file);
            const stats = fs.statSync(filePath);
            const age = now - stats.mtime.getTime();

            if (age > maxAge) {
                fs.unlinkSync(filePath);
                originalConsole.log(`Deleted old log file: ${file}`);
            }
        });
    } catch (error) {
        originalConsole.error('Failed to cleanup old logs:', error);
    }
}

/**
 * Override global console methods to use logger
 * This ensures all logs (including third-party libs) are captured in log files
 */
export function overrideConsole() {
    // Skip console override if LOG_TO_CONSOLE is enabled (for debugging)
    if (process.env.LOG_TO_CONSOLE === 'true') {
        originalConsole.log('[Logger] LOG_TO_CONSOLE enabled - using native console output');
        return;
    }

    console.log = (...args) => {
        logger.info(util.format(...args));
    };

    console.info = (...args) => {
        logger.info(util.format(...args));
    };

    console.warn = (...args) => {
        logger.warn(util.format(...args));
    };

    console.error = (...args) => {
        // Try to find an Error object in args to extract stack trace
        const errorObj = args.find(arg => arg instanceof Error);
        const message = util.format(...args);

        if (errorObj) {
            logger.error(message, errorObj);
        } else {
            logger.error(message);
        }
    };

    console.debug = (...args) => {
        logger.debug(util.format(...args));
    };
}

export default logger;
