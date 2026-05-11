/**
 * Platform Admin Middleware
 *
 * Guards routes under /api/platform-admin so they are accessible only to
 * users whose email is listed in the PLATFORM_ADMIN_EMAILS env var (comma-separated).
 *
 * This is intentionally separate from tenant RBAC — platform admins are
 * super-users who can see all tenants and impersonate any user.
 *
 * Example: PLATFORM_ADMIN_EMAILS=admin@example.com,ops@example.com
 */

const getPlatformAdminEmails = () => {
    const raw = String(process.env.PLATFORM_ADMIN_EMAILS || '').trim();
    if (!raw) return new Set();
    return new Set(raw.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean));
};

export const requirePlatformAdmin = (req, res, next) => {
    const email = String(req.headers['x-user-email'] || '').trim().toLowerCase();
    if (!email) {
        return res.status(401).json({ error: 'Not authenticated' });
    }
    const admins = getPlatformAdminEmails();
    if (!admins.has(email)) {
        return res.status(403).json({ error: 'Platform admin access required' });
    }
    return next();
};
