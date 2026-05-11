import * as releaseService from './releaseHistory.service.js';
import { sendReleaseNotificationEmail } from './releaseHistory.notifications.js';

/**
 * Release History Controller
 * REST API routes:
 *   router.get('/', getAllReleases)  // req.auth, tenantId filter
 *   router.get('/search', searchReleases)
 *   router.get('/:id', getReleaseById)
 *   router.post('/', createRelease)
 *   router.put('/:id', updateRelease)
 *   router.delete('/:id', deleteRelease)
 *   router.post('/:id/send-notification', sendReleaseNotification)
 */

const reqTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

// Get all releases
export const getAllReleases = async (req, res, next) => {
    try {
        const releases = await releaseService.getAllReleases(reqTenantId(req));
        res.json(releases);
    } catch (error) {
        next(error);
    }
};

// Get release by ID
export const getReleaseById = async (req, res, next) => {
    try {
        const { id } = req.params;
        const release = await releaseService.getReleaseById(id, reqTenantId(req));
        if (!release) {
            return res.status(404).json({ message: 'Release not found' });
        }
        res.json(release);
    } catch (error) {
        next(error);
    }
};

// Create new release
export const createRelease = async (req, res, next) => {
    try {
        const userId = req.headers['x-user-id'];
        const parsedUserId = userId ? parseInt(userId, 10) : null;
        const { skip_notification: _skipNotification, ...body } = req.body;
        const releaseData = {
            ...body,
            created_by: Number.isNaN(parsedUserId) ? null : parsedUserId
        };
        const release = await releaseService.createRelease(releaseData, reqTenantId(req));
        res.status(201).json(release);
    } catch (error) {
        next(error);
    }
};

// Update release
export const updateRelease = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { skip_notification, ...updateBody } = req.body;
        const tenantId = reqTenantId(req);
        const oldRelease = await releaseService.getReleaseById(id, tenantId);
        const release = await releaseService.updateRelease(id, updateBody, tenantId);

        const newStatus = (updateBody.status || '').toLowerCase();
        const oldStatus = (oldRelease?.status || '').toLowerCase();
        const alreadySent = !!oldRelease?.notification_sent_at;

        if (newStatus === 'released' && oldStatus !== 'released' && !alreadySent && !skip_notification) {
            sendReleaseNotificationEmail(release)
                .then(() => releaseService.markNotificationSent(id, tenantId))
                .then(() => console.log(`[ReleaseNotification] Auto-sent for release ${id}`))
                .catch(err => console.error(`[ReleaseNotification] Auto-send failed for release ${id}:`, err.message));
        }

        res.json(release);
    } catch (error) {
        next(error);
    }
};

// Delete release
export const deleteRelease = async (req, res, next) => {
    try {
        const { id } = req.params;
        await releaseService.deleteRelease(id, reqTenantId(req));
        res.status(204).send();
    } catch (error) {
        next(error);
    }
};

// Send release notification email
export const sendReleaseNotification = async (req, res, _next) => {
    try {
        const { id } = req.params;
        const release = await releaseService.getReleaseById(id, reqTenantId(req));
        if (!release) {
            return res.status(404).json({ message: 'Release not found' });
        }
        if (release.notification_sent_at) {
            return res.status(409).json({ message: 'Notification already sent for this release' });
        }
        const result = await sendReleaseNotificationEmail(release);
        await releaseService.markNotificationSent(id, reqTenantId(req));
        res.json({ message: 'Notification sent', ...result });
    } catch (error) {
        console.error('[ReleaseNotification] Send failed:', error);
        res.status(500).json({ message: 'Failed to send notification email', error: error.message });
    }
};

// Search releases
export const searchReleases = async (req, res, next) => {
    try {
        const { q } = req.query;
        if (!q) {
            return res.status(400).json({ message: 'Search term is required' });
        }
        const releases = await releaseService.searchReleases(q, reqTenantId(req));
        res.json(releases);
    } catch (error) {
        next(error);
    }
};
