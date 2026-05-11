import { Expo } from 'expo-server-sdk';
import prisma from '../../utils/prisma.js';

const expo = new Expo();

/**
 * Register a device push token
 */
export const registerDeviceToken = async ({
    tenantId,
    userId,
    deviceId,
    pushToken,
    platform,
    appVersion,
}) => {
    if (!tenantId || !userId || !deviceId || !pushToken || !platform) {
        throw new Error('Missing required fields');
    }

    if (!Expo.isExpoPushToken(pushToken)) {
        console.warn(`Invalid Expo push token: ${pushToken}`);
    }

    await prisma.device_push_tokens.upsert({
        where: {
            uq_device_push_tokens_device: {
                tenant_id: tenantId,
                user_id: userId,
                device_id: deviceId,
            },
        },
        update: {
            push_token: pushToken,
            platform,
            app_version: appVersion,
            updated_at: new Date(),
        },
        create: {
            tenant_id: tenantId,
            user_id: userId,
            device_id: deviceId,
            push_token: pushToken,
            platform,
            app_version: appVersion,
        },
    });
};

/**
 * Unregister a device push token
 */
export const unregisterDeviceToken = async ({ tenantId, userId, deviceId }) => {
    if (!tenantId || !userId || !deviceId) {
        throw new Error('Missing required fields');
    }

    await prisma.device_push_tokens.deleteMany({
        where: {
            tenant_id: tenantId,
            user_id: userId,
            device_id: deviceId,
        },
    });
};

/**
 * Get all tokens for a user
 */
export const getUserTokens = async ({ tenantId, userId }) => {
    if (!tenantId || !userId) {
        throw new Error('Missing required fields');
    }

    return prisma.device_push_tokens.findMany({
        where: {
            tenant_id: tenantId,
            user_id: userId,
        },
        select: {
            id: true,
            device_id: true,
            platform: true,
            app_version: true,
            created_at: true,
            updated_at: true,
        },
    });
};

/**
 * Get all tokens for a list of user IDs (for sending to multiple users)
 */
export const getTokensForUsers = async ({ tenantId, userIds }) => {
    if (!tenantId || !userIds?.length) {
        return [];
    }

    return prisma.device_push_tokens.findMany({
        where: {
            tenant_id: tenantId,
            user_id: { in: userIds },
        },
        select: {
            user_id: true,
            push_token: true,
            platform: true,
        },
    });
};

/**
 * Send push notification to a single user
 */
export const sendPushToUser = async ({ tenantId, userId, title, body, data = {} }) => {
    if (!tenantId || !userId || !title || !body) {
        throw new Error('Missing required fields');
    }

    const tokens = await prisma.device_push_tokens.findMany({
        where: {
            tenant_id: tenantId,
            user_id: userId,
        },
        select: {
            id: true,
            push_token: true,
        },
    });

    if (tokens.length === 0) {
        return { sent: 0, failed: 0, noTokens: true };
    }

    const messages = tokens
        .filter((t) => Expo.isExpoPushToken(t.push_token))
        .map((t) => ({
            to: t.push_token,
            sound: 'default',
            title,
            body,
            data,
            channelId: 'approvals',
        }));

    if (messages.length === 0) {
        return { sent: 0, failed: 0, invalidTokens: true };
    }

    return sendMessages(messages, tokens);
};

/**
 * Send push notification to multiple users
 */
export const sendPushToUsers = async ({ tenantId, userIds, title, body, data = {} }) => {
    if (!tenantId || !userIds?.length || !title || !body) {
        throw new Error('Missing required fields');
    }

    const tokens = await getTokensForUsers({ tenantId, userIds });

    if (tokens.length === 0) {
        return { sent: 0, failed: 0, noTokens: true };
    }

    const messages = tokens
        .filter((t) => Expo.isExpoPushToken(t.push_token))
        .map((t) => ({
            to: t.push_token,
            sound: 'default',
            title,
            body,
            data,
            channelId: 'approvals',
        }));

    if (messages.length === 0) {
        return { sent: 0, failed: 0, invalidTokens: true };
    }

    return sendMessages(messages, tokens);
};

/**
 * Internal: Send messages via Expo Push API
 */
const sendMessages = async (messages, tokens) => {
    const chunks = expo.chunkPushNotifications(messages);
    let sent = 0;
    let failed = 0;
    const invalidTokenIds = [];

    for (const chunk of chunks) {
        try {
            const tickets = await expo.sendPushNotificationsAsync(chunk);

            for (let i = 0; i < tickets.length; i++) {
                const ticket = tickets[i];
                if (ticket.status === 'ok') {
                    sent++;
                } else {
                    failed++;
                    if (ticket.details?.error === 'DeviceNotRegistered') {
                        const tokenInfo = tokens.find((t) => t.push_token === chunk[i].to);
                        if (tokenInfo?.id) {
                            invalidTokenIds.push(tokenInfo.id);
                        }
                    }
                }
            }
        } catch (error) {
            console.error('Error sending push notifications:', error);
            failed += chunk.length;
        }
    }

    if (invalidTokenIds.length > 0) {
        try {
            await prisma.device_push_tokens.deleteMany({
                where: { id: { in: invalidTokenIds } },
            });
            console.log(`Cleaned up ${invalidTokenIds.length} invalid push tokens`);
        } catch (cleanupError) {
            console.error('Error cleaning up invalid tokens:', cleanupError);
        }
    }

    return { sent, failed, cleaned: invalidTokenIds.length };
};

/**
 * Send approval notification to approver(s)
 */
export const sendApprovalNotification = async ({
    tenantId,
    approverUserIds,
    title,
    applicantName,
    workflowType,
    workflowId,
    instanceId,
}) => {
    if (!tenantId || !approverUserIds?.length) {
        return { sent: 0, failed: 0, noApprovers: true };
    }

    const body = `${applicantName || 'Someone'} has submitted a request for your approval`;

    return sendPushToUsers({
        tenantId,
        userIds: approverUserIds,
        title,
        body,
        data: {
            type: 'approval',
            workflowType,
            workflowId,
            instanceId,
        },
    });
};
