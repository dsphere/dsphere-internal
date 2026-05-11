import announcementService from './announcement.service.js';
import { hasApiPermissionFromReq } from '../../config/authz.js';
const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;
const userIdFromReq = (req) => req.auth?.userId || req.headers['x-user-id'] || req.user?.id || null;

class AnnouncementController {
    async getAll(req, res) {
        try {
            if (!hasApiPermissionFromReq(req, 'ANNOUNCEMENTS', 'READ')) {
                return res.status(403).json({ error: 'Access denied. Announcements read permission required.' });
            }

            const announcements = await announcementService.getAll(tenantIdFromReq(req));
            res.json(announcements);
        } catch (error) {
            console.error('Error fetching announcements:', error);
            if (error?.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            res.status(500).json({ error: 'Failed to fetch announcements' });
        }
    }

    async getActive(req, res) {
        try {
            const announcements = await announcementService.getActive(tenantIdFromReq(req));
            res.json(announcements);
        } catch (error) {
            console.error('Error fetching active announcements:', error);
            if (error?.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            res.status(500).json({ error: 'Failed to fetch active announcements' });
        }
    }

    async getById(req, res) {
        try {
            if (!hasApiPermissionFromReq(req, 'ANNOUNCEMENTS', 'READ')) {
                return res.status(403).json({ error: 'Access denied. Announcements read permission required.' });
            }

            const announcement = await announcementService.getById(req.params.id, tenantIdFromReq(req));
            if (!announcement) {
                return res.status(404).json({ error: 'Announcement not found' });
            }
            res.json(announcement);
        } catch (error) {
            console.error('Error fetching announcement:', error);
            if (error?.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            res.status(500).json({ error: 'Failed to fetch announcement' });
        }
    }

    async create(req, res) {
        try {
            if (!hasApiPermissionFromReq(req, 'ANNOUNCEMENTS', 'EDIT')) {
                return res.status(403).json({ error: 'Access denied. Announcements edit permission required.' });
            }

            const announcement = await announcementService.create({
                ...req.body,
                createdBy: userIdFromReq(req)
            }, tenantIdFromReq(req));
            res.status(201).json(announcement);
        } catch (error) {
            console.error('Error creating announcement:', error);
            if (error?.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            if (error?.code === 'TENANT_FORBIDDEN') {
                return res.status(403).json({ error: error.message });
            }
            res.status(500).json({ error: 'Failed to create announcement' });
        }
    }

    async update(req, res) {
        try {
            if (!hasApiPermissionFromReq(req, 'ANNOUNCEMENTS', 'EDIT')) {
                return res.status(403).json({ error: 'Access denied. Announcements edit permission required.' });
            }

            const announcement = await announcementService.update(req.params.id, req.body, tenantIdFromReq(req));
            res.json(announcement);
        } catch (error) {
            console.error('Error updating announcement:', error);
            if (error?.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            if (error?.statusCode === 404 || error.message === 'Announcement not found') {
                return res.status(404).json({ error: 'Announcement not found' });
            }
            res.status(500).json({ error: 'Failed to update announcement' });
        }
    }

    async delete(req, res) {
        try {
            if (!hasApiPermissionFromReq(req, 'ANNOUNCEMENTS', 'DELETE')) {
                return res.status(403).json({ error: 'Access denied. Announcements delete permission required.' });
            }

            await announcementService.delete(req.params.id, tenantIdFromReq(req));
            res.status(204).send();
        } catch (error) {
            console.error('Error deleting announcement:', error);
            if (error?.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            if (error?.statusCode === 404 || error.message === 'Announcement not found') {
                return res.status(404).json({ error: 'Announcement not found' });
            }
            res.status(500).json({ error: 'Failed to delete announcement' });
        }
    }
}

export default new AnnouncementController();
