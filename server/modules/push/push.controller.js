import * as pushService from './push.service.js';

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

/**
 * Register a device push token for the current user
 */
export const registerToken = async (req, res) => {
    try {
        const userId = parseInt(req.headers['x-user-id']);
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const tenantId = tenantIdFromReq(req);
        if (!tenantId) {
            return res.status(403).json({ error: 'Tenant context required' });
        }

        const { deviceId, pushToken, platform, appVersion } = req.body;

        if (!deviceId || typeof deviceId !== 'string') {
            return res.status(400).json({ error: 'deviceId is required' });
        }
        if (!pushToken || typeof pushToken !== 'string') {
            return res.status(400).json({ error: 'pushToken is required' });
        }
        if (!platform || !['ios', 'android'].includes(platform)) {
            return res.status(400).json({ error: 'platform must be ios or android' });
        }

        await pushService.registerDeviceToken({
            tenantId,
            userId,
            deviceId,
            pushToken,
            platform,
            appVersion: appVersion || null,
        });

        res.json({ success: true });
    } catch (error) {
        console.error('Error registering push token:', error);
        res.status(500).json({ error: 'Failed to register push token' });
    }
};

/**
 * Unregister a device push token
 */
export const unregisterToken = async (req, res) => {
    try {
        const userId = parseInt(req.headers['x-user-id']);
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const tenantId = tenantIdFromReq(req);
        if (!tenantId) {
            return res.status(403).json({ error: 'Tenant context required' });
        }

        const { deviceId } = req.body;

        if (!deviceId || typeof deviceId !== 'string') {
            return res.status(400).json({ error: 'deviceId is required' });
        }

        await pushService.unregisterDeviceToken({ tenantId, userId, deviceId });

        res.json({ success: true });
    } catch (error) {
        console.error('Error unregistering push token:', error);
        res.status(500).json({ error: 'Failed to unregister push token' });
    }
};

/**
 * Get all registered tokens for the current user
 */
export const getTokens = async (req, res) => {
    try {
        const userId = parseInt(req.headers['x-user-id']);
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const tenantId = tenantIdFromReq(req);
        if (!tenantId) {
            return res.status(403).json({ error: 'Tenant context required' });
        }

        const tokens = await pushService.getUserTokens({ tenantId, userId });

        res.json({ tokens });
    } catch (error) {
        console.error('Error fetching push tokens:', error);
        res.status(500).json({ error: 'Failed to fetch push tokens' });
    }
};
