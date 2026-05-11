import prisma from '../../utils/prisma.js';
import { requireTenantId, resolveTenantIdFromUserId } from '../../utils/tenantScope.js';

const scopeNotificationsWhere = (where, tenantId) => ({
    ...where,
    tenant_id: requireTenantId(tenantId, 'scopeNotificationsWhere')
});

/**
 * Create a new notification for a user
 * @param {number} userId - The user ID to notify
 * @param {string} type - Notification type ('info', 'success', 'warning', 'error', 'task_assigned')
 * @param {string} title - Notification title
 * @param {string} message - Notification message
 * @param {string|null} link - Optional link to related resource
 * @param {object|null} metadata - Optional metadata (task_id, project_id, etc.)
 */
export const createNotification = async (userId, type, title, message, link = null, metadata = null, tenantId = null) => {
    try {
        let tid = tenantId != null && String(tenantId).trim() !== '' ? String(tenantId).trim() : null;
        if (!tid) tid = await resolveTenantIdFromUserId(userId);
        tid = requireTenantId(tid, 'createNotification');
        const notification = await prisma.notifications.create({
            data: {
                user_id: userId,
                type,
                title,
                message,
                link,
                metadata: metadata ? JSON.stringify(metadata) : null,
                tenant_id: tid,
            },
        });
        return notification.id;
    } catch (error) {
        console.error('Error creating notification:', error);
        throw error;
    }
};

/**
 * Get all notifications for a user
 * @param {number} userId - The user ID
 * @param {boolean} unreadOnly - If true, only return unread notifications
 */
export const getUserNotifications = async (userId, unreadOnly = false, tenantId = null) => {
    try {
        const where = scopeNotificationsWhere({ user_id: userId }, tenantId);

        if (unreadOnly) {
            where.is_read = false;
        }

        const notifications = await prisma.notifications.findMany({
            where,
            orderBy: { created_at: 'desc' },
            take: 100
        });

        // Parse metadata JSON and convert is_read to boolean
        return notifications.map(row => ({
            ...row,
            metadata: row.metadata ? JSON.parse(row.metadata) : null,
            is_read: Boolean(row.is_read)
        }));
    } catch (error) {
        console.error('Error fetching notifications:', error);
        throw error;
    }
};

/**
 * Get unread notification count for a user
 * @param {number} userId - The user ID
 */
export const getUnreadCount = async (userId, tenantId = null) => {
    try {
        const count = await prisma.notifications.count({
            where: scopeNotificationsWhere({
                user_id: userId,
                is_read: false
            }, tenantId)
        });
        return count;
    } catch (error) {
        console.error('Error fetching unread count:', error);
        throw error;
    }
};

/**
 * Unread count plus newest unread row (minimal fields) for header polling without loading full lists.
 * @param {number} userId
 * @returns {Promise<{ count: number, latestUnread: { id: number, title: string, message: string } | null }>}
 */
export const getUnreadSummary = async (userId, tenantId = null) => {
    try {
        const baseWhere = scopeNotificationsWhere({
            user_id: userId,
            is_read: false
        }, tenantId);

        const [count, latest] = await Promise.all([
            prisma.notifications.count({
                where: baseWhere
            }),
            prisma.notifications.findFirst({
                where: baseWhere,
                orderBy: { created_at: 'desc' },
                select: {
                    id: true,
                    title: true,
                    message: true
                }
            })
        ]);

        return {
            count,
            latestUnread: latest
                ? {
                      id: latest.id,
                      title: latest.title != null ? String(latest.title) : '',
                      message: latest.message != null ? String(latest.message) : ''
                  }
                : null
        };
    } catch (error) {
        console.error('Error fetching unread summary:', error);
        throw error;
    }
};

/**
 * Mark a notification as read
 * @param {number} notificationId - The notification ID
 * @param {number} userId - The user ID (for security)
 */
export const markAsRead = async (notificationId, userId, tenantId = null) => {
    try {
        await prisma.notifications.updateMany({
            where: scopeNotificationsWhere({
                id: notificationId,
                user_id: userId
            }, tenantId),
            data: {
                is_read: true,
                read_at: new Date()
            }
        });
    } catch (error) {
        console.error('Error marking notification as read:', error);
        throw error;
    }
};

/**
 * Mark all notifications as read for a user
 * @param {number} userId - The user ID
 */
export const markAllAsRead = async (userId, tenantId = null) => {
    try {
        await prisma.notifications.updateMany({
            where: scopeNotificationsWhere({
                user_id: userId,
                is_read: false
            }, tenantId),
            data: {
                is_read: true,
                read_at: new Date()
            }
        });
    } catch (error) {
        console.error('Error marking all notifications as read:', error);
        throw error;
    }
};

