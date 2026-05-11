import prisma from '../../utils/prisma.js';
import config from '../../config.js';
import { sendEmail } from '../../emailService.js';
import { getAssignedNotificationTemplate } from '../../templates/email.js';
import { createNotification } from '../notifications/notification.service.js';

const ACTION_LABELS = {
    updated: { zh: '工单已更新', en: 'Ticket updated' },
    status_changed: { zh: '工单状态变更', en: 'Ticket status changed' },
    comment_added: { zh: '工单新增进度更新', en: 'New progress update on ticket' }
};

export const notifyTicketWatchers = async (ticketId, excludeUserId, ticket, action, actorName = '') => {
    try {
        const watchers = await prisma.ticket_watchers.findMany({
            where: { ticket_id: ticketId },
            include: { users: { select: { id: true, preferred_language: true } } }
        });

        const targets = watchers
            .filter((w) => w.user_id !== excludeUserId)
            .map((w) => w.users)
            .filter(Boolean);

        if (targets.length === 0) return;

        const labels = ACTION_LABELS[action] || ACTION_LABELS.updated;

        for (const user of targets) {
            const lang = user.preferred_language || 'zh';
            const isZh = lang === 'zh';
            const title = isZh ? labels.zh : labels.en;
            const byText = actorName ? (isZh ? `（操作人: ${actorName}）` : ` (by: ${actorName})`) : '';
            const message = isZh
                ? `您关注的工单「${ticket.title}」有新变更${byText}`
                : `Ticket "${ticket.title}" you are watching has been changed${byText}`;

            await createNotification(user.id, 'info', title, message, `/tickets/${ticket.id}`, {
                ticket_id: ticket.id,
                action,
                actor_name: actorName || null
            });
        }
    } catch (error) {
        console.error('Error in notifyTicketWatchers:', error);
    }
};

export const notifyTicketAssignment = async (userId, ticket, assignedByName = '') => {
  if (!userId) return;

  try {
    const user = await prisma.users.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, preferred_language: true }
    });

    if (!user) return;

    // 1. Send Email
    if (user.email) {
      const lang = 'zh';

      const link = `${config.appUrl}/tickets/${ticket.id}`;

      const priorityMap = { 'Urgent': '紧急', 'High': '高', 'Medium': '中', 'Low': '低' };
      const priorityText = priorityMap[ticket.priority] || ticket.priority;
      const html = getAssignedNotificationTemplate(
        user.name,
        'Ticket',
        ticket.title,
        link,
        `优先级: ${priorityText}`,
        lang,
        assignedByName
      );
      const subject = `[DSphere] 新工单分配：${ticket.title}`;

      await sendEmail(user.email, subject, html);
      console.log(`Sent ticket assignment email to: ${user.email}`);
    }

    // 2. System Notification
    const lang = user.preferred_language || 'zh';
    const isZh = lang === 'zh';
    const title = isZh ? '新工单分配' : 'New Ticket Assignment';
    const message = isZh
      ? `您被分配了一个新工单: ${ticket.title}${assignedByName ? `（分配人: ${assignedByName}）` : ''}`
      : `You have been assigned a new ticket: ${ticket.title}${assignedByName ? ` (assigned by: ${assignedByName})` : ''}`;

    await createNotification(userId, 'info', title, message, `/tickets/${ticket.id}`, {
      ticket_id: ticket.id,
      assigned_by_name: assignedByName || null
    });

  } catch (error) {
    console.error('Error in notifyTicketAssignment:', error);
  }
};
