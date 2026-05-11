import { createLogger } from '../utils/logger.js';

const logger = createLogger('ERROR_HANDLER');

export const errorHandler = (err, req, res, _next) => {
    const statusCode = err.statusCode || 500;
    const errorMessage = err.message || 'Internal Server Error';

    // Detailed error information
    const errorDetails = {
        message: errorMessage,
        stack: err.stack,
        method: req.method,
        url: req.originalUrl || req.url,
        ip: req.ip || req.connection.remoteAddress,
        userAgent: req.get('user-agent'),
        user: req.user ? { id: req.user.id, username: req.user.username } : 'Anonymous',
        // Sanitize body to avoid logging sensitive info like passwords
        body: sanitizeBody(req.body),
        query: req.query,
        params: req.params,
        timestamp: new Date().toISOString()
    };

    // Log the error to file using the logger
    logger.error(`[${req.method} ${req.originalUrl}] ${errorMessage}`, err, errorDetails);

    // 所有异常都上报到系统日志（需求：只要发生异常就必须记录）
    import('../modules/prod_issue_automation/prodIssueAutomation.service.js')
      .then((m) => m.captureServerError(err, req))
      .catch(() => {
        // ignore error from prod issue automation, don't let it affect the response
      });

    // Send response to client
    // Don't send stack trace in production
    const response = {
        error: errorMessage,
        ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
    };

    if (!res.headersSent) {
        res.status(statusCode).json(response);
    }
};

// Helper to remove sensitive fields from logging
const sanitizeBody = (body) => {
    if (!body) return {};
    const sanitized = { ...body };
    const sensitiveFields = ['password', 'token', 'secret', 'creditCard', 'authorization'];
    
    sensitiveFields.forEach(field => {
        if (field in sanitized) {
            sanitized[field] = '***REDACTED***';
        }
    });
    
    return sanitized;
};