/**
 * Delete a notification
 * @param {number} notificationId - The notification ID
 * @param {number} userId - The user ID (for security)
 */
export const deleteNotification = async (notificationId, userId, tenantId = null) => {
    try {
        await prisma.notifications.deleteMany({
            where: scopeNotificationsWhere({
                id: notificationId,
                user_id: userId
            }, tenantId)
        });
    } catch (error) {
        console.error('Error deleting notification:', error);
        throw error;
    }
};

/**
 * Delete all notifications for a user
 * @param {number} userId - The user ID
 */
export const deleteAllNotifications = async (userId, tenantId = null) => {
    try {
        await prisma.notifications.deleteMany({
            where: scopeNotificationsWhere({
                user_id: userId
            }, tenantId)
        });
    } catch (error) {
        console.error('Error deleting all notifications:', error);
        throw error;
    }
};

/**
 * Notify user when assigned to an R&D task
 * @param {number} userId - The assigned user ID
 * @param {string} taskId - The task ID
 * @param {string} taskTitle - The task title
 * @param {string} projectName - The project name
 */
export const notifyTaskAssignment = async (userId, taskId, taskTitle, projectName, assignedByName = '', tenantId = null) => {
    const title = 'New Task Assigned';
    const byText = assignedByName ? ` by ${assignedByName}` : '';
    const message = `You have been assigned to task "${taskTitle}" in project "${projectName}"${byText}`;
    const link = `/rd-projects?taskId=${taskId}`;
    const metadata = { task_id: taskId, project_name: projectName, assigned_by_name: assignedByName || null };

    return await createNotification(userId, 'task_assigned', title, message, link, metadata, tenantId);
};

/**
 * Notify user when assigned to a todo
 * @param {number} userId - The assigned user ID
 * @param {number} todoId - The todo ID
 * @param {string} todoTitle - The todo title
 * @param {string} projectName - The project name (optional)
 */
export const notifyTodoAssignment = async (userId, todoId, todoTitle, projectName = null, assignedByName = '', projectId = null, tenantId = null) => {
    const byText = assignedByName ? ` by ${assignedByName}` : '';
    const title = 'New Todo Assigned';
    const message = projectName
        ? `You have been assigned to todo "${todoTitle}" in project "${projectName}"${byText}`
        : `You have been assigned to todo "${todoTitle}"${byText}`;
    const link = projectId
        ? `/salesprojects/${projectId}?tab=TASKS&taskId=${todoId}`
        : `/projects?todoId=${todoId}`;
    const metadata = {
        todo_id: todoId,
        project_name: projectName,
        assigned_by_name: assignedByName || null,
        ...(projectId ? { sales_project_id: String(projectId) } : {})
    };

    return await createNotification(userId, 'task_assigned', title, message, link, metadata, tenantId);
};

/**
 * Notify user when assigned to an interview
 * @param {number} userId - The assigned interviewer user ID
 * @param {number} interviewId - The interview ID
 * @param {string} candidateName - The candidate name
 * @param {string} interviewDate - The interview date
 * @param {string} interviewTime - The interview time
 * @param {string} interviewType - The interview type (Phone/Video/On-site)
 * @param {string} userLanguage - The user's preferred language (en/zh)
 */
export const notifyInterviewAssignment = async (userId, interviewId, candidateName, interviewDate, interviewTime, interviewType, userLanguage = 'en', tenantId = null) => {
    const isZh = userLanguage === 'zh';

    // Translate interview type
    let translatedType = interviewType;
    if (isZh) {
        if (interviewType === 'Phone') translatedType = '电话';
        else if (interviewType === 'Video') translatedType = '视频';
        else if (interviewType === 'On-site' || interviewType === 'On_site') translatedType = '现场';
    }

    const title = isZh ? '面试任务分配' : 'Interview Assignment';
    const message = isZh
        ? `您已被分配面试 ${candidateName}，时间：${interviewDate} ${interviewTime}（${translatedType}）`
        : `You have been assigned to interview ${candidateName} on ${interviewDate} at ${interviewTime} (${interviewType})`;
    const link = `/recruitment`;
    const metadata = {
        interview_id: interviewId,
        candidate_name: candidateName,
        interview_date: interviewDate,
        interview_time: interviewTime,
        interview_type: interviewType
    };

    return await createNotification(userId, 'task_assigned', title, message, link, metadata, tenantId);
};
