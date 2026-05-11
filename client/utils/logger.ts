/**
 * Frontend Logger Utility
 * Provides structured logging for client-side operations
 * Logs are sent to the server for centralized storage
 */

import { getAuthHeaders } from './auth';

// Log levels
export const LOG_LEVELS = {
    ERROR: 'ERROR',
    WARN: 'WARN',
    INFO: 'INFO',
    DEBUG: 'DEBUG'
};

// Color codes for console output
const COLORS = {
    ERROR: 'color: #ff4444; font-weight: bold',
    WARN: 'color: #ffaa00; font-weight: bold',
    INFO: 'color: #00aaff; font-weight: bold',
    DEBUG: 'color: #888888',
    RESET: 'color: inherit'
};

class FrontendLogger {
    private module: string;
    private logLevel: string;
    private logBuffer: any[];
    private maxBufferSize: number;
    private flushInterval: number;
    private serverEndpoint: string;

    constructor(module = 'APP') {
        this.module = module;
        this.logLevel = this.getLogLevel();
        this.logBuffer = [];
        this.maxBufferSize = 100;
        this.flushInterval = 10000; // 10 seconds
        this.serverEndpoint = '/api/logs';

        // Start periodic flush
        this.startPeriodicFlush();

        // Flush logs before page unload
        window.addEventListener('beforeunload', () => this.flush());
    }

    /**
     * Get log level from localStorage or default to INFO
     */
    getLogLevel() {
        return localStorage.getItem('logLevel') || 'INFO';
    }

    /**
     * Set log level
     */
    setLogLevel(level) {
        this.logLevel = level;
        localStorage.setItem('logLevel', level);
    }

    /**
     * Get current timestamp
     */
    getTimestamp() {
        return new Date().toISOString();
    }

    /**
     * Check if log level should be logged
     */
    shouldLog(level) {
        const levels = ['ERROR', 'WARN', 'INFO', 'DEBUG'];
        const currentLevelIndex = levels.indexOf(this.logLevel);
        const messageLevelIndex = levels.indexOf(level);
        return messageLevelIndex <= currentLevelIndex;
    }

    /**
     * Format log message
     */
    formatMessage(level, message, meta = {}) {
        return {
            timestamp: this.getTimestamp(),
            level,
            module: this.module,
            message,
            meta: {
                ...meta,
                url: window.location.href,
                userAgent: navigator.userAgent
            }
        };
    }

    /**
     * Write to console
     */
    writeToConsole(level, message, meta = {}) {
        const timestamp = this.getTimestamp();
        const style = COLORS[level] || COLORS.RESET;
        const metaStr = Object.keys(meta).length > 0 ? meta : '';

        console.log(
            `%c[${timestamp}] [${level}] [${this.module}]%c ${message}`,
            style,
            COLORS.RESET,
            metaStr
        );
    }

    /**
     * Add log to buffer
     */
    addToBuffer(logEntry) {
        this.logBuffer.push(logEntry);

        // Flush if buffer is full
        if (this.logBuffer.length >= this.maxBufferSize) {
            this.flush();
        }
    }

    /**
     * Flush logs to server
     */
    async flush() {
        if (this.logBuffer.length === 0) return;

        const logsToSend = [...this.logBuffer];
        this.logBuffer = [];

        try {
            await fetch(this.serverEndpoint, {
                method: 'POST',
                headers: getAuthHeaders(),
                body: JSON.stringify({ logs: logsToSend })
            });
        } catch (error) {
            // If sending fails, add back to buffer
            this.logBuffer = [...logsToSend, ...this.logBuffer];
            console.error('Failed to send logs to server:', error);
        }
    }

    /**
     * Start periodic flush
     */
    startPeriodicFlush() {
        setInterval(() => this.flush(), this.flushInterval);
    }

    /**
     * Log message
     */
    log(level, message, meta = {}) {
        if (!this.shouldLog(level)) return;

        // Write to console
        this.writeToConsole(level, message, meta);

        // Format and add to buffer
        const logEntry = this.formatMessage(level, message, meta);
        this.addToBuffer(logEntry);
    }

    /**
     * Log error
     */
    error(message: string, error: any = null, meta: any = {}) {
        const errorMeta = { ...meta };
        if (error && typeof error === 'object') {
            errorMeta.error = {
                message: error.message || String(error),
                stack: error.stack || '',
                name: error.name || 'Error'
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
     * Log API request
     */
    logApiRequest(method, url, status, duration) {
        const level = status >= 500 ? LOG_LEVELS.ERROR :
            status >= 400 ? LOG_LEVELS.WARN :
                LOG_LEVELS.INFO;

        this.log(level, `API ${method} ${url}`, {
            method,
            url,
            status,
            duration: `${duration}ms`
        });
    }

    /**
     * Log user action
     */
    logUserAction(action, details = {}) {
        this.info(`User Action: ${action}`, details);
    }

    /**
     * Log navigation
     */
    logNavigation(from, to) {
        this.info('Navigation', { from, to });
    }

    /**
     * Log component lifecycle
     */
    logComponent(component, event, details = {}) {
        this.debug(`Component: ${component} - ${event}`, details);
    }

    /**
     * Log performance metric
     */
    logPerformance(metric, value, details = {}) {
        this.info(`Performance: ${metric}`, { value, ...details });
    }

    /**
     * Log form submission
     */
    logFormSubmit(formName, success, details = {}) {
        const level = success ? LOG_LEVELS.INFO : LOG_LEVELS.WARN;
        this.log(level, `Form Submit: ${formName}`, { success, ...details });
    }
}

/**
 * Create logger instance for a module
 */
export function createLogger(module) {
    return new FrontendLogger(module);
}

/**
 * Default logger instance
 */
export const logger = new FrontendLogger('APP');

/**
 * Global error handler
 */
window.addEventListener('error', (event) => {
    logger.error('Uncaught Error', event.error, {
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno
    });
});

/**
 * Global unhandled promise rejection handler
 */
window.addEventListener('unhandledrejection', (event) => {
    logger.error('Unhandled Promise Rejection', event.reason, {
        promise: event.promise
    });
});

/**
 * Performance observer for monitoring
 */
if (typeof PerformanceObserver !== 'undefined') {
    try {
        const perfObserver = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
                if (entry.entryType === 'navigation') {
                    const navEntry = entry as any;
                    logger.logPerformance('Page Load', entry.duration, {
                        domContentLoaded: (navEntry.domContentLoadedEventEnd || 0) - (navEntry.domContentLoadedEventStart || 0),
                        loadComplete: (navEntry.loadEventEnd || 0) - (navEntry.loadEventStart || 0)
                    });
                } else if (entry.entryType === 'resource') {
                    if (entry.duration > 1000) { // Log slow resources (>1s)
                        const resourceEntry = entry as any;
                        logger.warn('Slow Resource', {
                            name: entry.name,
                            duration: `${entry.duration}ms`,
                            type: resourceEntry.initiatorType || 'unknown'
                        });
                    }
                }
            }
        });

        perfObserver.observe({ entryTypes: ['navigation', 'resource'] });
    } catch (error) {
        console.warn('Performance observer not supported:', error);
    }
}

export default logger;
