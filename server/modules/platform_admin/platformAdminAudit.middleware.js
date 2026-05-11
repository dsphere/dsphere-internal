import { insertHttpAuditLog } from './platformAdminAuditLog.service.js';

const SKIP_PREFIXES = ['/audit-logs', '/confirmations/action', '/audit/activity'];

/**
 * Log each platform-admin API request after response finishes (HTTP source).
 * Skips noisy or self-referential routes.
 */
export const platformAdminHttpAuditMiddleware = (req, res, next) => {
    const start = Date.now();
    const pathPart = `${req.baseUrl || ''}${req.path || ''}`;
    if (SKIP_PREFIXES.some((p) => pathPart.includes(p))) {
        return next();
    }
    const _origEnd = res.end.bind(res);
    let done = false;
    const finish = () => {
        if (done) return;
        done = true;
        void insertHttpAuditLog(req, res, start);
    };
    res.on('finish', finish);
    res.on('close', () => {
        if (!res.writableEnded) finish();
    });
    next();
};
