import { sendEmail } from '../../emailService.js';
import { createNotification } from '../notifications/notification.service.js';
import {
    dedupeByEmail,
    getHrmLink,
    listAdminAndHrRecipients,
    prisma
} from './hrm.notifications.shared.js';

const buildLaborContractReminderEmail = ({
    recipientName,
    employeeName,
    employeeEmail,
    endDate,
    reminderDays
}) => {
    const hrmLink = getHrmLink();
    return `
      <div style="font-family: Arial, sans-serif; line-height: 1.6;">
        <h3>Labor Contract Expiration Reminder</h3>
        <p>Hello ${recipientName || 'there'},</p>
        <p>Employee labor contract is approaching expiration.</p>
        <ul>
          <li><strong>Employee:</strong> ${employeeName || '-'}</li>
          <li><strong>Email:</strong> ${employeeEmail || '-'}</li>
          <li><strong>End Date:</strong> ${endDate || '-'}</li>
          <li><strong>Reminder Window:</strong> ${reminderDays} day(s) before end date</li>
        </ul>
        <p>劳动合同即将到期，请及时处理续签或后续安排。</p>
        <p><a href="${hrmLink}">Open HR Module / 打开 HR 模块</a></p>
      </div>
    `;
};

export const notifyLaborContractExpirationReminders = async () => {
    try {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const startOfDay = new Date(today);
        const endOfDay = new Date(today);
        endOfDay.setDate(endOfDay.getDate() + 1);

        const contracts = await prisma.employee_labor_contracts.findMany({
            where: {
                end_date: { not: null },
                expiration_reminder_days: { not: null }
            },
            include: {
                users: {
                    select: { id: true, name: true, email: true }
                }
            }
        });

        if (!Array.isArray(contracts) || contracts.length === 0) return;

        const recipientsRaw = await listAdminAndHrRecipients();
        const recipients = dedupeByEmail(recipientsRaw);
        if (recipients.length === 0) return;

        for (const contract of contracts) {
            const reminderDays = Number(contract.expiration_reminder_days);
            if (!Number.isFinite(reminderDays) || reminderDays < 0 || !contract.end_date) {
                continue;
            }

            const endDate = new Date(contract.end_date);
            const reminderDate = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
            reminderDate.setDate(reminderDate.getDate() - reminderDays);
            if (reminderDate.getTime() !== today.getTime()) {
                continue;
            }

            const metadata = {
                contract_id: contract.id,
                employee_user_id: contract.user_id,
                end_date: endDate.toISOString().slice(0, 10),
                reminder_days: reminderDays
            };

            for (const recipient of recipients) {
                const recipientId = Number(recipient.id);
                if (!Number.isFinite(recipientId) || recipientId <= 0) continue;

                const alreadySentToday = await prisma.notifications.findFirst({
                    where: {
                        user_id: recipientId,
                        type: 'labor_contract_expiration',
                        created_at: {
                            gte: startOfDay,
                            lt: endOfDay
                        },
                        metadata: {
                            path: '$.contract_id',
                            string_contains: String(contract.id)
                        }
                    },
                    select: { id: true }
                });
                if (alreadySentToday) continue;

                const employeeName = contract.users?.name || `Employee #${contract.user_id}`;
                const employeeEmail = contract.users?.email || '';
                const endDateText = endDate.toISOString().slice(0, 10);
                const title = 'Labor Contract Expiration Reminder';
                const message = `${employeeName}'s labor contract expires on ${endDateText} (reminder ${reminderDays} day(s) before).`;

                await createNotification(
                    recipientId,
                    'labor_contract_expiration',
                    title,
                    message,
                    '/hrm',
                    metadata
                );

                if (recipient.email) {
                    await sendEmail(
                        recipient.email,
                        `[DSphere] Labor Contract Expiration Reminder - ${employeeName}`,
                        buildLaborContractReminderEmail({
                            recipientName: recipient.name,
                            employeeName,
                            employeeEmail,
                            endDate: endDateText,
                            reminderDays
                        })
                    );
                }
            }
        }
    } catch (error) {
        console.error('Failed to send labor contract expiration reminders:', error);
    }
};
